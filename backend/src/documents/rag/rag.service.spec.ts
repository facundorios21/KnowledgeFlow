import {
  BadGatewayException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { RagService } from './rag.service';
import { AiService } from '../../ai/ai.service';
import { AiServiceError } from '../../ai/ai-service.error';
import { MetricsService } from '../../metrics/metrics.service';
import { DocumentChunksService } from '../chunks/document-chunks.service';

describe('RagService', () => {
  const document = { id: 'doc-1', title: 'Reglamento' };
  const match = (chunkId: string, score: number) => ({
    chunkId,
    documentId: 'doc-1',
    content: `texto ${chunkId}`,
    pageNumber: 1,
    score,
  });

  const ai = { embed: jest.fn(), answer: jest.fn(), rewriteQuestion: jest.fn(), summarize: jest.fn() };
  const chunks = { getText: jest.fn() };
  const vectorStore = { search: jest.fn() };
  const service = new RagService(
    new ConfigService({ processing: { topK: 5 } }),
    ai as unknown as AiService,
    chunks as unknown as DocumentChunksService,
    vectorStore,
    { measure: (_name: string, action: () => Promise<unknown>) => action() } as unknown as MetricsService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    ai.embed.mockResolvedValue({ model: 'm', embeddings: [[1, 0]] });
    vectorStore.search.mockResolvedValue([match('c1', 0.876), match('c2', 0.5)]);
  });

  it('answers with the retrieved chunks and returns only the cited ones', async () => {
    ai.answer.mockResolvedValue({ answered: true, answer: '14 días', citedChunkIds: ['c1'] });

    const result = await service.ask('¿Vacaciones?', [document]);

    expect(ai.embed).toHaveBeenCalledWith(['¿Vacaciones?'], 'query');
    expect(vectorStore.search).toHaveBeenCalledWith({
      embedding: [1, 0],
      embeddingModel: 'm',
      documentIds: ['doc-1'],
      topK: 5,
    });
    expect(ai.answer).toHaveBeenCalledWith('¿Vacaciones?', [
      { chunkId: 'c1', documentTitle: 'Reglamento', content: 'texto c1' },
      { chunkId: 'c2', documentTitle: 'Reglamento', content: 'texto c2' },
    ]);
    expect(result).toEqual({
      answered: true,
      answer: '14 días',
      sources: [
        {
          documentId: 'doc-1',
          documentTitle: 'Reglamento',
          chunkId: 'c1',
          pageNumber: 1,
          content: 'texto c1',
          relevance: 0.88,
        },
      ],
    });
  });

  it('searches and answers a follow-up as a question clear on its own', async () => {
    const history = [{ role: 'user' as const, content: '¿Vacaciones?' }];
    ai.rewriteQuestion.mockResolvedValue('¿Vacaciones con jornada parcial?');
    ai.answer.mockResolvedValue({ answered: true, answer: '7', citedChunkIds: ['c1'] });

    await service.ask('¿Y con jornada parcial?', [document], history);

    expect(ai.rewriteQuestion).toHaveBeenCalledWith('¿Y con jornada parcial?', history);
    expect(ai.embed).toHaveBeenCalledWith(['¿Vacaciones con jornada parcial?'], 'query');
    expect(ai.answer).toHaveBeenCalledWith(
      '¿Vacaciones con jornada parcial?',
      expect.any(Array),
    );
  });

  it('asks to reprocess a document without vectors of the current model', async () => {
    vectorStore.search.mockResolvedValue([]);
    await expect(service.ask('x', [document])).rejects.toBeInstanceOf(ConflictException);
    expect(ai.answer).not.toHaveBeenCalled();
  });

  it('does not call Gemini when there is nothing to search', async () => {
    await expect(service.search('x', [])).resolves.toEqual([]);
    expect(ai.embed).not.toHaveBeenCalled();
  });

  it.each([
    [true, ServiceUnavailableException],
    [false, BadGatewayException],
  ])('translates AI failures (retryable: %s)', async (retryable, expected) => {
    ai.embed.mockRejectedValue(new AiServiceError('motivo', retryable));
    const error = await service.ask('x', [document]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(expected);
    expect((error as Error).message).toBe('motivo');
  });

  it('summarizes the stored text', async () => {
    chunks.getText.mockResolvedValue('texto completo');
    ai.summarize.mockResolvedValue('resumen');
    await expect(service.summarize(document)).resolves.toBe('resumen');
    expect(ai.summarize).toHaveBeenCalledWith('Reglamento', 'texto completo');
  });

  it('does not summarize a document without text', async () => {
    chunks.getText.mockResolvedValue('');
    await expect(service.summarize(document)).rejects.toBeInstanceOf(ConflictException);
    expect(ai.summarize).not.toHaveBeenCalled();
  });
});
