import {
  BadGatewayException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AiService } from '../../ai/ai.service';
import { AiServiceError } from '../../ai/ai-service.error';
import { HistoryMessage } from '../../ai/ai.types';
import { DocumentChunksService } from '../chunks/document-chunks.service';
import { DocumentSourceDto } from '../dto/ask-document.dto';
import { VECTOR_STORE, VectorStore } from '../vector-store/vector-store.interface';

/** A document the caller already checked that the user may read. */
export interface ReadableDocument {
  id: string;
  title: string;
}

export interface RagAnswer {
  answered: boolean;
  answer: string;
  sources: DocumentSourceDto[];
}

/**
 * question -> embedding -> most similar chunks -> Gemini -> answer with its sources.
 *
 * It does not check permissions: it only sees the documents it receives.
 */
@Injectable()
export class RagService {
  private readonly topK: number;

  constructor(
    configService: ConfigService,
    private readonly aiService: AiService,
    private readonly documentChunksService: DocumentChunksService,
    @Inject(VECTOR_STORE) private readonly vectorStore: VectorStore,
  ) {
    this.topK = configService.getOrThrow<number>('processing.topK');
  }

  /** The chunks closest in meaning to the text, best first. */
  async search(
    text: string,
    documents: ReadableDocument[],
    topK = this.topK,
  ): Promise<DocumentSourceDto[]> {
    if (documents.length === 0) {
      return []; // nothing to search: do not pay for the embedding
    }
    const { model, embeddings } = await this.callAi(() =>
      this.aiService.embed([text], 'query'),
    );
    const matches = await this.vectorStore.search({
      embedding: embeddings[0],
      embeddingModel: model,
      documentIds: documents.map(({ id }) => id),
      topK,
    });

    const titles = new Map(documents.map(({ id, title }) => [id, title]));
    return matches.map((match) => ({
      documentId: match.documentId,
      documentTitle: titles.get(match.documentId) ?? '',
      chunkId: match.chunkId,
      pageNumber: match.pageNumber,
      content: match.content,
      relevance: Math.round(match.score * 100) / 100,
    }));
  }

  /** `history` only helps to understand the question: it is never a source of the answer. */
  async ask(
    message: string,
    documents: ReadableDocument[],
    history: HistoryMessage[] = [],
  ): Promise<RagAnswer> {
    const question =
      history.length > 0
        ? await this.callAi(() => this.aiService.rewriteQuestion(message, history))
        : message;
    const found = await this.search(question, documents);
    if (found.length === 0) {
      // Every READY document has chunks, so these were indexed with another model or before
      // embeddings existed
      throw new ConflictException(
        'The documents have no up-to-date search index. Reprocess them and try again.',
      );
    }

    const { answered, answer, citedChunkIds } = await this.callAi(() =>
      this.aiService.answer(
        question,
        found.map(({ chunkId, documentTitle, content }) => ({
          chunkId,
          documentTitle,
          content,
        })),
      ),
    );
    return {
      answered,
      answer,
      sources: found.filter(({ chunkId }) => citedChunkIds.includes(chunkId)),
    };
  }

  async summarize(document: ReadableDocument): Promise<string> {
    const text = await this.documentChunksService.getText(document.id);
    if (!text) {
      throw new ConflictException(
        'The document has no extracted text. Reprocess it and try again.',
      );
    }
    return this.callAi(() => this.aiService.summarize(document.title, text));
  }

  private async callAi<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      if (error instanceof AiServiceError) {
        throw this.toHttpException(error);
      }
      throw error;
    }
  }

  private toHttpException(error: AiServiceError): HttpException {
    return error.retryable
      ? new ServiceUnavailableException(error.message, { cause: error })
      : new BadGatewayException(error.message, { cause: error });
  }
}
