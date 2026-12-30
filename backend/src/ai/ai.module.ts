import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AiService } from './ai.service';
import { CustomLoggerService } from '../common/logger/custom-logger.service';

@Module({
  imports: [ConfigModule],
  providers: [AiService, CustomLoggerService],
  exports: [AiService],
})
export class AiModule {}
