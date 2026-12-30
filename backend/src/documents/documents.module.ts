import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule } from '@nestjs/config';

import {
  DocumentEntity,
  DocumentEntitySchema,
} from './schemas/document.schema';
import { DocumentsService } from './documents.service';
import { DocumentsController } from './documents.controller';
import { FileValidationService } from './validators/file-validation.service';
import { StorageModule } from './storage/storage.module';
import { DocumentChunksModule } from './chunks/document-chunks.module';
import { RagService } from './rag/rag.service';
import { AiModule } from '../ai/ai.module';
import { CustomLoggerService } from '../common/logger/custom-logger.service';
import { QueuesModule } from '../queues/queues.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: DocumentEntity.name, schema: DocumentEntitySchema },
    ]),
    ConfigModule,
    QueuesModule,
    StorageModule,
    AiModule,
    DocumentChunksModule,
  ],
  controllers: [DocumentsController],
  providers: [
    DocumentsService,
    RagService,
    FileValidationService,
    CustomLoggerService,
  ],
  exports: [DocumentsService, RagService, MongooseModule],
})
export class DocumentsModule {}
