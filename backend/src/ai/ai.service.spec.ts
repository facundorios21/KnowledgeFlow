import { createServer, IncomingMessage, Server, ServerResponse } from 'http';
import { AddressInfo } from 'net';
import { ConfigService } from '@nestjs/config';

import { AiService } from './ai.service';
import { AiServiceError } from './ai-service.error';
import { CustomLoggerService } from '../common/logger/custom-logger.service';
import { MetricsService } from '../metrics/metrics.service';

/** Uses a real HTTP server, so the multipart body and the headers are the actual ones. */
describe('AiService', () => {
  const secret = 'internal-secret-for-tests';
  const input = {
    documentId: 'doc-1',
    fileName: 'señal.txt',
    mimeType: 'text/plain',
    content: Buffer.from('Hola'),
  };
  const processed = {
    documentId: 'doc-1',
    textLength: 4,
    pageCount: null,
    embeddingModel: 'model@2',
    chunks: [
      { chunkIndex: 0, content: 'Hola', charStart: 0, charEnd: 4, pageNumber: null },
    ],
  };

  let server: Server;
  let handler: (req: IncomingMessage, body: string, res: ServerResponse) => void;

  const logger = {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  } as unknown as CustomLoggerService;

  const metrics = { record: jest.fn() };

  const createService = (timeoutMs = 2000): AiService => {
    const { port } = server.address() as AddressInfo;
    const aiService = {
      url: `http://127.0.0.1:${port}/`,
      internalSecret: secret,
      timeoutMs,
    };
    return new AiService(
      new ConfigService({ aiService }),
      logger,
      metrics as unknown as MetricsService,
    );
  };

  const respond = (status: number, body: unknown) => {
    handler = (_req, _body, res) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };
  };

  const failure = async (service = createService()): Promise<AiServiceError> => {
    const error = await service.processDocument(input).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiServiceError);
    return error as AiServiceError;
  };

  beforeEach(async () => {
    server = createServer((req, res) => {
      const parts: Buffer[] = [];
      req.on('data', (part: Buffer) => parts.push(part));
      req.on('end', () => handler(req, Buffer.concat(parts).toString(), res));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  it('records what each call took and consumed, also when it fails', async () => {
    handler = (_req, _body, res) => {
      res.writeHead(502, { 'X-Gemini-Input-Tokens': '120', 'X-Gemini-Output-Tokens': '30' });
      res.end('{}');
    };
    await failure();
    expect(metrics.record).toHaveBeenLastCalledWith('ai/documents/process', {
      durationMs: expect.any(Number),
      failed: true,
      inputTokens: 120,
      outputTokens: 30,
    });
    respond(200, { summary: 'Corto' });
    await createService().summarize('a', 'b');
    expect(metrics.record).toHaveBeenLastCalledWith(
      'ai/summarize',
      expect.objectContaining({ failed: false, inputTokens: 0 }),
    );
  });

  it('sends the file with the internal key and returns the result', async () => {
    let request: { url?: string; key?: string | string[]; body: string } | undefined;
    handler = (req, body, res) => {
      request = { url: req.url, key: req.headers['x-internal-service-key'], body };
      res.end(JSON.stringify(processed));
    };

    await expect(createService().processDocument(input)).resolves.toEqual(processed);

    expect(request?.url).toBe('/documents/process');
    expect(request?.key).toBe(secret);
    expect(request?.body).toMatch(/name="documentId"\r\n\r\ndoc-1/);
    expect(request?.body).toMatch(/name="mimeType"\r\n\r\ntext\/plain/);
    expect(request?.body).toMatch(/name="file"; filename="señal.txt"[^]*\r\n\r\nHola/);
  });

  it.each([413, 415, 422])('treats %i as permanent and keeps its reason', async (status) => {
    respond(status, { code: 'X', message: 'The PDF is password-protected' });
    const error = await failure();
    expect(error.retryable).toBe(false);
    expect(error.message).toBe('The PDF is password-protected');
  });

  it.each([408, 429, 500, 503])('treats %i as temporary', async (status) => {
    respond(status, 'not json');
    const error = await failure();
    expect(error.retryable).toBe(true);
    expect(error.message).toContain(String(status));
  });

  it('does not retry when the internal key is rejected', async () => {
    respond(401, { code: 'UNAUTHORIZED', message: 'x' });
    expect((await failure()).retryable).toBe(false);
    expect(logger.error).toHaveBeenCalled();
  });

  it.each([
    ['is not JSON', 'oops'],
    ['has no chunks', { ...processed, chunks: [] }],
    ['belongs to another document', { ...processed, documentId: 'doc-2' }],
  ])('rejects a response that %s', async (_, body) => {
    respond(200, body);
    expect((await failure()).message).toBe('AI service returned an invalid response');
  });

  it('does not retry when Gemini is not configured', async () => {
    respond(501, { code: 'AI_NOT_CONFIGURED', message: 'GEMINI_API_KEY is missing' });
    expect(await failure()).toMatchObject({
      retryable: false,
      message: 'GEMINI_API_KEY is missing',
    });
  });

  it('sends JSON to the AI endpoints and returns their results', async () => {
    const requests: unknown[] = [];
    const results: Record<string, unknown> = {
      '/embeddings': { model: 'm', embeddings: [[0.1, 1]] },
      '/chat': { answered: true, answer: 'Sí', citedChunkIds: ['c1'] },
      '/rewrite-question': { question: '¿Clara?' },
      '/summarize': { summary: 'Resumen' },
    };
    handler = (req, body, res) => {
      requests.push([req.url, req.headers['content-type'], JSON.parse(body)]);
      res.end(JSON.stringify(results[req.url ?? '']));
    };
    const service = createService();
    const chunks = [{ chunkId: 'c1', documentTitle: 'T', content: 'x' }];

    await expect(service.embed(['hola'], 'query')).resolves.toEqual(results['/embeddings']);
    await expect(service.answer('¿?', chunks)).resolves.toEqual(results['/chat']);
    const history = [{ role: 'user' as const, content: 'hola' }];
    await expect(service.rewriteQuestion('¿?', history)).resolves.toBe('¿Clara?');
    await expect(service.summarize('T', 'texto')).resolves.toBe('Resumen');
    expect(requests).toEqual([
      ['/embeddings', 'application/json', { texts: ['hola'], kind: 'query' }],
      ['/chat', 'application/json', { question: '¿?', chunks }],
      ['/rewrite-question', 'application/json', { question: '¿?', history }],
      ['/summarize', 'application/json', { title: 'T', text: 'texto' }],
    ]);
  });

  it.each([
    ['neither tools nor an answer', { toolCalls: [], modelParts: [], answer: null }],
    ['a call without id', { toolCalls: [{ name: 'x', args: {} }], modelParts: [], answer: null }],
  ])('rejects an agent turn with %s', async (_, body) => {
    respond(200, body);
    const input = { message: 'x', history: [], steps: [], sourceCount: 0, mustAnswer: false };
    await expect(createService().agentStep(input)).rejects.toThrow(
      'AI service returned an invalid response',
    );
  });

  it.each([
    ['fewer vectors than texts', { model: 'm', embeddings: [] }],
    ['an empty vector', { model: 'm', embeddings: [[]] }],
    ['something that is not a number', { model: 'm', embeddings: [[null]] }],
    ['no model', { embeddings: [[1]] }],
  ])('rejects embeddings with %s', async (_, body) => {
    respond(200, body);
    await expect(createService().embed(['hola'], 'document')).rejects.toThrow(
      'AI service returned an invalid response',
    );
  });

  it('reports a timeout as temporary', async () => {
    handler = () => undefined; // never answers
    const error = await failure(createService(50));
    expect(error).toMatchObject({ retryable: true, message: 'AI service timed out' });
  });

  it('reports an unreachable service without exposing its address', async () => {
    const service = createService();
    await new Promise((resolve) => server.close(resolve));
    const error = await failure(service);
    expect(error).toMatchObject({ retryable: true, message: 'AI service is unavailable' });
    server.listen(0); // afterEach closes it
  });
});
