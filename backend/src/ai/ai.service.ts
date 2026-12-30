import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Joi from 'joi';

import { AiServiceError } from './ai-service.error';
import {
  AgentStepInput,
  AgentTurn,
  ContextChunk,
  EmbeddingKind,
  EmbeddingsResult,
  GroundedAnswer,
  HistoryMessage,
  ProcessDocumentInput,
  ProcessedDocument,
} from './ai.types';
import { CustomLoggerService } from '../common/logger/custom-logger.service';
import { MetricsService } from '../metrics/metrics.service';

const INTERNAL_KEY_HEADER = 'X-Internal-Service-Key';

const processedDocumentSchema = Joi.object<ProcessedDocument>({
  documentId: Joi.string().required(),
  textLength: Joi.number().integer().positive().required(),
  pageCount: Joi.number().integer().positive().allow(null).required(),
  embeddingModel: Joi.string().required(),
  chunks: Joi.array()
    .min(1)
    .required()
    .items(
      Joi.object({
        chunkIndex: Joi.number().integer().min(0).required(),
        content: Joi.string().required(),
        charStart: Joi.number().integer().min(0).required(),
        charEnd: Joi.number().integer().positive().required(),
        pageNumber: Joi.number().integer().positive().allow(null).required(),
      }).unknown(),
    ),
})
  .unknown()
  .required();

const groundedAnswerSchema = Joi.object<GroundedAnswer>({
  answered: Joi.boolean().required(),
  answer: Joi.string().required(),
  citedChunkIds: Joi.array().items(Joi.string()).required(),
})
  .unknown()
  .required();

const rewrittenQuestionSchema = Joi.object<{ question: string }>({
  question: Joi.string().required(),
})
  .unknown()
  .required();

const agentTurnSchema = Joi.object<AgentTurn>({
  toolCalls: Joi.array()
    .required()
    .items(
      Joi.object({
        id: Joi.string().required(),
        name: Joi.string().required(),
        args: Joi.object().required(),
      }).unknown(),
    )
    // Otherwise the loop would go on without anything to do
    .when('answer', { is: null, then: Joi.array().min(1) }),
  modelParts: Joi.array().items(Joi.object()).required(),
  answer: Joi.object({
    answered: Joi.boolean().required(),
    answer: Joi.string().required(),
    citations: Joi.array().items(Joi.number().integer()).required(),
  })
    .unknown()
    .allow(null)
    .required(),
})
  .unknown()
  .required();

const summarySchema = Joi.object<{ summary: string }>({
  summary: Joi.string().required(),
})
  .unknown()
  .required();

/** HTTP client of the internal Python service. */
@Injectable()
export class AiService {
  private readonly baseUrl: string;
  private readonly secret: string;
  private readonly timeoutMs: number;

  constructor(
    configService: ConfigService,
    private readonly logger: CustomLoggerService,
    private readonly metrics: MetricsService,
  ) {
    this.baseUrl = configService
      .getOrThrow<string>('aiService.url')
      .replace(/\/+$/, '');
    this.secret = configService.getOrThrow<string>('aiService.internalSecret');
    this.timeoutMs = configService.getOrThrow<number>('aiService.timeoutMs');
  }

  /** Extracts, cleans and splits the text of a document. */
  async processDocument(
    input: ProcessDocumentInput,
  ): Promise<ProcessedDocument> {
    const form = new FormData();
    form.append('documentId', input.documentId);
    form.append('mimeType', input.mimeType);
    form.append(
      'file',
      new Blob([new Uint8Array(input.content)], { type: input.mimeType }),
      input.fileName,
    );

    const body = await this.post('/documents/process', form);
    const result = this.validate(processedDocumentSchema, body);
    if (result.documentId !== input.documentId) {
      throw this.invalidResponse();
    }
    return result;
  }

  /** One vector per text, in the same order. Up to 100 texts per call. */
  async embed(texts: string[], kind: EmbeddingKind): Promise<EmbeddingsResult> {
    const body = await this.post('/embeddings', { texts, kind });
    if (!this.isEmbeddingsResult(body) || body.embeddings.length !== texts.length) {
      throw this.invalidResponse();
    }
    return body;
  }

  /** Answers using only the given chunks, and tells which ones support the answer. */
  async answer(question: string, chunks: ContextChunk[]): Promise<GroundedAnswer> {
    const body = await this.post('/chat', { question, chunks });
    return this.validate(groundedAnswerSchema, body);
  }

