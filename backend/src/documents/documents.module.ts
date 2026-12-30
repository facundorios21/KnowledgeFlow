import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';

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
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        // Files are held in memory: stop reading a huge one instead of rejecting it at the end
        limits: {
          files: 1,
          fileSize: configService.getOrThrow<number>('processing.maxFileSizeMb') * 1024 * 1024 + 1,
        },
        // Browsers send the file name in UTF-8, but multer reads it as latin1 by default
        defParamCharset: 'utf8',
      }),
    }),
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
