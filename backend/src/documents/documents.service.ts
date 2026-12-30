import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  Inject,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, FilterQuery } from 'mongoose';
import * as path from 'path';

import {
  DocumentEntity,
  DocumentEntityDocument,
  DocumentStatus,
} from './schemas/document.schema';
import { StorageProvider, STORAGE_PROVIDER } from './storage/storage-provider.interface';
import { DocumentChunksService } from './chunks/document-chunks.service';
import { RagService, ReadableDocument } from './rag/rag.service';
import { FileValidationService } from './validators/file-validation.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { DocumentStatsDto } from './dto/document-stats.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { QueryDocumentsDto } from './dto/query-documents.dto';
import {
  AskDocumentResponseDto,
  DocumentSourceDto,
  SummarizeDocumentResponseDto,
} from './dto/ask-document.dto';
import {
  DocumentResponseDto,
  PaginatedDocumentsResponseDto,
} from './dto/document-response.dto';
import { UserRole } from '../common/decorators/roles.decorator';
import { CustomLoggerService } from '../common/logger/custom-logger.service';
import { DocumentProcessingProducer } from '../queues/producers/document-processing.producer';

/** What the agent can know of a document without reading it. */
export interface LibraryDocument extends ReadableDocument {
  description: string;
  tags: string[];
  createdAt: Date;
}

export interface UserContext {
  id: string;
  role: string;
}

