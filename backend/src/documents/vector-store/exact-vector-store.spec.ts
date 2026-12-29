import { Model } from 'mongoose';
import { cosineSimilarity, ExactVectorStore } from './exact-vector-store';
import { DocumentChunkDocument } from '../schemas/document-chunk.schema';

describe('ExactVectorStore', () => {
  const chunk = (id: string, embedding: number[]) => ({
    _id: id,
    documentId: 'doc-1',
    content: `texto ${id}`,
    metadata: { pageNumber: 2 },
    embedding,
  });

  const createStore = (chunks: ReturnType<typeof chunk>[]) => {
    const find = jest.fn((filter: { _id?: { $in: string[] } }) => {
      const found = chunks.filter(({ _id }) => filter._id?.$in.includes(_id) ?? true);
      const query = {
        select: () => query,
        lean: () => query,
        cursor: () => found,
        exec: () => Promise.resolve(found),
      };
      return query;
    });
    const model = { find } as unknown as Model<DocumentChunkDocument>;
    return { store: new ExactVectorStore(model), find };
  };

  const query = { embedding: [1, 0], embeddingModel: 'm', documentIds: ['doc-1'], topK: 2 };

  it('returns the best matches in order, whatever the storage order is', async () => {
    const { store } = createStore([
      chunk('medio', [1, 1]),
      chunk('peor', [0, 1]),
      chunk('mejor', [3, 0]),
      chunk('opuesto', [-1, 0]),
    ]);

    const matches = await store.search(query);

    expect(matches.map(({ chunkId }) => chunkId)).toEqual(['mejor', 'medio']);
    expect(matches[0]).toEqual({
      chunkId: 'mejor',
      documentId: 'doc-1',
      content: 'texto mejor',
      pageNumber: 2,
      score: 1,
    });
    expect(matches[1].score).toBeCloseTo(Math.SQRT1_2);
  });

  it('only looks at the allowed documents and at vectors of the same model', async () => {
    const { store, find } = createStore([]);
    await expect(store.search(query)).resolves.toEqual([]);
    expect(find).toHaveBeenNthCalledWith(1, {
      documentId: { $in: ['doc-1'] },
      embeddingModel: 'm',
    });
  });
});

describe('cosineSimilarity', () => {
  it('treats an empty direction as unrelated', () => {
    expect(cosineSimilarity([0, 0], [1, 0])).toBe(0);
  });

  it('refuses vectors of different sizes', () => {
    expect(() => cosineSimilarity([1], [1, 0])).toThrow('dimensions');
  });
});
