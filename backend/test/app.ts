import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AppModule } from '../src/app.module';

/** The application as main.ts configures it, without opening a port. */
export async function createApp(): Promise<INestApplication> {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = module.createNestApplication();
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'api/docs'] });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  await app.init();
  return app;
}

/** An access token of one of the example users of the realm. */
export async function login(role: 'USER' | 'ADMIN'): Promise<string> {
  const [username, password] =
    role === 'ADMIN' ? ['admin_user', 'Admin123!'] : ['standard_user', 'User123!'];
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
}
