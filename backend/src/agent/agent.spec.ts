import { BadGatewayException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AgentService } from './agent.service';
import { AgentScope, AgentToolsService } from './agent-tools.service';
import { SourceRegistry } from './source-registry';
import { AiService } from '../ai/ai.service';
import { AiServiceError } from '../ai/ai-service.error';
import { CustomLoggerService } from '../common/logger/custom-logger.service';
import { DocumentChunksService } from '../documents/chunks/document-chunks.service';
import { DocumentsService } from '../documents/documents.service';
import { RagService } from '../documents/rag/rag.service';

const user = { id: 'user-1', role: 'USER' };
const document = (id: string, tags: string[], day: string) => ({
  id,
  title: `Título ${id}`,
  description: '',
  tags,
  createdAt: new Date(`${day}T12:00:00Z`),
});
const documents = [
  document('viejo', ['seguridad'], '2025-03-01'),
  document('nuevo', ['seguridad'], '2026-05-01'),
  document('otro', ['rrhh'], '2026-06-01'),
];

describe('AgentToolsService', () => {
  const documentsService = { summarize: jest.fn() };
  const chunks = { getText: jest.fn() };
  const rag = { search: jest.fn() };
  const tools = new AgentToolsService(
    documentsService as unknown as DocumentsService,
    chunks as unknown as DocumentChunksService,
    rag as unknown as RagService,
    { log: jest.fn(), warn: jest.fn() } as unknown as CustomLoggerService,
  );
  let scope: AgentScope;
  const run = (name: string, args: Record<string, unknown>) =>
    tools.run({ id: '1', name, args }, scope);

  beforeEach(() => {
    jest.resetAllMocks();
    scope = { user, documents, sources: new SourceRegistry() };
  });

  it('searches only in the documents that match the filters', async () => {
    const fragment = { chunkId: 'c1', documentId: 'nuevo', documentTitle: 'T', content: 'x' };
    rag.search.mockResolvedValue([fragment]);
    const args = { query: 'claves', tag: 'Seguridad', uploadedAfter: '2026-01-01' };

    const expected = {
      fragments: [{ source: 1, documentId: 'nuevo', title: 'T', content: 'x' }],
    };
    await expect(run('search_documents', args)).resolves.toEqual(expected);
    expect(rag.search).toHaveBeenCalledWith('claves', [documents[1]], 5);
    // The same fragment keeps its number
    await expect(run('search_documents', args)).resolves.toEqual(expected);
    expect(scope.sources.cited([1])).toEqual([fragment]);
  });

  it('lists the newest documents first, including both days of a range', async () => {
    const range = { uploadedAfter: '2025-03-01', uploadedBefore: '2026-05-01' };
    await expect(run('list_documents', { ...range, limit: 1 })).resolves.toMatchObject({
      total: 2,
      documents: [{ source: 1, documentId: 'nuevo', uploaded: '2026-05-01' }],
    });
  });

  it('reads a long document only in part, and says so', async () => {
    chunks.getText.mockResolvedValue('a'.repeat(9000));
    await expect(run('get_document', { documentId: 'otro' })).resolves.toMatchObject({
      source: 1,
      text: `${'a'.repeat(8000)}…`,
      complete: false,
    });
    expect(scope.sources.cited([1])[0].content).toHaveLength(301);
  });

  it.each([
    ['get_document', { documentId: 'ajeno' }, 'That document does not exist'],
    ['summarize_document', { documentId: 'ajeno' }, 'That document does not exist'],
    ['get_document', { documentId: { $ne: null } }, '"documentId" must be a string'],
    ['search_documents', { query: 'x', limit: 999 }, 'less than or equal to 10'],
    ['list_documents', { uploadedAfter: 'ayer' }, 'YYYY-MM-DD'],
    ['list_documents', { ownerId: 'x' }, '"ownerId" is not allowed'],
    ['delete_document', { documentId: 'otro' }, 'That tool does not exist'],
  ])('%s refuses %j without touching the data', async (name, args, reason) => {
    const result = (await run(name, args)) as { error: string };
    expect(result.error).toContain(reason);
    expect(chunks.getText).not.toHaveBeenCalled();
    expect(documentsService.summarize).not.toHaveBeenCalled();
    expect(rag.search).not.toHaveBeenCalled();
    expect(scope.sources.count).toBe(0);
  });

  it('tells the model what failed, but stops if Gemini is down', async () => {
    documentsService.summarize.mockRejectedValueOnce(new BadGatewayException('muy largo'));
    const args = { documentId: 'otro' };
    await expect(run('summarize_document', args)).resolves.toEqual({ error: 'muy largo' });

    documentsService.summarize.mockRejectedValueOnce(new ServiceUnavailableException());
    await expect(run('summarize_document', args)).rejects.toThrow(ServiceUnavailableException);
  });
});

describe('AgentService', () => {
  const ai = { agentStep: jest.fn() };
  const tools = { run: jest.fn() };
  const service = new AgentService(
    new ConfigService({ agent: { maxSteps: 2 } }),
    ai as unknown as AiService,
    tools as unknown as AgentToolsService,
  );
  const calls = (count: number) => ({
    toolCalls: Array.from({ length: count }, (_, i) => ({
      id: `${i}`,
      name: 'list_documents',
      args: {},
    })),
    modelParts: [{ firma: 'x' }],
    answer: null,
  });
  const answer = {
    toolCalls: [],
    modelParts: [],
    answer: { answered: true, answer: 'Listo', citations: [1, 9] },
  };

  beforeEach(() => {
    jest.resetAllMocks();
    tools.run.mockImplementation((_call: unknown, { sources }: AgentScope) => {
      sources.add('a', { documentId: 'otro' } as never);
      return Promise.resolve({ ok: true });
    });
  });

  it('gives the results back until the model answers, with real sources only', async () => {
    ai.agentStep.mockResolvedValueOnce(calls(1)).mockResolvedValueOnce(answer);
    const result = await service.run('Resumí', documents, [], user);

    expect(result).toEqual({
      answered: true,
      answer: 'Listo',
      sources: [{ documentId: 'otro' }],
    });
    expect(ai.agentStep).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sourceCount: 1,
        steps: [
          {
            modelParts: [{ firma: 'x' }],
            results: [{ id: '0', name: 'list_documents', response: { ok: true } }],
          },
        ],
      }),
    );
  });

  it('makes the model answer after the last step', async () => {
    const seen: boolean[] = [];
    ai.agentStep.mockImplementation(({ mustAnswer }: { mustAnswer: boolean }) => {
      seen.push(mustAnswer);
      return Promise.resolve(mustAnswer ? answer : calls(1));
    });
    await service.run('x', documents, [], user);
    expect(seen).toEqual([false, false, true]);
  });

  it('limits the calls of one step, but responds to all of them', async () => {
    ai.agentStep.mockResolvedValueOnce(calls(7)).mockResolvedValueOnce(answer);
    await service.run('x', documents, [], user);
    expect(tools.run).toHaveBeenCalledTimes(5);
    const [[{ steps }]] = ai.agentStep.mock.calls.slice(-1) as [
      [{ steps: { results: unknown[] }[] }],
    ];
    expect(steps[0].results).toHaveLength(7);
  });

  it('reports that Gemini is down', async () => {
    ai.agentStep.mockRejectedValue(new AiServiceError('caído', true));
    await expect(service.run('x', documents, [], user)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
