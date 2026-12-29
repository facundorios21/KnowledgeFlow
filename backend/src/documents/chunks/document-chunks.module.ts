import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import {
  DocumentChunkEntity,
  DocumentChunkSchema,
} from '../schemas/document-chunk.schema';
import { DocumentChunksService } from './document-chunks.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: DocumentChunkEntity.name, schema: DocumentChunkSchema },
    ]),
  ],
  providers: [DocumentChunksService],
  exports: [DocumentChunksService],
})
export class DocumentChunksModule {}
