import { Model } from 'mongoose';
import { DocumentChunksService } from './document-chunks.service';
import { DocumentChunkDocument } from '../schemas/document-chunk.schema';

describe('DocumentChunksService', () => {
  it('removes the previous chunks before inserting the new ones', async () => {
    const calls: string[] = [];
    const deleteMany = jest.fn(() => ({
      exec: () => Promise.resolve(calls.push('delete')),
    }));
    const insertMany = jest.fn(() => Promise.resolve(calls.push('insert')));
    const service = new DocumentChunksService({
      deleteMany,
      insertMany,
    } as unknown as Model<DocumentChunkDocument>);

    await service.replaceForDocument('doc-1', [
      { chunkIndex: 0, content: 'Hola', charStart: 0, charEnd: 4, pageNumber: 1 },
    ]);

    expect(calls).toEqual(['delete', 'insert']);
    expect(deleteMany).toHaveBeenCalledWith({ documentId: 'doc-1' });
    expect(insertMany).toHaveBeenCalledWith([
      {
        documentId: 'doc-1',
        chunkIndex: 0,
        content: 'Hola',
        metadata: { charStart: 0, charEnd: 4, pageNumber: 1 },
      },
    ]);
  });
});
