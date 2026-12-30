import { Module } from '@nestjs/common';

import { AgentService } from './agent.service';
import { AgentToolsService } from './agent-tools.service';
import { AiModule } from '../ai/ai.module';
import { CustomLoggerService } from '../common/logger/custom-logger.service';
import { DocumentChunksModule } from '../documents/chunks/document-chunks.module';
import { DocumentsModule } from '../documents/documents.module';

@Module({
  imports: [AiModule, DocumentsModule, DocumentChunksModule],
  providers: [AgentService, AgentToolsService, CustomLoggerService],
  exports: [AgentService],
})
export class AgentModule {}
