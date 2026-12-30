import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AddressInfo } from 'net';
import { io, Socket } from 'socket.io-client';
import * as request from 'supertest';

import { AiService } from '../src/ai/ai.service';
import { AppModule } from '../src/app.module';
import { OperationSummary } from '../src/metrics/metrics.service';

// Requires the services of docker-compose. Gemini is the only fake.
describe('Admin and realtime (E2E)', () => {
  let app: INestApplication;
  let url: string;
  let userToken: string;
  let adminToken: string;
  const sockets: Socket[] = [];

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

  const connect = (auth: object): Socket => {
    const socket = io(url, { transports: ['websocket'], auth, forceNew: true });
    sockets.push(socket);
    return socket;
  };
  const next = <T>(socket: Socket, event: string) =>
    new Promise<T>((resolve) => socket.once(event, resolve));
  const get = (path: string, token: string) =>
    request(app.getHttpServer())
      .get(`/api/v1/${path}`)
      .set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    jest.spyOn(app.get(AiService, { strict: false }), 'embed').mockImplementation((texts) =>
      Promise.resolve({ model: 'gemini-embedding-2@768', embeddings: texts.map(() => [1, 0]) }),
    );
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.listen(0);
    url = `http://localhost:${(app.getHttpServer().address() as AddressInfo).port}`;
    [userToken, adminToken] = await Promise.all([
      login('standard_user', 'User123!'),
      login('admin_user', 'Admin123!'),
    ]);
  });

  afterAll(async () => {
    sockets.forEach((socket) => socket.disconnect());
    await app.close();
  });

  it.each([{}, { token: 'falso' }, { token: { $ne: null } }])(
    'closes a connection with %j',
    async (auth) => {
      const socket = connect(auth);
      const ready = jest.fn();
      socket.on('ready', ready);
      await expect(next(socket, 'disconnect')).resolves.toBe('io server disconnect');
      expect(ready).not.toHaveBeenCalled();
    },
  );

  it('tells the owner and the administrators, and counts the document', async () => {
    const user = connect({ token: userToken });
    const admin = connect({ token: adminToken });
    await Promise.all([next(user, 'ready'), next(admin, 'ready')]);
    const before = await get('documents/stats', userToken).expect(200);

    const notices = Promise.all([next(user, 'document'), next(admin, 'document')]);
    const { body } = await request(app.getHttpServer())
      .post('/api/v1/documents')
      .set('Authorization', `Bearer ${userToken}`)
      .attach('file', Buffer.from('Hay 14 días de vacaciones.'), 'Política.txt')
      .expect(201);
    expect(body).toMatchObject({ title: 'Política', fileName: 'Política.txt' });
    const notice = { documentId: body.id, status: 'READY' };
    await expect(notices).resolves.toEqual([notice, notice]);

    const after = await get('documents/stats', userToken).expect(200);
    expect(after.body).toEqual({
      ...before.body,
      total: before.body.total + 1,
      ready: before.body.ready + 1,
    });

    // The same document, as the administrator sees it
    const users = await get('admin/users?limit=100', adminToken).expect(200);
    const owner = users.body.data.find((entry: { id: string }) => entry.id === body.ownerId);
    expect(owner).toMatchObject({ role: 'USER', documents: after.body.total });
    const documents = await get(`admin/documents?ownerId=${body.ownerId}`, adminToken).expect(200);
    expect(documents.body.data[0]).toMatchObject({ id: body.id, ownerName: owner.name });
    const activity = await get('admin/activity', adminToken).expect(200);
    const operation = (name: string) =>
      (activity.body as OperationSummary[]).find((entry) => entry.name === name);
    expect(operation('document')?.count).toBeGreaterThan(0);
    expect(operation('document')?.chunks).toBeGreaterThan(0);
    expect(operation('ai/documents/process')?.averageMs).toBeGreaterThan(0);
    expect(operation('http')?.count).toBeGreaterThan(0);

    const metrics = await get('admin/metrics', adminToken).expect(200);
    expect(metrics.body.documents.total).toBeGreaterThan(0);
    expect(metrics.body.storedBytes).toBeGreaterThanOrEqual(body.size);

    await request(app.getHttpServer())
      .delete(`/api/v1/documents/${body.id}`)
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);
  });

  it('does not tell other users', async () => {
    const user = connect({ token: userToken });
    await next(user, 'ready');
    const heard = jest.fn();
    user.on('document', heard);
    const { body } = await request(app.getHttpServer())
      .post('/api/v1/documents')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', Buffer.from('Solo del administrador.'), 'ajeno.txt')
      .expect(201);
    const admin = connect({ token: adminToken });
    await next(admin, 'ready');
    let status = 'PROCESSING';
    for (let i = 0; i < 50 && status === 'PROCESSING'; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      status = (await get(`documents/${body.id}`, adminToken)).body.status;
    }
    expect(status).toBe('READY');
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(heard).not.toHaveBeenCalled();
    await request(app.getHttpServer())
      .delete(`/api/v1/documents/${body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });

  it.each(['metrics', 'activity', 'users', 'documents'])('admin/%s is only for administrators', (path) =>
    get(`admin/${path}`, userToken).expect(403),
  );

  it('rejects an owner that is not an id', () =>
    get('admin/documents?ownerId[$ne]=x', adminToken).expect(400));
});
