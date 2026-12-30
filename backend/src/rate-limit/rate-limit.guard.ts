import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Request, Response } from 'express';

import { CostlyAction, RATE_LIMIT_KEY } from './rate-limit.decorator';
import { Quota, RateLimiterService } from './rate-limiter.service';
import { CustomLoggerService } from '../common/logger/custom-logger.service';

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Global, after the authentication: the quotas belong to a user, not to an address. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly general: Quota;
  private readonly costly: Record<CostlyAction, Quota[]>;

  constructor(
    configService: ConfigService,
    private readonly reflector: Reflector,
    private readonly rateLimiter: RateLimiterService,
    private readonly logger: CustomLoggerService,
  ) {
    const limit = (name: string) => configService.getOrThrow<number>(`rateLimit.${name}`);
    this.general = { name: 'api', limit: limit('apiPerMinute'), windowSeconds: MINUTE };
    this.costly = {
      ai: [
        { name: 'ai', limit: limit('aiPerMinute'), windowSeconds: MINUTE },
        { name: 'ai', limit: limit('aiPerDay'), windowSeconds: DAY },
      ],
      upload: [{ name: 'upload', limit: limit('uploadsPerHour'), windowSeconds: HOUR }],
    };
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const user = http.getRequest<Request & { user?: { id: string } }>().user;
    if (!user) {
      return true; // public route
    }
    const action = this.reflector.getAllAndOverride<CostlyAction | undefined>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );

    // In order: a request rejected by one quota does not use up the following ones
    for (const quota of [this.general, ...(action ? this.costly[action] : [])]) {
      const wait = await this.hit(user.id, quota);
      if (wait > 0) {
        http.getResponse<Response>().setHeader('Retry-After', wait);
        throw new HttpException(
          `Rate limit reached. Try again in ${wait} seconds`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    return true;
  }

  private async hit(userId: string, quota: Quota): Promise<number> {
    try {
      return await this.rateLimiter.hit(userId, quota);
    } catch (error) {
      this.logger.warn(`Could not count: ${(error as Error).message}`, 'RateLimitGuard');
      if (quota === this.general) {
        return 0; // reading is cheap: keep the application working
      }
      // Without counting, the cost would have no limit
      throw new ServiceUnavailableException('The service is unavailable');
    }
  }
}
