import { ExecutionContext, HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';

import { RateLimit } from './rate-limit.decorator';
import { RateLimitGuard } from './rate-limit.guard';
import { Quota, RateLimiterService } from './rate-limiter.service';
import { CustomLoggerService } from '../common/logger/custom-logger.service';

class Routes {
  free() {}

  @RateLimit('ai')
  ask() {}

  @RateLimit('upload')
  upload() {}
}

describe('RateLimitGuard', () => {
  const setHeader = jest.fn();
  const hit = jest.fn<Promise<number>, [string, Quota]>();
  const rateLimit = { apiPerMinute: 300, aiPerMinute: 10, aiPerDay: 200, uploadsPerHour: 30 };
  const guard = new RateLimitGuard(
    new ConfigService({ rateLimit }),
    new Reflector(),
    { hit } as unknown as RateLimiterService,
    { warn: jest.fn() } as unknown as CustomLoggerService,
  );
  const enter = (route: keyof Routes, user: object | undefined = { id: 'user-1' }) =>
    guard.canActivate({
      getHandler: () => Routes.prototype[route],
      getClass: () => Routes,
      switchToHttp: () => ({
        getRequest: () => ({ user }),
        getResponse: () => ({ setHeader }),
      }),
    } as unknown as ExecutionContext);
  const quotas = () => hit.mock.calls.map(([, { limit }]) => limit);

  beforeEach(() => {
    jest.resetAllMocks();
    hit.mockResolvedValue(0);
  });

  it.each([
    ['free', [300]],
    ['ask', [300, 10, 200]],
    ['upload', [300, 30]],
  ] as const)('%s counts against its own quotas', async (route, expected) => {
    await expect(enter(route)).resolves.toBe(true);
    expect(quotas()).toEqual(expected);
    expect(hit.mock.calls[0][0]).toBe('user-1');
  });

  it('does not count public routes', async () => {
    await expect(guard.canActivate({
      switchToHttp: () => ({ getRequest: () => ({}) }),
    } as unknown as ExecutionContext)).resolves.toBe(true);
    expect(hit).not.toHaveBeenCalled();
  });

  it('answers 429 with the time to wait, without using up the daily quota', async () => {
    hit.mockResolvedValueOnce(0).mockResolvedValueOnce(42);
    const error = await enter('ask').catch((e: unknown) => e);
    expect((error as HttpException).getStatus()).toBe(429);
    expect((error as Error).message).toContain('42 seconds');
    expect(setHeader).toHaveBeenCalledWith('Retry-After', 42);
    expect(quotas()).toEqual([300, 10]);
  });

  it('without Redis, allows reading but not spending', async () => {
    hit.mockRejectedValue(new Error('caído'));
    await expect(enter('free')).resolves.toBe(true);
    await expect(enter('ask')).rejects.toMatchObject({ status: 503 });
  });
});
