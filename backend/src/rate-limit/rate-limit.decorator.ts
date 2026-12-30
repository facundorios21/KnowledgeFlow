import { SetMetadata } from '@nestjs/common';

/** `ai` calls Gemini to answer; `upload` stores and processes a file. */
export type CostlyAction = 'ai' | 'upload';

export const RATE_LIMIT_KEY = 'rateLimit';

/** Counts the request against the quota of the user for a costly action. */
export const RateLimit = (action: CostlyAction) => SetMetadata(RATE_LIMIT_KEY, action);
