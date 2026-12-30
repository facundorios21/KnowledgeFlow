import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Joi from 'joi';

import { AiServiceError } from './ai-service.error';
import { ProcessDocumentInput, ProcessedDocument } from './ai.types';
import { CustomLoggerService } from '../common/logger/custom-logger.service';

const INTERNAL_KEY_HEADER = 'X-Internal-Service-Key';

const processedDocumentSchema = Joi.object<ProcessedDocument>({
  documentId: Joi.string().required(),
  textLength: Joi.number().integer().positive().required(),
  pageCount: Joi.number().integer().positive().allow(null).required(),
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

/** HTTP client of the internal Python service. */
@Injectable()
export class AiService {
  private readonly baseUrl: string;
  private readonly secret: string;
  private readonly timeoutMs: number;

  constructor(
    configService: ConfigService,
    private readonly logger: CustomLoggerService,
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
    const result = processedDocumentSchema.validate(body, { convert: false });
    if (result.error || result.value.documentId !== input.documentId) {
      throw new AiServiceError('AI service returned an invalid response', true, {
        cause: result.error,
      });
    }
    return result.value;
  }

  private async post(path: string, body: FormData): Promise<unknown> {
    let response: Response;
    let payload: unknown;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: { [INTERNAL_KEY_HEADER]: this.secret },
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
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

    const retryable =
      response.status >= 500 ||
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
