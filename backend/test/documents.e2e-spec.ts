import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { DocumentChunkEntity } from '../src/documents/schemas/document-chunk.schema';
import { AiService } from '../src/ai/ai.service';

describe('Documents Module (E2E)', () => {
  let app: INestApplication;
  let userToken: string;
  let createdDocId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    // Gemini is the only fake: these tests must be free, repeatable and work without a key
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
    jest.spyOn(ai, 'summarize').mockResolvedValue('Resumen de prueba');

    app.setGlobalPrefix('api/v1', {
      exclude: ['health', 'api/docs'],
    });

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();

    // Acquire standard user access token from Keycloak
    const tokenUrl = 'http://localhost:8080/realms/KnowledgeFlow/protocol/openid-connect/token';
    const body = new URLSearchParams({
      client_id: 'knowledgeflow-frontend',
      grant_type: 'password',
      username: 'standard_user',
      password: 'User123!',
    });

    const res = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    const data = (await res.json()) as { access_token: string };
    userToken = data.access_token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /api/v1/documents should reject unauthenticated requests with 401', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/documents')
      .expect(401);
  });

  it('POST /api/v1/documents should upload a valid PDF and return 201 with PROCESSING status', async () => {
    const validPdfBuffer = Buffer.from('%PDF-1.4 sample testing content for KnowledgeFlow');

    const response = await request(app.getHttpServer())
      .post('/api/v1/documents')
      .set('Authorization', `Bearer ${userToken}`)
      .attach('file', validPdfBuffer, 'politicas_seguridad.pdf')
      .field('title', 'Manual de Políticas')
      .field('description', 'Documento de prueba inicial')
      .field('tags', 'seguridad,normativa')
      .expect(201);

    expect(response.body).toHaveProperty('id');
    expect(response.body.title).toBe('Manual de Políticas');
    expect(response.body.status).toBe('PROCESSING');
    expect(response.body.mimeType).toBe('application/pdf');
    expect(response.body.tags).toContain('seguridad');
    expect(response.body.tags).toContain('normativa');

    createdDocId = response.body.id;
  });

  it('GET /api/v1/documents/:id should retrieve the uploaded document', async () => {
    const response = await request(app.getHttpServer())
      .get(`/api/v1/documents/${createdDocId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);

    expect(response.body.id).toBe(createdDocId);
    expect(response.body.title).toBe('Manual de Políticas');
  });

  it('PATCH /api/v1/documents/:id should update document metadata', async () => {
    const response = await request(app.getHttpServer())
      .patch(`/api/v1/documents/${createdDocId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        title: 'Manual de Políticas de Ciberseguridad v2',
        tags: ['seguridad', 'actualizado'],
      })
      .expect(200);

    expect(response.body.title).toBe('Manual de Políticas de Ciberseguridad v2');
    expect(response.body.tags).toContain('actualizado');
  });

  it('GET /api/v1/documents should return paginated list including the created document', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/documents?page=1&limit=10')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);

    expect(response.body).toHaveProperty('data');
    expect(response.body).toHaveProperty('total');
    expect(response.body.total).toBeGreaterThanOrEqual(1);
    const found = response.body.data.some((d: { id: string }) => d.id === createdDocId);
    expect(found).toBe(true);
  });

  it('POST /api/v1/documents should reject files with invalid magic bytes (400)', async () => {
    const fakePdfBuffer = Buffer.from([0x4d, 0x5a, 0x90, 0x00]); // MZ executable signature

    await request(app.getHttpServer())
      .post('/api/v1/documents')
      .set('Authorization', `Bearer ${userToken}`)
      .attach('file', fakePdfBuffer, 'fake.pdf')
      .expect(400);
  });

  // Requires ai-service running with the same INTERNAL_SERVICE_SECRET
  describe('Text extraction', () => {
    const uploadAndWait = async (content: Buffer, fileName: string) => {
      const upload = await request(app.getHttpServer())
        .post('/api/v1/documents')
        .set('Authorization', `Bearer ${userToken}`)
        .attach('file', content, fileName)
        .expect(201);

      const deadline = Date.now() + 20000;
      let body = upload.body;
      while (body.status === 'PROCESSING' && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 200));
        const response = await request(app.getHttpServer())
          .get(`/api/v1/documents/${upload.body.id}`)
          .set('Authorization', `Bearer ${userToken}`)
          .expect(200);
        body = response.body;
      }
      return body;
    };

    const storedChunks = (documentId: string) =>
      app
        .get<Model<DocumentChunkEntity>>(getModelToken(DocumentChunkEntity.name))
        .find({ documentId })
        .sort({ chunkIndex: 1 })
        .exec();

    const remove = (documentId: string) =>
      request(app.getHttpServer())
        .delete(`/api/v1/documents/${documentId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

    it('should extract and store the text, and delete it with the document', async () => {
      const text = 'Artículo 1. El año de vigencia comienza en marzo. '.repeat(40);
      const doc = await uploadAndWait(Buffer.from(text), 'reglamento.txt');

      expect(doc.status).toBe('READY');
      expect(doc.textLength).toBe(text.trim().length);

      const chunks = await storedChunks(doc.id);
      expect(chunks.length).toBeGreaterThan(1);
      expect(chunks).toHaveLength(doc.chunkCount);
      expect(chunks[0].content).toContain('El año de vigencia');

      await remove(doc.id);
      expect(await storedChunks(doc.id)).toHaveLength(0);
    });

    it('should answer, search and summarize using the stored chunks', async () => {
      const text = `El horario es de 9 a 18. ${'Relleno. '.repeat(80)}Hay 14 días de vacaciones.`;
      const doc = await uploadAndWait(Buffer.from(text), 'reglamento.txt');
      const post = (path: string, body: object) =>
        request(app.getHttpServer())
          .post(`/api/v1/documents/${path}`)
          .set('Authorization', `Bearer ${userToken}`)
          .send(body);

      const answer = await post(`${doc.id}/ask`, { question: '¿vacaciones?' }).expect(200);
      expect(answer.body.answer).toBe('14 días');
      expect(answer.body.sources[0].documentId).toBe(doc.id);
      expect(answer.body.sources[0].content).toContain('vacaciones');

      const found = await post('search', { query: 'horario', limit: 1 }).expect(200);
      expect(found.body).toHaveLength(1);
      expect(found.body[0].content).toContain('horario');

      const summary = await post(`${doc.id}/summarize`, {}).expect(200);
      expect(summary.body.summary).toBe('Resumen de prueba');

      await post(`${doc.id}/ask`, { question: '  ' }).expect(400);
      await remove(doc.id);
    });

    it('should mark a corrupt PDF as FAILED with the reason', async () => {
      const doc = await uploadAndWait(Buffer.from('%PDF-1.4 broken'), 'roto.pdf');

      expect(doc.status).toBe('FAILED');
      expect(doc.processingError).toContain('corrupt');
      await remove(doc.id);
    });
  });

  it('DELETE /api/v1/documents/:id should delete document and physical storage', async () => {
    await request(app.getHttpServer())
      .delete(`/api/v1/documents/${createdDocId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);

    // Verify it is now 404
    await request(app.getHttpServer())
      .get(`/api/v1/documents/${createdDocId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .expect(404);
  });
});
