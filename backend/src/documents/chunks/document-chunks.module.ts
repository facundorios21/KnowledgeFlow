import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import {
  DocumentChunkEntity,
  DocumentChunkSchema,
} from '../schemas/document-chunk.schema';
import { AiModule } from '../../ai/ai.module';
import { ExactVectorStore } from '../vector-store/exact-vector-store';
import { VECTOR_STORE } from '../vector-store/vector-store.interface';
import { DocumentChunksService } from './document-chunks.service';

@Module({
  imports: [
    AiModule,
    MongooseModule.forFeature([
      { name: DocumentChunkEntity.name, schema: DocumentChunkSchema },
    ]),
  ],
  providers: [
    DocumentChunksService,
    { provide: VECTOR_STORE, useClass: ExactVectorStore },
  ],
  exports: [DocumentChunksService, VECTOR_STORE],
})
export class DocumentChunksModule {}
