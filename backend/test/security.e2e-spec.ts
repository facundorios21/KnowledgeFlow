import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as request from 'supertest';

import { createApp, login } from './app';
import { AiService } from '../src/ai/ai.service';
import { RateLimiterService } from '../src/rate-limit/rate-limiter.service';

type Method = 'get' | 'post' | 'patch' | 'delete';

const AI_ACTIONS: [Method, string][] = [
  ['post', 'chat'],
  ['post', 'documents/search'],
  ['post', 'documents/{id}/ask'],
  ['post', 'documents/{id}/summarize'],
];
const UPLOAD_ACTIONS: [Method, string][] = [
  ['post', 'documents'],
  ['post', 'documents/{id}/process'],
];
const NO_DOCUMENT = '65f123456789abcdef012345';

// Requires the services of docker-compose. Gemini is the only fake.
describe('Security (E2E)', () => {
  let app: INestApplication;
  let userToken: string;
  let adminToken: string;
  let foreignId: string; // of the administrator, so the user must not reach it
  let embed: jest.SpyInstance;

  const call = (method: Method, path: string, token: string) =>
    request(app.getHttpServer())[method](`/api/v1/${path}`).set('Authorization', `Bearer ${token}`);
  const waitUntilReady = async (id: string) => {
    for (let i = 0; i < 100; i++) {
      const { body } = await call('get', `documents/${id}`, adminToken).expect(200);
      if (body.status !== 'PROCESSING') {
        return body;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('The document was not processed in time');
  };

  beforeAll(async () => {
    app = await createApp();
    embed = jest.spyOn(app.get(AiService, { strict: false }), 'embed');
    embed.mockImplementation((texts: string[]) =>
      Promise.resolve({ model: 'gemini-embedding-2@768', embeddings: texts.map(() => [1, 0]) }),
    );
    [userToken, adminToken] = await Promise.all([login('USER'), login('ADMIN')]);
    const { body } = await call('post', 'documents', adminToken)
      .attach('file', Buffer.from('El sueldo del director es secreto.'), 'secreto.txt')
      .expect(201);
    foreignId = body.id;
    expect(await waitUntilReady(foreignId)).toMatchObject({ status: 'READY' });
  });

  afterAll(async () => {
    await call('delete', `documents/${foreignId}`, adminToken).expect(200);
    await app.close();
  });

  it('every route needs a session, except the health check', async () => {
    const { paths } = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    const routes = Object.entries(paths).flatMap(([path, methods]) =>
      Object.keys(methods).map((method) => [method as Method, path] as const),
    );
    expect(routes.length).toBeGreaterThan(20);

    const open: string[] = [];
    for (const [method, path] of routes) {
      const url = path.replace(/\{\w+\}/g, NO_DOCUMENT);
      const { status } = await request(app.getHttpServer())[method](url);
      if (status !== 401) {
        open.push(`${method} ${path}`);
      }
    }
    expect(open).toEqual(['get /health']);
  });

  describe('a document of somebody else', () => {
    it.each<[Method, string, object]>([
      ['get', '', {}],
      ['patch', '', { title: 'mío' }],
      ['delete', '', {}],
      ['post', '/process', {}],
      ['post', '/summarize', {}],
      ['post', '/ask', { question: '¿Cuánto gana?' }],
    ])('%s %s is refused', async (method, path, body) => {
      const response = await call(method, `documents/${foreignId}${path}`, userToken).send(body);
      expect(response.status).toBe(403);
      expect(JSON.stringify(response.body)).not.toContain('secreto');
    });

    it('cannot be used in the chat, with or without the agent', async () => {
      for (const mode of ['RAG', 'AGENT']) {
        const { status } = await call('post', 'chat', userToken).send({
          message: '¿Cuánto gana el director?',
          documentIds: [foreignId],
          mode,
        });
        expect(status).toBeGreaterThanOrEqual(400);
        expect(status).toBeLessThan(500);
      }
    });

    it('does not appear in the list nor in the search', async () => {
      const list = await call('get', 'documents?search=secreto', userToken).expect(200);
      expect(list.body.total).toBe(0);
      const found = await call('post', 'documents/search', userToken)
        .send({ query: 'sueldo del director' })
        .expect(200);
      expect(JSON.stringify(found.body)).not.toContain('sueldo');
    });

    it('is still there, unchanged', async () => {
      const { body } = await call('get', `documents/${foreignId}`, adminToken).expect(200);
      expect(body).toMatchObject({ title: 'secreto', status: 'READY' });
    });
  });

  it('counts every costly action, and blocks it over the limit', async () => {
    const hit = jest.spyOn(app.get(RateLimiterService, { strict: false }), 'hit');
    try {
      for (const [blocked, actions] of [
        ['ai', AI_ACTIONS],
        ['upload', UPLOAD_ACTIONS],
      ] as const) {
        hit.mockImplementation((_user, { name }) => Promise.resolve(name === blocked ? 30 : 0));
        for (const [method, path] of actions) {
          const response = await call(method, path.replace('{id}', NO_DOCUMENT), userToken);
          expect([path, response.status]).toEqual([path, 429]);
          expect(response.headers['retry-after']).toBe('30');
        }
        await call('get', 'documents', userToken).expect(200);
      }
    } finally {
      hit.mockRestore();
    }
  });

  it('stops reading a file over the limit', async () => {
    const huge = Buffer.alloc(16 * 1024 * 1024, 'a');
    const { body } = await call('post', 'documents', userToken)
      .attach('file', huge, 'enorme.txt')
      .expect(413);
    expect(body.message).toBe('File too large');
  });

  it.each([
    ['get', 'documents/no-es-un-id', 400],
    ['get', `documents/${NO_DOCUMENT}`, 404],
    ['get', 'documents?limit=1000', 400],
    ['get', 'documents?search[$ne]=x', 400],
  ] as const)('%s %s gives %i', async (method, path, status) => {
    const response = await call(method, path, userToken);
    expect(response.status).toBe(status);
  });

  it('does not reveal internal errors', async () => {
    embed.mockRejectedValueOnce(new Error('mongodb://user:pass@interno'));
    const { body } = await call('post', 'documents/search', adminToken)
      .send({ query: 'x' })
      .expect(500);
    expect(body.message).toBe('Internal server error');
    expect(JSON.stringify(body)).not.toContain('interno');
  });

  it('processes a document again', async () => {
    const { body } = await call('post', `documents/${foreignId}/process`, adminToken).expect(200);
    expect(body.status).toBe('PROCESSING');
    expect(await waitUntilReady(foreignId)).toMatchObject({ status: 'READY', chunkCount: 1 });
  });
});
