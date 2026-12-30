import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

import {
  DocumentChunkDocument,
  DocumentChunkEntity,
} from '../schemas/document-chunk.schema';
import { ExtractedChunk } from '../../ai/ai.types';

@Injectable()
export class DocumentChunksService {
  constructor(
    @InjectModel(DocumentChunkEntity.name)
    private readonly chunkModel: Model<DocumentChunkDocument>,
  ) {}

  /**
   * Replaces every chunk of a document, so running the same job twice leaves the same
   * result. It is not a transaction (MongoDB needs a replica set for that): if it fails
   * midway, the document is still PROCESSING and the retry starts from the delete.
   */
  async replaceForDocument(
    documentId: string,
    chunks: ExtractedChunk[],
  ): Promise<void> {
    await this.deleteForDocument(documentId);
    await this.chunkModel.insertMany(
      chunks.map(({ chunkIndex, content, charStart, charEnd, pageNumber }) => ({
        documentId,
        chunkIndex,
        content,
        metadata: { charStart, charEnd, pageNumber },
      })),
    );
  }

  async deleteForDocument(documentId: string): Promise<void> {
    await this.chunkModel.deleteMany({ documentId }).exec();
  }
}