  /** Turns a follow-up ("and the other one?") into a question that is clear on its own. */
  async rewriteQuestion(question: string, history: HistoryMessage[]): Promise<string> {
    const body = await this.post('/rewrite-question', { question, history });
    return this.validate(rewrittenQuestionSchema, body).question;
  }

  /** What the agent wants to do next, given everything that happened so far. */
  async agentStep(input: AgentStepInput): Promise<AgentTurn> {
    return this.validate(agentTurnSchema, await this.post('/agent/step', input));
  }

  async summarize(title: string, text: string): Promise<string> {
    const body = await this.post('/summarize', { title, text });
    return this.validate(summarySchema, body).summary;
  }

  private validate<T>(schema: Joi.ObjectSchema<T>, body: unknown): T {
    const result = schema.validate(body, { convert: false });
    if (result.error) {
      throw this.invalidResponse(result.error);
    }
    return result.value;
  }

  private invalidResponse(cause?: Error): AiServiceError {
    return new AiServiceError('AI service returned an invalid response', true, { cause });
  }

  /** By hand because Joi is slow with tens of thousands of numbers. */
  private isEmbeddingsResult(body: unknown): body is EmbeddingsResult {
    const { model, embeddings } = (body ?? {}) as Partial<EmbeddingsResult>;
    return (
      typeof model === 'string' &&
      Array.isArray(embeddings) &&
      embeddings.every(
        (vector) =>
          Array.isArray(vector) && vector.length > 0 && vector.every(Number.isFinite),
      )
    );
  }

  /** Measures the call. The service says in the headers what it consumed in Gemini. */
  private async post(path: string, body: object): Promise<unknown> {
    const started = performance.now();
    let headers = new Headers();
    let failed = true;
    try {
      const payload = await this.send(path, body, (received) => (headers = received));
      failed = false;
      return payload;
    } finally {
      this.metrics.record(`ai${path}`, {
        durationMs: performance.now() - started,
        failed,
        inputTokens: Number(headers.get('X-Gemini-Input-Tokens')) || 0,
        outputTokens: Number(headers.get('X-Gemini-Output-Tokens')) || 0,
      });
    }
  }

  private async send(
    path: string,
    body: object,
    onHeaders: (headers: Headers) => void,
  ): Promise<unknown> {
    const isForm = body instanceof FormData;
    let response: Response;
    let payload: unknown;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          [INTERNAL_KEY_HEADER]: this.secret,
          // For a form, fetch sets the header itself because it includes the boundary
          ...(isForm ? {} : { 'Content-Type': 'application/json' }),
        },
        body: isForm ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      onHeaders(response.headers);
      const text = await response.text();
      payload = this.parseJson(text);
    } catch (error) {
      const timedOut = (error as Error).name === 'TimeoutError';
      this.logger.warn(
        `Request to ${path} failed: ${this.describe(error as Error)}`,
        'AiService',
      );
      throw new AiServiceError(
        timedOut ? 'AI service timed out' : 'AI service is unavailable',
        true,
        { cause: error },
      );
    }

    if (response.ok) {
      return payload;
    }

    if (response.status === 401 || response.status === 403) {
      this.logger.error(
        'AI service rejected the internal key. INTERNAL_SERVICE_SECRET must match in both services.',
        undefined,
        'AiService',
      );
      throw new AiServiceError('AI service rejected the internal key', false);
    }

    // 501 means that the key or the model of Gemini is not configured
    const retryable =
      (response.status >= 500 && response.status !== 501) ||
      response.status === 408 ||
      response.status === 429;
    const reason = (payload as { message?: unknown } | undefined)?.message;
    throw new AiServiceError(
      typeof reason === 'string'
        ? reason
        : `AI service responded with status ${response.status}`,
      retryable,
    );
  }

  private parseJson(text: string): unknown {
    try {
      return JSON.parse(text);
    } catch {
      return undefined; // callers reject it as an invalid response
    }
  }

  /** `fetch` hides the useful part (ECONNREFUSED, ENOTFOUND) in `cause`. */
  private describe(error: Error): string {
    const cause = error.cause instanceof Error ? ` (${error.cause.message})` : '';
    return `${error.message}${cause}`;
  }
}
