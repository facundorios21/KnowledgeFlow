import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AgentScope, AgentToolsService } from './agent-tools.service';
import { SourceRegistry } from './source-registry';
import { AiService } from '../ai/ai.service';
import { AgentStep, HistoryMessage } from '../ai/ai.types';
import { callAi } from '../ai/call-ai';
import { LibraryDocument, UserContext } from '../documents/documents.service';
import { RagAnswer } from '../documents/rag/rag.service';

const MAX_CALLS_PER_STEP = 5;

/**
 * The loop of the agent: ask the model, run the tools it chose, tell it the results, and
 * repeat until it answers. The model decides what to look for; this code decides what it can
 * reach and when it has to stop.
 */
@Injectable()
export class AgentService {
  private readonly maxSteps: number;

  constructor(
    configService: ConfigService,
    private readonly aiService: AiService,
    private readonly tools: AgentToolsService,
  ) {
    this.maxSteps = configService.getOrThrow<number>('agent.maxSteps');
  }

  async run(
    message: string,
    documents: LibraryDocument[],
    history: HistoryMessage[],
    user: UserContext,
  ): Promise<RagAnswer> {
    const scope: AgentScope = { user, documents, sources: new SourceRegistry() };
    const steps: AgentStep[] = [];

    for (;;) {
      const turn = await callAi(() =>
        this.aiService.agentStep({
          message,
          history,
          steps,
          sourceCount: scope.sources.count,
          // After the last allowed step the model can only answer with what it has
          mustAnswer: steps.length >= this.maxSteps,
        }),
      );
      if (turn.answer) {
        const { answered, answer, citations } = turn.answer;
        return { answered, answer, sources: scope.sources.cited(citations) };
      }

      const results = await Promise.all(
        turn.toolCalls.map(async (call, index) => ({
          id: call.id,
          name: call.name,
          response:
            index < MAX_CALLS_PER_STEP
              ? await this.tools.run(call, scope)
              : { error: `Only ${MAX_CALLS_PER_STEP} calls are allowed at the same time` },
        })),
      );
      steps.push({ modelParts: turn.modelParts, results });
    }
  }
}
