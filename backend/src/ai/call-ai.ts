import { BadGatewayException, ServiceUnavailableException } from '@nestjs/common';

import { AiServiceError } from './ai-service.error';

/** Runs a call to ai-service and translates its failure to an HTTP error for the user. */
export async function callAi<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof AiServiceError) {
      throw error.retryable
        ? new ServiceUnavailableException(error.message, { cause: error })
        : new BadGatewayException(error.message, { cause: error });
    }
    throw error;
  }
}