/** Escapes regex metacharacters so user input is always matched literally. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class DocumentsService {
  constructor(
    @InjectModel(DocumentEntity.name)
    private readonly documentModel: Model<DocumentEntityDocument>,
    @Inject(STORAGE_PROVIDER)
    private readonly storageProvider: StorageProvider,
    private readonly fileValidationService: FileValidationService,
    private readonly documentChunksService: DocumentChunksService,
    private readonly ragService: RagService,
    private readonly documentProcessingProducer: DocumentProcessingProducer,
    private readonly logger: CustomLoggerService,
  ) {}

  async create(
    file: Express.Multer.File,
    createDto: CreateDocumentDto,
    user: UserContext,
  ): Promise<DocumentResponseDto> {
    // 1. Rigorous File Validation (MIME, Extension, Size, Magic Bytes)
    const validated = this.fileValidationService.validateFile(file);

    // 2. Persist File to Storage
    const { fileUrl } = await this.storageProvider.saveFile(file);

    // 3. Fallback Title to original filename if omitted
    const title =
      createDto.title && createDto.title.trim().length > 0
        ? createDto.title.trim()
        : path.parse(file.originalname).name;

    // 4. Create Document in Database
    const doc = await this.documentModel.create({
      title,
      description: createDto.description || '',
      fileName: file.originalname,
      fileUrl,
      mimeType: validated.mimeType,
      size: validated.size,
      ownerId: user.id,
      status: DocumentStatus.PROCESSING,
      tags: createDto.tags || [],
    });

    this.logger.log(
      `Document created with ID ${doc._id.toString()} by user ${user.id}`,
      'DocumentsService',
    );

    // 5. Enqueue asynchronous processing job in BullMQ
    try {
      await this.documentProcessingProducer.enqueueDocumentProcessing({
        documentId: doc._id.toString(),
        ownerId: user.id,
        fileUrl: doc.fileUrl,
        mimeType: doc.mimeType,
        fileName: doc.fileName,
      });
    } catch (queueError) {
      this.logger.error(
        `Failed to enqueue processing job for document ${doc._id.toString()}: ${(queueError as Error).message}`,
        (queueError as Error).stack,
        'DocumentsService',
      );
      doc.status = DocumentStatus.FAILED;
      doc.processingError = `Queue dispatch error: ${(queueError as Error).message}`;
      await doc.save();
    }

    return this.mapToDto(doc);
  }

  async findAll(
    query: QueryDocumentsDto,
    user: UserContext,
  ): Promise<PaginatedDocumentsResponseDto> {
    const filter: FilterQuery<DocumentEntityDocument> = {};

    // RBAC: Non-admin users only view their own documents
    if (user.role !== (UserRole.ADMIN as string)) {
      filter.ownerId = user.id;
    }

    if (query.status) {
      filter.status = query.status;
    }

    if (query.tag) {
      filter.tags = query.tag.toLowerCase();
    }

    if (query.search && query.search.trim().length > 0) {
      const regex = new RegExp(escapeRegExp(query.search.trim()), 'i');
      filter.$or = [{ title: regex }, { description: regex }, { tags: regex }];
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.max(1, Math.min(100, query.limit || 10));
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.documentModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.documentModel.countDocuments(filter).exec(),
    ]);

    return {
      data: data.map((d) => this.mapToDto(d)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /** Counts the same documents that `findAll` lists. */
  async getStats(user: UserContext): Promise<DocumentStatsDto> {
    const owner = user.role === (UserRole.ADMIN as string) ? {} : { ownerId: user.id };
    const count = (...statuses: DocumentStatus[]) =>
      this.documentModel.countDocuments({ ...owner, status: { $in: statuses } }).exec();
    const [ready, pending, failed] = await Promise.all([
      count(DocumentStatus.READY),
      count(DocumentStatus.UPLOADING, DocumentStatus.PROCESSING),
      count(DocumentStatus.FAILED),
    ]);
    return { total: ready + pending + failed, ready, pending, failed };
  }

  async findById(id: string, user: UserContext): Promise<DocumentResponseDto> {
    const doc = await this.findEntityById(id);
    this.checkPermission(doc, user);
    return this.mapToDto(doc);
  }

  async update(
    id: string,
    updateDto: UpdateDocumentDto,
    user: UserContext,
  ): Promise<DocumentResponseDto> {
    const doc = await this.findEntityById(id);
    this.checkPermission(doc, user);

    if (updateDto.title !== undefined) doc.title = updateDto.title.trim();
    if (updateDto.description !== undefined) doc.description = updateDto.description.trim();
    if (updateDto.tags !== undefined) doc.tags = updateDto.tags;

    await doc.save();
    this.logger.log(`Document ${id} updated by user ${user.id}`, 'DocumentsService');
    return this.mapToDto(doc);
  }

  async remove(id: string, user: UserContext): Promise<{ message: string; id: string }> {
    const doc = await this.findEntityById(id);
    this.checkPermission(doc, user);

    // Delete physical file
    await this.storageProvider.deleteFile(doc.fileUrl);

    // Delete database record
    await this.documentModel.findByIdAndDelete(id).exec();

    // Delete extracted text last: a job still running checks that the document exists
    // after storing its chunks, and removes them if it does not
    await this.documentChunksService.deleteForDocument(id);
    this.logger.log(`Document ${id} removed by user ${user.id}`, 'DocumentsService');

    return { message: 'Document successfully deleted', id };
  }

  async process(id: string, user: UserContext): Promise<DocumentResponseDto> {
    const doc = await this.findEntityById(id);
    this.checkPermission(doc, user);

    doc.status = DocumentStatus.PROCESSING;
    doc.processingError = undefined;
    await doc.save();

    await this.documentProcessingProducer.enqueueDocumentProcessing({
      documentId: doc._id.toString(),
      ownerId: doc.ownerId.toString(),
      fileUrl: doc.fileUrl,
      mimeType: doc.mimeType,
      fileName: doc.fileName,
      forceReprocess: true,
    });

    this.logger.log(
      `Reprocessing job enqueued in BullMQ for document ${id}`,
      'DocumentsService',
    );

    return this.mapToDto(doc);
  }

  async summarize(id: string, user: UserContext): Promise<SummarizeDocumentResponseDto> {
    const doc = await this.findReadyDocument(id, user);
    if (doc.summary) {
      return { documentId: id, summary: doc.summary };
    }

    const summary = await this.ragService.summarize(this.toReadable(doc));
    // Not saved if the document started to be reprocessed meanwhile: its text may change
    await this.documentModel
      .updateOne({ _id: id, status: DocumentStatus.READY }, { summary })
      .exec();
    return { documentId: id, summary };
  }

  async ask(
    id: string,
    question: string,
    user: UserContext,
  ): Promise<AskDocumentResponseDto> {
    const doc = await this.findReadyDocument(id, user);
    const result = await this.ragService.ask(question, [this.toReadable(doc)]);
    return { documentId: id, question, ...result };
  }

  /** Semantic search. Like `findAll`, administrators search in every document. */
  async search(
    query: string,
    limit: number | undefined,
    user: UserContext,
  ): Promise<DocumentSourceDto[]> {
    return this.ragService.search(query, await this.findReadable(user), limit);
  }

  /** READY documents the user may read, limited to `ids` unless it is empty. */
  async findReadable(user: UserContext, ids: string[] = []): Promise<LibraryDocument[]> {
    const filter: FilterQuery<DocumentEntityDocument> = { status: DocumentStatus.READY };
    if (user.role !== (UserRole.ADMIN as string)) {
      filter.ownerId = user.id;
    }
    if (ids.length > 0) {
      filter._id = { $in: ids };
    }
    const docs = await this.documentModel.find(filter).select('title description tags createdAt').exec();
    return docs.map((doc) => ({
      ...this.toReadable(doc),
      description: doc.description,
      tags: doc.tags,
      createdAt: doc.createdAt!,
    }));
  }

  private toReadable(doc: DocumentEntityDocument): ReadableDocument {
    return { id: doc._id.toString(), title: doc.title };
  }

  private async findReadyDocument(
    id: string,
    user: UserContext,
  ): Promise<DocumentEntityDocument> {
    const doc = await this.findEntityById(id);
    this.checkPermission(doc, user);
    if (doc.status !== DocumentStatus.READY) {
      throw new BadRequestException(
        `The document must be READY, and its status is ${doc.status}`,
      );
    }
    return doc;
  }

  private async findEntityById(id: string): Promise<DocumentEntityDocument> {
    const doc = await this.documentModel.findById(id).exec();
    if (!doc) {
      throw new NotFoundException(`Document with ID "${id}" not found`);
    }
    return doc;
  }

  private checkPermission(doc: DocumentEntityDocument, user: UserContext): void {
    if (user.role === (UserRole.ADMIN as string)) {
      return;
    }
    if (doc.ownerId.toString() !== user.id) {
      throw new ForbiddenException('You do not have permission to access this document');
    }
  }

  private mapToDto(doc: DocumentEntityDocument): DocumentResponseDto {
    return {
      id: doc._id.toString(),
      title: doc.title,
      description: doc.description,
      fileName: doc.fileName,
      fileUrl: doc.fileUrl,
      mimeType: doc.mimeType,
      size: doc.size,
      ownerId: doc.ownerId.toString(),
      status: doc.status,
      tags: doc.tags,
      processingError: doc.processingError,
      textLength: doc.textLength,
      pageCount: doc.pageCount,
      chunkCount: doc.chunkCount,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
