import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

import {
  DocumentChunkDocument,
  DocumentChunkEntity,
} from '../schemas/document-chunk.schema';
import { AiService } from '../../ai/ai.service';
import { AiServiceError } from '../../ai/ai-service.error';
import { ExtractedChunk } from '../../ai/ai.types';

/** Limit of a single embeddings call. */
const EMBEDDING_BATCH_SIZE = 100;

@Injectable()
export class DocumentChunksService {
  constructor(
    @InjectModel(DocumentChunkEntity.name)
    private readonly chunkModel: Model<DocumentChunkDocument>,
    private readonly aiService: AiService,
  ) {}

  /**
   * Leaves stored exactly the given chunks, each with its embedding. Chunks that did not
   * change keep the embedding they had, because generating it costs money: reprocessing an
   * identical document is free, and a retry continues from the last batch that was stored.
   */
  async indexForDocument(
    documentId: string,
    chunks: ExtractedChunk[],
    embeddingModel: string,
  ): Promise<void> {
    const stored = await this.chunkModel.find({ documentId }).lean().exec();
    const storedByIndex = new Map(stored.map((chunk) => [chunk.chunkIndex, chunk]));

    const reusable = new Set<number>();
    for (const chunk of chunks) {
      const previous = storedByIndex.get(chunk.chunkIndex);
      if (
        previous?.embeddingModel === embeddingModel &&
        previous.content === chunk.content &&
        previous.metadata.charStart === chunk.charStart &&
        previous.metadata.pageNumber === chunk.pageNumber
      ) {
        reusable.add(chunk.chunkIndex);
      }
    }

    const stale = stored.filter((chunk) => !reusable.has(chunk.chunkIndex));
    if (stale.length > 0) {
      await this.chunkModel
        .deleteMany({ _id: { $in: stale.map((chunk) => chunk._id) } })
        .exec();
    }

    const pending = chunks.filter((chunk) => !reusable.has(chunk.chunkIndex));
    for (let i = 0; i < pending.length; i += EMBEDDING_BATCH_SIZE) {
      await this.storeBatch(
        documentId,
        pending.slice(i, i + EMBEDDING_BATCH_SIZE),
        embeddingModel,
      );
    }
  }

  /** Rebuilds the text of a document. Neighbouring chunks overlap, so the repeats are cut. */
  async getText(documentId: string): Promise<string> {
    const chunks = await this.chunkModel
      .find({ documentId })
      .sort({ chunkIndex: 1 })
      .lean()
      .exec();

    let text = '';
    let end = 0;
    for (const { content, metadata } of chunks) {
      if (metadata.charStart > end) {
        text += '\n'; // the spaces between chunks are not stored
      }
      // Positions count Unicode characters, while slice() on a string counts UTF-16 units
      text += Array.from(content)
        .slice(Math.max(0, end - metadata.charStart))
        .join('');
      end = Math.max(end, metadata.charEnd);
    }
    return text.trim();
  }

  async deleteForDocument(documentId: string): Promise<void> {
    await this.chunkModel.deleteMany({ documentId }).exec();
  }

  private async storeBatch(
    documentId: string,
    batch: ExtractedChunk[],
    embeddingModel: string,
  ): Promise<void> {
    const { model, embeddings } = await this.aiService.embed(
      batch.map((chunk) => chunk.content),
      'document',
    );
    if (model !== embeddingModel) {
      throw new AiServiceError(
        'The embedding model changed while the document was being processed',
        true,
      );
    }
    await this.chunkModel.insertMany(
      batch.map(({ chunkIndex, content, charStart, charEnd, pageNumber }, i) => ({
        documentId,
        chunkIndex,
        content,
        metadata: { charStart, charEnd, pageNumber },
        embedding: embeddings[i],
        embeddingModel,
      })),
    );
  }
}
