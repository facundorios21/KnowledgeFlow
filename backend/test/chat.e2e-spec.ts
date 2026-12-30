import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { AiService } from '../src/ai/ai.service';

// Requires the services of docker-compose. Gemini is the only fake.
describe('Chat Module (E2E)', () => {
  let app: INestApplication;
  let rewriteQuestion: jest.SpyInstance;
  let userToken: string;
  let adminToken: string;
  let documentId: string;
  let conversationId: string;

  const login = async (username: string, password: string): Promise<string> => {
    const response = await fetch(
      'http://localhost:8080/realms/KnowledgeFlow/protocol/openid-connect/token',
      {
        method: 'POST',
        body: new URLSearchParams({
          client_id: 'knowledgeflow-frontend',
          grant_type: 'password',
          username,
          password,
        }),
      },
    );
    return ((await response.json()) as { access_token: string }).access_token;
  };

  const call = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    token = userToken,
  ) =>
    request(app.getHttpServer())[method](`/api/v1/${path}`).set(
      'Authorization',
      `Bearer ${token}`,
    );

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();

    const ai = app.get(AiService, { strict: false });
    jest.spyOn(ai, 'embed').mockImplementation((texts) =>
      Promise.resolve({
        model: 'gemini-embedding-2@768',
        embeddings: texts.map((text) =>
          ['vacaciones', 'horario'].map((word) => (text.includes(word) ? 1 : 0.1)),
        ),
      }),
    );
    jest.spyOn(ai, 'answer').mockImplementation((_question, chunks) =>
      Promise.resolve({
        answered: true,
        answer: '14 días',
        citedChunkIds: [chunks[0].chunkId],
      }),
    );
    rewriteQuestion = jest
      .spyOn(ai, 'rewriteQuestion')
      .mockResolvedValue('¿Y el horario?');

    app.setGlobalPrefix('api/v1', { exclude: ['health', 'api/docs'] });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    [userToken, adminToken] = await Promise.all([
      login('standard_user', 'User123!'),
      login('admin_user', 'Admin123!'),
    ]);

    const upload = await call('post', 'documents')
      .attach('file', Buffer.from('Hay 14 días de vacaciones.'), 'reglamento.txt')
      .expect(201);
    documentId = upload.body.id;
    const deadline = Date.now() + 20000;
    let status = upload.body.status;
    while (status === 'PROCESSING' && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      status = (await call('get', `documents/${documentId}`)).body.status;
    }
    expect(status).toBe('READY');
  });

  afterAll(async () => {
    if (documentId) {
      await call('delete', `documents/${documentId}`);
    }
    await app.close();
  });

  it('creates a conversation about a document', async () => {
    const { body } = await call('post', 'chat')
      .send({ message: '¿Cuántos días de vacaciones hay?', documentIds: [documentId] })
      .expect(200);

    conversationId = body.conversation.id;
    expect(body.conversation.title).toBe('¿Cuántos días de vacaciones hay?');
    expect(body.conversation.documentIds).toEqual([documentId]);
    expect(body.answered).toBe(true);
    expect(body.assistantMessage.sources[0].documentId).toBe(documentId);
    expect(rewriteQuestion).not.toHaveBeenCalled();
  });

  it('continues it using the previous messages', async () => {
    await call('post', 'chat').send({ message: '¿Y el horario?', conversationId }).expect(200);

    expect(rewriteQuestion).toHaveBeenCalledWith('¿Y el horario?', [
      { role: 'user', content: '¿Cuántos días de vacaciones hay?' },
      { role: 'assistant', content: '14 días' },
    ]);
  });

  it('lets the agent use its tools, inside the documents of the conversation', async () => {
    const parts = [{ functionCall: { id: '1' }, thoughtSignature: 'firma' }];
    const step = jest
      .spyOn(app.get(AiService, { strict: false }), 'agentStep')
      .mockResolvedValueOnce({
        toolCalls: [
          { id: '1', name: 'list_documents', args: {} },
          { id: '2', name: 'get_document', args: { documentId } },
          { id: '3', name: 'get_document', args: { documentId: '65f123456789abcdef012345' } },
        ],
        modelParts: parts,
        answer: null,
      })
      .mockResolvedValueOnce({
        toolCalls: [],
        modelParts: [],
        answer: { answered: true, answer: 'Trata de vacaciones', citations: [2] },
      });
    const conversation = await call('post', 'chat')
      .send({ message: '¿De qué trata?', documentIds: [documentId], mode: 'AGENT' })
      .expect(200);

    const { steps, sourceCount } = step.mock.calls[1][0];
    expect(sourceCount).toBe(2);
    expect(steps[0].modelParts).toEqual(parts);
    expect(steps[0].results.map(({ response }) => response)).toMatchObject([
      { total: 1, documents: [{ source: 1, documentId }] },
      { source: 2, text: 'Hay 14 días de vacaciones.', complete: true },
      { error: 'That document does not exist' },
    ]);
    expect(conversation.body.assistantMessage).toMatchObject({
      content: 'Trata de vacaciones',
      sources: [{ documentId, chunkId: null, content: 'Hay 14 días de vacaciones.' }],
    });
    await call('delete', `conversations/${conversation.body.conversation.id}`).expect(204);
  });

  it('returns the history with its sources, in pages', async () => {
    const latest = await call('get', `conversations/${conversationId}/messages?limit=3`);
    expect(latest.body.hasMore).toBe(true);
    expect(latest.body.data.map((m: { role: string }) => m.role)).toEqual([
      'ASSISTANT',
      'USER',
      'ASSISTANT',
    ]);
    expect(latest.body.data[0].sources[0].content).toContain('vacaciones');

    const older = await call(
      'get',
      `conversations/${conversationId}/messages?before=${latest.body.data[0].id}`,
    );
    expect(older.body.hasMore).toBe(false);
    expect(older.body.data).toHaveLength(1);
    expect(older.body.data[0].content).toBe('¿Cuántos días de vacaciones hay?');
  });

  it('keeps conversations private, also from administrators', async () => {
    await call('get', `conversations/${conversationId}`, adminToken).expect(404);
    await call('get', `conversations/${conversationId}/messages`, adminToken).expect(404);
    await call('delete', `conversations/${conversationId}`, adminToken).expect(404);
    await call('post', 'chat', adminToken)
      .send({ message: 'Hola', conversationId })
      .expect(404);
  });

  it('rejects invalid requests', async () => {
    await request(app.getHttpServer()).post('/api/v1/chat').send({ message: 'x' }).expect(401);
    await call('post', 'chat').send({ message: '  ' }).expect(400);
    await call('get', 'conversations/no-es-un-id').expect(400);
    await call('post', 'chat')
      .send({ message: 'x', documentIds: ['65f123456789abcdef012345'] })
      .expect(404);
  });

  it('lists, renames and deletes the conversation', async () => {
    const renamed = await call('patch', `conversations/${conversationId}`)
      .send({ title: 'Vacaciones' })
      .expect(200);
    expect(renamed.body.title).toBe('Vacaciones');

    const list = await call('get', 'conversations').expect(200);
    expect(list.body.data[0]).toMatchObject({ id: conversationId, title: 'Vacaciones' });

    await call('delete', `conversations/${conversationId}`).expect(204);
    await call('get', `conversations/${conversationId}/messages`).expect(404);
  });
});
