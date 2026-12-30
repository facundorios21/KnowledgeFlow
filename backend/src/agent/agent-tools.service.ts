import { BadGatewayException, HttpException, Injectable } from '@nestjs/common';
import * as Joi from 'joi';

import { SourceRegistry } from './source-registry';
import { AgentToolCall } from '../ai/ai.types';
import { CustomLoggerService } from '../common/logger/custom-logger.service';
import { DocumentChunksService } from '../documents/chunks/document-chunks.service';
import {
  DocumentsService,
  LibraryDocument,
  UserContext,
} from '../documents/documents.service';
import { DocumentSourceDto } from '../documents/dto/ask-document.dto';
import { RagService } from '../documents/rag/rag.service';

const MAX_TEXT_LENGTH = 8000;
const EXCERPT_LENGTH = 300;

/** What one request of the agent can reach. The model never chooses it. */
export interface AgentScope {
  user: UserContext;
  /** Every document the agent may see. Anything else does not exist for it. */
  documents: LibraryDocument[];
  sources: SourceRegistry;
}

interface Filters {
  tag?: string;
  uploadedAfter?: string;
  uploadedBefore?: string;
}

const day = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
const filters = {
  tag: Joi.string().trim().lowercase(),
  uploadedAfter: day,
  uploadedBefore: day,
};
const searchSchema = Joi.object<Filters & { query: string; limit: number }>({
  query: Joi.string().trim().max(4000).required(),
  limit: Joi.number().integer().min(1).max(10).default(5),
  ...filters,
}).required();
const listSchema = Joi.object<Filters & { limit: number }>({
  limit: Joi.number().integer().min(1).max(20).default(10),
  ...filters,
}).required();
const documentSchema = Joi.object<{ documentId: string }>({
  documentId: Joi.string().required(),
}).required();

/** A mistake of the model. It gets the message, so that it can correct itself. */
class ToolInputError extends Error {}

/**
 * The tools of the agent, all of them read-only. Their descriptions for the model are in
 * ai-service (app/rag/agent.py). The arguments come from a model that reads documents
 * written by anybody: they are validated as if they came from an attacker.
 */
@Injectable()
export class AgentToolsService {
  constructor(
    private readonly documentsService: DocumentsService,
    private readonly documentChunksService: DocumentChunksService,
    private readonly ragService: RagService,
    private readonly logger: CustomLoggerService,
  ) {}

  async run(call: AgentToolCall, scope: AgentScope): Promise<object> {
    const started = Date.now();
    try {
      const result = await this.dispatch(call, scope);
      this.logger.log(`Tool ${call.name} ran in ${Date.now() - started} ms`, 'Agent');
      return result;
    } catch (error) {
      if (!this.canContinue(error)) {
        throw error;
      }
      this.logger.warn(`Tool ${call.name} failed: ${error.message}`, 'Agent');
      return { error: error.message };
    }
  }

  /** With other failures (Gemini or the database are down) there is no point in going on. */
  private canContinue(error: unknown): error is Error {
    return (
      error instanceof ToolInputError ||
      error instanceof BadGatewayException ||
      (error instanceof HttpException && error.getStatus() < 500)
    );
  }

  private dispatch(call: AgentToolCall, scope: AgentScope): Promise<object> | object {
    switch (call.name) {
      case 'search_documents':
        return this.search(this.validate(searchSchema, call.args), scope);
      case 'list_documents':
        return this.list(this.validate(listSchema, call.args), scope);
      case 'get_document':
        return this.read(this.validate(documentSchema, call.args).documentId, scope);
      case 'summarize_document':
        return this.summarize(this.validate(documentSchema, call.args).documentId, scope);
      default:
        throw new ToolInputError('That tool does not exist');
    }
  }

  private async search(
    { query, limit, ...rest }: Filters & { query: string; limit: number },
    scope: AgentScope,
  ): Promise<object> {
    const found = await this.ragService.search(query, this.filter(scope, rest), limit);
    return {
      fragments: found.map((fragment) => ({
        source: scope.sources.add(`chunk:${fragment.chunkId}`, fragment),
        documentId: fragment.documentId,
        title: fragment.documentTitle,
        content: fragment.content,
      })),
    };
  }

  private list(
    { limit, ...rest }: Filters & { limit: number },
    scope: AgentScope,
  ): object {
    const found = this.filter(scope, rest).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
    return {
      total: found.length,
      documents: found.slice(0, limit).map((document) => ({
        source: scope.sources.add(
          `document:${document.id}`,
          this.toSource(document, document.description),
        ),
        documentId: document.id,
        title: document.title,
        description: document.description,
        tags: document.tags,
        uploaded: this.toDay(document.createdAt),
      })),
    };
  }

  private async read(id: string, scope: AgentScope): Promise<object> {
    const document = this.find(id, scope);
    const text = await this.documentChunksService.getText(id);
    return {
      source: scope.sources.add(
        `text:${id}`,
        this.toSource(document, this.cut(text, EXCERPT_LENGTH)),
      ),
      title: document.title,
      tags: document.tags,
      uploaded: this.toDay(document.createdAt),
      text: this.cut(text, MAX_TEXT_LENGTH),
      complete: text.length <= MAX_TEXT_LENGTH,
    };
  }

  private async summarize(id: string, scope: AgentScope): Promise<object> {
    const document = this.find(id, scope);
    // Reuses the stored summary, and checks the permission again
    const { summary } = await this.documentsService.summarize(id, scope.user);
    return {
      source: scope.sources.add(`summary:${id}`, this.toSource(document, summary)),
      title: document.title,
      summary,
    };
  }

  private validate<T>(schema: Joi.ObjectSchema<T>, args: object): T {
    const result = schema.validate(args);
    if (result.error) {
      throw new ToolInputError(result.error.message);
    }
    return result.value;
  }

  private find(id: string, { documents }: AgentScope): LibraryDocument {
    const document = documents.find((candidate) => candidate.id === id);
    if (!document) {
      throw new ToolInputError('That document does not exist');
    }
    return document;
  }

  private filter(
    { documents }: AgentScope,
    { tag, uploadedAfter, uploadedBefore }: Filters,
  ): LibraryDocument[] {
    return documents.filter((document) => {
      const uploaded = this.toDay(document.createdAt);
      return (
        (!tag || document.tags.includes(tag)) &&
        (!uploadedAfter || uploaded >= uploadedAfter) &&
        (!uploadedBefore || uploaded <= uploadedBefore)
      );
    });
  }

  private toSource(document: LibraryDocument, content: string): DocumentSourceDto {
    return {
      documentId: document.id,
      documentTitle: document.title,
      chunkId: null,
      pageNumber: null,
      content,
      relevance: null,
    };
  }

  private toDay(date: Date): string {
    return date.toISOString().slice(0, 10);
  }

  private cut(text: string, length: number): string {
    return text.length <= length ? text : `${text.slice(0, length)}…`;
  }
}
