import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import {
  DocumentChunkDocument,
  DocumentChunkEntity,
} from '../schemas/document-chunk.schema';
import { VectorMatch, VectorQuery, VectorStore } from './vector-store.interface';

/**
 * Compares the question with every chunk of the allowed documents. The result is exact and
 * needs nothing besides MongoDB, but the time grows with the number of chunks. For large
 * collections, replace it with an implementation based on MongoDB Vector Search.
 */
@Injectable()
export class ExactVectorStore implements VectorStore {
  constructor(
    @InjectModel(DocumentChunkEntity.name)
    private readonly chunkModel: Model<DocumentChunkDocument>,
  ) {}

  async search(query: VectorQuery): Promise<VectorMatch[]> {
    const best: { id: Types.ObjectId; score: number }[] = [];

    // A cursor of vectors only: neither every vector nor every text is held in memory
    const cursor = this.chunkModel
      .find({
        documentId: { $in: query.documentIds },
        embeddingModel: query.embeddingModel,
      })
      .select('+embedding -content -metadata')
      .lean()
      .cursor();

    for await (const chunk of cursor) {
      const score = cosineSimilarity(query.embedding, chunk.embedding);
      if (best.length === query.topK && score <= best[best.length - 1].score) {
        continue;
      }
      const position = best.findIndex((other) => score > other.score);
      best.splice(position === -1 ? best.length : position, 0, {
        id: chunk._id,
        score,
      });
      best.length = Math.min(best.length, query.topK);
    }

    const chunks = await this.chunkModel
      .find({ _id: { $in: best.map(({ id }) => id) } })
      .lean()
      .exec();
    const byId = new Map(chunks.map((chunk) => [chunk._id.toString(), chunk]));

    return best.flatMap(({ id, score }) => {
      const chunk = byId.get(id.toString());
      if (!chunk) {
        return []; // deleted between both queries
      }
      return {
        chunkId: id.toString(),
        documentId: chunk.documentId.toString(),
        content: chunk.content,
        pageNumber: chunk.metadata.pageNumber,
        score,
      };
    });
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error(`Cannot compare vectors of ${a.length} and ${b.length} dimensions`);
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const norm = Math.sqrt(normA * normB);
  return norm === 0 ? 0 : dot / norm;
}
