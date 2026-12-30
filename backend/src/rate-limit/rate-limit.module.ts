import { Module } from '@nestjs/common';

import { RateLimiterService } from './rate-limiter.service';
import { CustomLoggerService } from '../common/logger/custom-logger.service';

@Module({
  providers: [RateLimiterService, CustomLoggerService],
  exports: [RateLimiterService],
})
export class RateLimitModule {}
