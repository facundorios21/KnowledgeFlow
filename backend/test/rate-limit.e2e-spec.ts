import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';

import { CustomLoggerService } from '../src/common/logger/custom-logger.service';
import { RateLimiterService } from '../src/rate-limit/rate-limiter.service';

// Requires Redis
describe('RateLimiterService (E2E)', () => {
  const create = () =>
    new RateLimiterService(
      new ConfigService({
        redis: {
          host: process.env.REDIS_HOST ?? 'localhost',
          port: Number(process.env.REDIS_PORT ?? 6379),
        },
      }),
      new CustomLoggerService(),
    );
  let limiter: RateLimiterService;

  beforeAll(() => {
    limiter = create();
  });
  afterAll(() => limiter.onModuleDestroy());

  it('counts by user and quota, also between instances', async () => {
    // A day, so that the window does not change during the test
    const quota = { name: 'test', limit: 2, windowSeconds: 86400 };
    const user = randomUUID();
    const other = create();

    const waits = [
      await limiter.hit(user, quota),
      await other.hit(user, quota),
      await limiter.hit(user, quota),
    ];
    expect(waits.slice(0, 2)).toEqual([0, 0]);
    expect(waits[2]).toBeGreaterThan(0);
    expect(waits[2]).toBeLessThanOrEqual(86400);

    await expect(limiter.hit(randomUUID(), quota)).resolves.toBe(0);
    await expect(limiter.hit(user, { ...quota, name: 'test2' })).resolves.toBe(0);
    other.onModuleDestroy();
  });
});
