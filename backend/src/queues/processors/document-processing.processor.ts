import { Inject, NotFoundException } from '@nestjs/common';
import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Job, UnrecoverableError } from 'bullmq';

import {
  DOCUMENT_PROCESSING_QUEUE,
  DocumentProcessingJobData,
  DocumentProcessingJobResult,
} from '../constants/queue.constants';
import {
  DocumentEntity,
  DocumentEntityDocument,
  DocumentStatus,
} from '../../documents/schemas/document.schema';
import {
  STORAGE_PROVIDER,
  StorageProvider,
} from '../../documents/storage/storage-provider.interface';
import { DocumentChunksService } from '../../documents/chunks/document-chunks.service';
import { AiService } from '../../ai/ai.service';
import { MetricsService } from '../../metrics/metrics.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { AiServiceError } from '../../ai/ai-service.error';
import { ProcessedDocument } from '../../ai/ai.types';
import { CustomLoggerService } from '../../common/logger/custom-logger.service';

@Processor(DOCUMENT_PROCESSING_QUEUE)
export class DocumentProcessingProcessor extends WorkerHost {
  constructor(
    @InjectModel(DocumentEntity.name)
    private readonly documentModel: Model<DocumentEntityDocument>,
    @Inject(STORAGE_PROVIDER)
    private readonly storageProvider: StorageProvider,
    private readonly documentChunksService: DocumentChunksService,
    private readonly aiService: AiService,
    private readonly realtime: RealtimeGateway,
    private readonly metrics: MetricsService,
    private readonly logger: CustomLoggerService,
  ) {
    super();
  }

  async process(
    job: Job<DocumentProcessingJobData>,
  ): Promise<DocumentProcessingJobResult> {
    const { documentId, forceReprocess } = job.data;

    this.logger.log(
      `Processing job ${job.id} for document ${documentId} (Attempt ${job.attemptsMade + 1}/${job.opts.attempts || 1})`,
      'DocumentProcessingProcessor',
    );

    // 1. Fetch document & check idempotency
    const doc = await this.documentModel.findById(documentId).exec();

    if (!doc) {
      this.logger.warn(
        `Document ${documentId} no longer exists in database. Skipping job ${job.id}.`,
        'DocumentProcessingProcessor',
      );
      return {
        documentId,
        status: 'SKIPPED',
        reason: 'Document not found in database',
        processedAt: new Date().toISOString(),
      };
    }

    if (doc.status === DocumentStatus.READY && !forceReprocess) {
      this.logger.log(
        `Document ${documentId} is already in READY status. Idempotent skip for job ${job.id}.`,
        'DocumentProcessingProcessor',
      );
      return {
        documentId,
        status: 'SKIPPED',
        reason: 'Document already processed (idempotent skip)',
        processedAt: new Date().toISOString(),
      };
    }

    // 2. Ensure status is PROCESSING and clear previous error
    if (doc.status !== DocumentStatus.PROCESSING || doc.processingError) {
      doc.status = DocumentStatus.PROCESSING;
      doc.processingError = undefined;
      await doc.save();
    }

    // 3. Execute pipeline stages with progress reporting
    const processed = await this.metrics.measure(
      'document',
      () => this.extractAndIndex(job, doc),
      ({ chunks }) => ({ chunks: chunks.length }),
    );

    // 4. Mark document as READY. It may have been deleted while it was being processed
    const updated = await this.documentModel
      .findByIdAndUpdate(documentId, {
        status: DocumentStatus.READY,
        processingError: null,
        textLength: processed.textLength,
        pageCount: processed.pageCount,
        chunkCount: processed.chunks.length,
        summary: null,
      })
      .exec();

    if (!updated) {
      await this.documentChunksService.deleteForDocument(documentId);
      this.logger.warn(
        `Document ${documentId} was deleted while being processed. Its chunks were discarded.`,
        'DocumentProcessingProcessor',
      );
      return {
        documentId,
        status: 'SKIPPED',
        reason: 'Document deleted during processing',
        processedAt: new Date().toISOString(),
      };
    }
    this.notify(updated, DocumentStatus.READY);
    await job.updateProgress(100);

    this.logger.log(
      `Document ${documentId} marked as READY (${processed.textLength} characters, ${processed.chunks.length} chunks)`,
      'DocumentProcessingProcessor',
    );

    return {
      documentId,
      status: 'READY',
      processedAt: new Date().toISOString(),
    };
  }

  private async extractAndIndex(
    job: Job<DocumentProcessingJobData>,
    doc: DocumentEntityDocument,
  ): Promise<ProcessedDocument> {
    const content = await this.readFile(doc.fileUrl);
    await job.updateProgress(25);

    const processed = await this.extractText(doc, content);
    await job.updateProgress(50);

    await this.permanentFailuresAreUnrecoverable(() =>
      this.documentChunksService.indexForDocument(
        job.data.documentId,
        processed.chunks,
        processed.embeddingModel,
      ),
    );
    await job.updateProgress(75);
    return processed;
  }

  /** Failures that would repeat on every attempt become UnrecoverableError: no retries. */
  private async readFile(fileUrl: string): Promise<Buffer> {
    try {
      return await this.storageProvider.getFileBuffer(fileUrl);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw new UnrecoverableError('The stored file no longer exists');
      }
      throw error;
    }
  }

  private async extractText(
    doc: DocumentEntityDocument,
    content: Buffer,
  ): Promise<ProcessedDocument> {
    return this.permanentFailuresAreUnrecoverable(() =>
      this.aiService.processDocument({
        documentId: doc._id.toString(),
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        content,
      }),
    );
  }

  private async permanentFailuresAreUnrecoverable<T>(
    call: () => Promise<T>,
  ): Promise<T> {
    try {
      return await call();
    } catch (error) {
      if (error instanceof AiServiceError && !error.retryable) {
        throw new UnrecoverableError(error.message);
      }
      throw error;
    }
  }

  private notify(doc: DocumentEntityDocument, status: DocumentStatus): void {
    this.realtime.documentChanged(doc.ownerId.toString(), {
      documentId: doc._id.toString(),
      status,
    });
  }

  @OnWorkerEvent('failed')
  async onFailed(
    job: Job<DocumentProcessingJobData> | undefined,
    error: Error,
  ): Promise<void> {
    if (!job) {
      this.logger.error(
        `Worker failed without job context: ${error.message}`,
        error.stack,
        'DocumentProcessingProcessor',
      );
      return;
    }

    const { documentId } = job.data;
    const maxAttempts = job.opts.attempts || 1;
    const isFinalAttempt =
      error instanceof UnrecoverableError || job.attemptsMade >= maxAttempts;

    this.logger.error(
      `Job ${job.id} for document ${documentId} failed on attempt ${job.attemptsMade}/${maxAttempts}: ${error.message}`,
      error.stack,
      'DocumentProcessingProcessor',
    );

    if (isFinalAttempt) {
      try {
        const updated = await this.documentModel
          .findByIdAndUpdate(documentId, {
            status: DocumentStatus.FAILED,
            processingError: error.message || 'Unknown processing failure',
          })
          .exec();
        if (updated) {
          this.notify(updated, DocumentStatus.FAILED);
        }

        this.logger.warn(
          `Document ${documentId} marked as FAILED after ${job.attemptsMade} attempt(s).`,
          'DocumentProcessingProcessor',
        );
      } catch (dbErr) {
        this.logger.error(
          `Failed to update document ${documentId} to FAILED status: ${(dbErr as Error).message}`,
          (dbErr as Error).stack,
          'DocumentProcessingProcessor',
        );
      }
    }
  }
}
