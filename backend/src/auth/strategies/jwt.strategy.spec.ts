import { createSign, generateKeyPairSync } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import configuration from '../../config/configuration';
import { JwtStrategy } from './jwt.strategy';

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

// Only the remote JWKS lookup is replaced: signature, issuer and audience are really verified.
jest.mock('jwks-rsa', () => ({
  passportJwtSecret:
    () => (_req: unknown, _token: string, done: (err: null, key: string) => void) =>
      done(null, publicKey),
}));

const ISSUER = 'http://localhost:8080/realms/KnowledgeFlow';

function signToken(claims: Record<string, unknown>): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const content = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
    sub: 'kc-1',
    iss: ISSUER,
    iat: now,
    exp: now + 60,
    ...claims,
  })}`;
  const signature = createSign('RSA-SHA256').update(content).sign(privateKey, 'base64url');
  return `${content}.${signature}`;
}

describe('JwtStrategy', () => {
  const usersService = {
    findOrCreateFromKeycloak: jest.fn().mockResolvedValue({
      _id: 'user-1',
      keycloakUserId: 'kc-1',
      email: 'user@knowledgeflow.local',
      name: 'User',
      role: 'USER',
    }),
  };

  beforeEach(() => usersService.findOrCreateFromKeycloak.mockClear());

  function authenticate(
    claims: Record<string, unknown>,
    config: Record<string, string> = {},
  ): Promise<{ user?: any; failure?: Error }> {
    const configService = {
      get: (key: string, fallback?: string) => config[key] ?? fallback,
    };
    const strategy: any = new JwtStrategy(
      configService as any,
      usersService as any,
      { error: jest.fn() } as any,
    );

    return new Promise((resolve, reject) => {
      strategy.success = (user: any) => resolve({ user });
      strategy.fail = (failure: Error) => resolve({ failure });
      strategy.error = reject;
      strategy.authenticate({
        headers: { authorization: `Bearer ${signToken(claims)}` },
      });
    });
  }

  it.each([
    ['a single audience', 'knowledgeflow-backend'],
    ['a list of audiences', ['account', 'knowledgeflow-backend']],
  ])('should accept a token with the expected audience in %s', async (_case, aud) => {
    const { user } = await authenticate({ aud });
    expect(user).toMatchObject({ id: 'user-1', keycloakUserId: 'kc-1' });
  });

  it.each([
    ['another audience', { aud: 'account' }],
    ['no audience', {}],
  ])('should reject a token with %s', async (_case, claims) => {
    const { failure } = await authenticate(claims);
    expect(failure?.message).toContain('jwt audience invalid');
    expect(usersService.findOrCreateFromKeycloak).not.toHaveBeenCalled();
  });

  it('should use the configured audience', async () => {
    const config = { 'keycloak.audience': 'custom-api' };
    expect((await authenticate({ aud: 'custom-api' }, config)).user).toBeDefined();
    expect(
      (await authenticate({ aud: 'knowledgeflow-backend' }, config)).failure?.message,
    ).toContain('jwt audience invalid');
  });

  it('should still reject a token from another issuer', async () => {
    const { failure } = await authenticate({
      aud: 'knowledgeflow-backend',
      iss: 'http://evil.example/realms/KnowledgeFlow',
    });
    expect(failure?.message).toContain('jwt issuer invalid');
  });
});

describe('Keycloak audience configuration', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.KEYCLOAK_AUDIENCE;
    delete process.env.KEYCLOAK_CLIENT_ID_BACKEND;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('should prefer KEYCLOAK_AUDIENCE and fall back to the backend client id', () => {
    process.env.KEYCLOAK_CLIENT_ID_BACKEND = 'other-backend';
    expect(configuration().keycloak.audience).toBe('other-backend');
    process.env.KEYCLOAK_AUDIENCE = 'custom-api';
    expect(configuration().keycloak.audience).toBe('custom-api');
  });

  it('should match the audience the repository realm adds to frontend access tokens', () => {
    const realm = JSON.parse(
      readFileSync(
        join(__dirname, '../../../../infrastructure/keycloak/knowledgeflow-realm.json'),
        'utf8',
      ),
    );
    const frontend = realm.clients.find(
      (client: any) => client.clientId === 'knowledgeflow-frontend',
    );
    const mapper = frontend.protocolMappers.find(
      (m: any) => m.protocolMapper === 'oidc-audience-mapper',
    );

    expect(mapper.config['access.token.claim']).toBe('true');
    expect(mapper.config['included.client.audience']).toBe(
      configuration().keycloak.audience,
    );
  });
});
