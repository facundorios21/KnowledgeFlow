import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { NotFoundException } from '@nestjs/common';
import { Job, UnrecoverableError } from 'bullmq';
import { DocumentProcessingProcessor } from './document-processing.processor';
import {
  DocumentEntity,
  DocumentStatus,
} from '../../documents/schemas/document.schema';
import { CustomLoggerService } from '../../common/logger/custom-logger.service';
import { DocumentProcessingJobData } from '../constants/queue.constants';
import { STORAGE_PROVIDER } from '../../documents/storage/storage-provider.interface';
import { DocumentChunksService } from '../../documents/chunks/document-chunks.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { AiService } from '../../ai/ai.service';
import { MetricsService } from '../../metrics/metrics.service';
import { AiServiceError } from '../../ai/ai-service.error';

describe('DocumentProcessingProcessor', () => {
  let processor: DocumentProcessingProcessor;
  let mockDocModel: any;

  const content = Buffer.from('%PDF-1.4');
  const processed = {
    documentId: 'doc-123',
    textLength: 4,
    pageCount: 1,
    embeddingModel: 'model@2',
    chunks: [
      { chunkIndex: 0, content: 'Hola', charStart: 0, charEnd: 4, pageNumber: 1 },
    ],
  };
  const storage = { getFileBuffer: jest.fn() };
  const chunksService = {
    indexForDocument: jest.fn(),
    deleteForDocument: jest.fn(),
  };
  const aiService = { processDocument: jest.fn() };
  const realtime = { documentChanged: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    mockDocModel = {
      findById: jest.fn(),
      findByIdAndUpdate: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: 'doc-123', ownerId: 'user-456' }),
      }),
    };
    storage.getFileBuffer.mockResolvedValue(content);
    aiService.processDocument.mockResolvedValue(processed);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DocumentProcessingProcessor,
        {
          provide: getModelToken(DocumentEntity.name),
          useValue: mockDocModel,
        },
        { provide: STORAGE_PROVIDER, useValue: storage },
        { provide: DocumentChunksService, useValue: chunksService },
        { provide: AiService, useValue: aiService },
        { provide: RealtimeGateway, useValue: realtime },
        {
          provide: MetricsService,
          useValue: { measure: (_name: string, action: () => Promise<unknown>) => action() },
        },
        {
          provide: CustomLoggerService,
          useValue: {
            log: jest.fn(),
            error: jest.fn(),
            warn: jest.fn(),
            debug: jest.fn(),
          },
        },
      ],
    }).compile();

    processor = module.get<DocumentProcessingProcessor>(
      DocumentProcessingProcessor,
    );
  });

  it('should be defined', () => {
    expect(processor).toBeDefined();
  });

  describe('process', () => {
    it('should process document and transition status from PROCESSING to READY', async () => {
      const mockDoc = {
        _id: 'doc-123',
        fileUrl: '/uploads/documents/sample.pdf',
        fileName: 'sample.pdf',
        mimeType: 'application/pdf',
        status: DocumentStatus.PROCESSING,
        processingError: undefined,
        save: jest.fn().mockResolvedValue(true),
      };

      mockDocModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockDoc),
      });

      const mockJob = {
        id: 'doc-process-doc-123',
        data: {
          documentId: 'doc-123',
          ownerId: 'user-456',
          fileUrl: '/uploads/documents/sample.pdf',
          mimeType: 'application/pdf',
          fileName: 'sample.pdf',
        },
        attemptsMade: 0,
        opts: { attempts: 3 },
        updateProgress: jest.fn().mockResolvedValue(undefined),
      } as unknown as Job<DocumentProcessingJobData>;

      const result = await processor.process(mockJob);

      expect(result.status).toBe('READY');
      expect(realtime.documentChanged).toHaveBeenCalledWith('user-456', {
        documentId: 'doc-123',
        status: DocumentStatus.READY,
      });
      expect(aiService.processDocument).toHaveBeenCalledWith({
        documentId: 'doc-123',
        fileName: 'sample.pdf',
        mimeType: 'application/pdf',
        content,
      });
      expect(chunksService.indexForDocument).toHaveBeenCalledWith(
        'doc-123',
        processed.chunks,
        'model@2',
      );
      expect(mockDocModel.findByIdAndUpdate).toHaveBeenCalledWith('doc-123', {
        status: DocumentStatus.READY,
        processingError: null,
        textLength: 4,
        pageCount: 1,
        chunkCount: 1,
        summary: null,
      });
      expect(mockJob.updateProgress).toHaveBeenCalledWith(25);
      expect(mockJob.updateProgress).toHaveBeenCalledWith(50);
      expect(mockJob.updateProgress).toHaveBeenCalledWith(75);
      expect(mockJob.updateProgress).toHaveBeenCalledWith(100);
    });

    it('should perform an idempotent skip when document is already READY and forceReprocess is not set', async () => {
      const mockDoc = {
        _id: 'doc-123',
        status: DocumentStatus.READY,
        save: jest.fn(),
      };

      mockDocModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockDoc),
      });

      const mockJob = {
        id: 'doc-process-doc-123',
        data: {
          documentId: 'doc-123',
          ownerId: 'user-456',
          fileUrl: '/uploads/documents/sample.pdf',
          mimeType: 'application/pdf',
          fileName: 'sample.pdf',
          forceReprocess: false,
        },
        attemptsMade: 0,
        opts: { attempts: 3 },
        updateProgress: jest.fn(),
      } as unknown as Job<DocumentProcessingJobData>;

      const result = await processor.process(mockJob);

      expect(result.status).toBe('SKIPPED');
      expect(result.reason).toContain('idempotent skip');
      expect(mockDoc.save).not.toHaveBeenCalled();
      expect(mockJob.updateProgress).not.toHaveBeenCalled();
    });

    it('should reprocess a READY document when forceReprocess is true', async () => {
      const mockDoc = {
        _id: 'doc-123',
        status: DocumentStatus.READY,
        save: jest.fn().mockResolvedValue(true),
      };

      mockDocModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(mockDoc),
      });

      const mockJob = {
        id: 'doc-process-doc-123',
        data: {
          documentId: 'doc-123',
          ownerId: 'user-456',
          fileUrl: '/uploads/documents/sample.pdf',
          mimeType: 'application/pdf',
          fileName: 'sample.pdf',
          forceReprocess: true,
        },
        attemptsMade: 0,
        opts: { attempts: 3 },
        updateProgress: jest.fn().mockResolvedValue(undefined),
      } as unknown as Job<DocumentProcessingJobData>;

      const result = await processor.process(mockJob);

      expect(result.status).toBe('READY');
      expect(mockDoc.save).toHaveBeenCalled();
    });

    it('should skip gracefully when document no longer exists in database', async () => {
      mockDocModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      const mockJob = {
        id: 'doc-process-doc-999',
        data: {
          documentId: 'doc-999',
          ownerId: 'user-456',
          fileUrl: '/uploads/documents/deleted.pdf',
          mimeType: 'application/pdf',
          fileName: 'deleted.pdf',
        },
        attemptsMade: 0,
        opts: { attempts: 3 },
      } as unknown as Job<DocumentProcessingJobData>;

      const result = await processor.process(mockJob);

      expect(result.status).toBe('SKIPPED');
      expect(result.reason).toContain('not found');
    });
  });

  describe('process when a stage fails', () => {
    const job = {
      id: 'doc-process-doc-123',
      data: { documentId: 'doc-123' },
      attemptsMade: 0,
      opts: { attempts: 3 },
      updateProgress: jest.fn(),
    } as unknown as Job<DocumentProcessingJobData>;

    beforeEach(() => {
      mockDocModel.findById.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          _id: 'doc-123',
          status: DocumentStatus.PROCESSING,
        }),
      });
    });

    it('should let BullMQ retry temporary AI service failures', async () => {
      const error = new AiServiceError('AI service is unavailable', true);
      aiService.processDocument.mockRejectedValue(error);

      await expect(processor.process(job)).rejects.toBe(error);
      expect(chunksService.indexForDocument).not.toHaveBeenCalled();
      expect(mockDocModel.findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('should not retry documents that can never be processed', async () => {
      aiService.processDocument.mockRejectedValue(
        new AiServiceError('The PDF is password-protected', false),
      );

      const error = await processor.process(job).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(UnrecoverableError);
      expect((error as Error).message).toBe('The PDF is password-protected');
    });

    it('should not retry when embeddings can never be generated', async () => {
      chunksService.indexForDocument.mockRejectedValue(
        new AiServiceError('GEMINI_API_KEY is not configured', false),
      );
      await expect(processor.process(job)).rejects.toBeInstanceOf(UnrecoverableError);
    });

    it('should not retry when the stored file is missing', async () => {
      storage.getFileBuffer.mockRejectedValue(new NotFoundException());
      await expect(processor.process(job)).rejects.toBeInstanceOf(
        UnrecoverableError,
      );
    });

    it('should discard the chunks if the document was deleted meanwhile', async () => {
      mockDocModel.findByIdAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      const result = await processor.process(job);

      expect(result.status).toBe('SKIPPED');
      expect(chunksService.deleteForDocument).toHaveBeenCalledWith('doc-123');
    });
  });

  describe('onFailed', () => {
    it('should mark document as FAILED on the first attempt when the error is unrecoverable', async () => {
      await processor.onFailed(
        {
          id: 'doc-process-doc-123',
          data: { documentId: 'doc-123' },
          attemptsMade: 1,
          opts: { attempts: 3 },
        } as unknown as Job<DocumentProcessingJobData>,
        new UnrecoverableError('No text found'),
      );

      expect(mockDocModel.findByIdAndUpdate).toHaveBeenCalledWith('doc-123', {
        status: DocumentStatus.FAILED,
        processingError: 'No text found',
      });
    });

    it('should NOT mark document as FAILED on intermediate retry failures', async () => {
      const mockJob = {
        id: 'doc-process-doc-123',
        data: { documentId: 'doc-123' },
        attemptsMade: 1,
        opts: { attempts: 3 },
      } as unknown as Job<DocumentProcessingJobData>;

      await processor.onFailed(mockJob, new Error('Temporary network timeout'));

      expect(mockDocModel.findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('should mark document as FAILED and store processingError when all retries are exhausted', async () => {
      mockDocModel.findByIdAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(true),
      });

      const mockJob = {
        id: 'doc-process-doc-123',
        data: { documentId: 'doc-123' },
        attemptsMade: 3,
        opts: { attempts: 3 },
      } as unknown as Job<DocumentProcessingJobData>;

      await processor.onFailed(
        mockJob,
        new Error('AI service connection refused'),
      );

      expect(mockDocModel.findByIdAndUpdate).toHaveBeenCalledWith('doc-123', {
        status: DocumentStatus.FAILED,
        processingError: 'AI service connection refused',
      });
    });
  });
});
