import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

import { CustomLoggerService } from '../common/logger/custom-logger.service';

export interface Quota {
  name: string;
  limit: number;
  windowSeconds: number;
}

/**
 * Counts in Redis, so the quotas survive a restart and are shared by every instance. Each
 * window has its own key, which expires by itself.
 */
@Injectable()
export class RateLimiterService implements OnModuleDestroy {
  private readonly redis: Redis;

  constructor(configService: ConfigService, logger: CustomLoggerService) {
    this.redis = new Redis({
      host: configService.getOrThrow<string>('redis.host'),
      port: configService.getOrThrow<number>('redis.port'),
      // A request must not wait for Redis to come back
      maxRetriesPerRequest: 1,
      commandTimeout: 2000,
    });
    this.redis.on('error', (error: Error) =>
      logger.warn(`Redis is not available: ${error.message}`, 'RateLimiter'),
    );
  }

  /** Seconds to wait if the user went over the quota, or 0 if the request can go on. */
  async hit(userId: string, { name, limit, windowSeconds }: Quota): Promise<number> {
    const now = Math.floor(Date.now() / 1000);
    const window = Math.floor(now / windowSeconds);
    const key = `rate-limit:${name}:${windowSeconds}:${userId}:${window}`;
    const results = await this.redis.multi().incr(key).expire(key, windowSeconds).exec();
    const [error, count] = results?.[0] ?? [new Error('Redis did not answer'), 0];
    if (error) {
      throw error;
    }
    return Number(count) > limit ? (window + 1) * windowSeconds - now : 0;
  }

  onModuleDestroy(): void {
    this.redis.disconnect();
  }
}
