import { Model } from 'mongoose';
import { DocumentChunksService } from './document-chunks.service';
import { DocumentChunkDocument } from '../schemas/document-chunk.schema';
import { AiService } from '../../ai/ai.service';
import { ExtractedChunk } from '../../ai/ai.types';

describe('DocumentChunksService', () => {
  const MODEL = 'model@2';
  const chunk = (chunkIndex: number, content = `texto ${chunkIndex}`): ExtractedChunk => ({
    chunkIndex,
    content,
    charStart: chunkIndex * 10,
    charEnd: chunkIndex * 10 + content.length,
    pageNumber: 1,
  });
  const stored = (source: ExtractedChunk, embeddingModel = MODEL) => ({
    _id: `id-${source.chunkIndex}`,
    chunkIndex: source.chunkIndex,
    content: source.content,
    metadata: {
      charStart: source.charStart,
      charEnd: source.charEnd,
      pageNumber: source.pageNumber,
    },
    embeddingModel,
  });

  let existing: unknown[];
  const deleteMany = jest.fn(() => ({ exec: () => Promise.resolve() }));
  const insertMany = jest.fn<Promise<void>, [unknown[]]>(() => Promise.resolve());
  const embed = jest.fn();

  const query = {
    sort: () => query,
    lean: () => query,
    exec: () => Promise.resolve(existing),
  };
  const service = new DocumentChunksService(
    { find: () => query, deleteMany, insertMany } as unknown as Model<DocumentChunkDocument>,
    { embed } as unknown as AiService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    existing = [];
    embed.mockImplementation((texts: string[]) =>
      Promise.resolve({ model: MODEL, embeddings: texts.map((text) => [text.length, 1]) }),
    );
  });

  describe('indexForDocument', () => {
    it('stores every chunk with its embedding', async () => {
      await service.indexForDocument('doc-1', [chunk(0, 'Hola')], MODEL);

      expect(embed).toHaveBeenCalledWith(['Hola'], 'document');
      expect(insertMany).toHaveBeenCalledWith([
        {
          documentId: 'doc-1',
          chunkIndex: 0,
          content: 'Hola',
          metadata: { charStart: 0, charEnd: 4, pageNumber: 1 },
          embedding: [4, 1],
          embeddingModel: MODEL,
        },
      ]);
    });

    it('does not pay again for chunks that did not change', async () => {
      const chunks = [chunk(0), chunk(1)];
      existing = chunks.map((c) => stored(c));

      await service.indexForDocument('doc-1', chunks, MODEL);

      expect(embed).not.toHaveBeenCalled();
      expect(deleteMany).not.toHaveBeenCalled();
      expect(insertMany).not.toHaveBeenCalled();
    });

    it('replaces only what changed and removes what is left over', async () => {
      existing = [stored(chunk(0)), stored(chunk(1, 'viejo')), stored(chunk(2))];

      await service.indexForDocument('doc-1', [chunk(0), chunk(1, 'nuevo')], MODEL);

      expect(deleteMany).toHaveBeenCalledWith({ _id: { $in: ['id-1', 'id-2'] } });
      expect(embed).toHaveBeenCalledTimes(1);
      expect(embed).toHaveBeenCalledWith(['nuevo'], 'document');
    });

    it('generates everything again when the model changes', async () => {
      existing = [stored(chunk(0), 'old-model@2')];
      await service.indexForDocument('doc-1', [chunk(0)], MODEL);
      expect(deleteMany).toHaveBeenCalledWith({ _id: { $in: ['id-0'] } });
      expect(insertMany).toHaveBeenCalledTimes(1);
    });

    it('stores batch by batch, so a failure keeps the previous ones', async () => {
      const chunks = Array.from({ length: 150 }, (_, i) => chunk(i));
      const error = new Error('quota');
      embed.mockImplementationOnce((texts: string[]) =>
        Promise.resolve({ model: MODEL, embeddings: texts.map(() => [1, 1]) }),
      );
      embed.mockRejectedValueOnce(error);

      await expect(service.indexForDocument('doc-1', chunks, MODEL)).rejects.toBe(error);

      expect(insertMany).toHaveBeenCalledTimes(1);
      expect(insertMany.mock.calls[0][0]).toHaveLength(100);
    });

    it('never stores vectors of a model other than the expected one', async () => {
      embed.mockResolvedValue({ model: 'other@2', embeddings: [[1, 1]] });
      await expect(
        service.indexForDocument('doc-1', [chunk(0)], MODEL),
      ).rejects.toMatchObject({ retryable: true });
      expect(insertMany).not.toHaveBeenCalled();
    });
  });

  describe('getText', () => {
    it('removes the overlap, also after characters that take two UTF-16 units', async () => {
      // Text: "😀 uno dos tres", cut as [0, 9) and [6, 14)
      existing = [
        { content: '😀 uno dos', metadata: { charStart: 0, charEnd: 9 } },
        { content: 'dos tres', metadata: { charStart: 6, charEnd: 14 } },
      ];
      await expect(service.getText('doc-1')).resolves.toBe('😀 uno dos tres');
    });

    it('separates chunks that do not overlap', async () => {
      existing = [
        { content: 'uno', metadata: { charStart: 0, charEnd: 3 } },
        { content: 'dos', metadata: { charStart: 5, charEnd: 8 } },
      ];
      await expect(service.getText('doc-1')).resolves.toBe('uno\ndos');
    });
  });
});
