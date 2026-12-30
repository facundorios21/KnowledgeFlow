import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';

import { MetricsService } from './metrics.service';

/** A middleware, unlike an interceptor, also sees the requests that a guard rejects. */
@Injectable()
export class HttpMetricsMiddleware implements NestMiddleware {
  constructor(private readonly metrics: MetricsService) {}

  use(request: Request, response: Response, next: NextFunction): void {
    const started = performance.now();
    if (request.originalUrl !== '/health') {
      response.on('finish', () =>
        this.metrics.record('http', {
          durationMs: performance.now() - started,
          failed: response.statusCode >= 500,
        }),
      );
    }
    next();
  }
}
