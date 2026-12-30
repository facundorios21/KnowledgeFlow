import { Global, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { HttpMetricsMiddleware } from './http-metrics.middleware';
import { DailyMetric, DailyMetricSchema } from './metric.schema';
import { MetricsService } from './metrics.service';
import { CustomLoggerService } from '../common/logger/custom-logger.service';

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: DailyMetric.name, schema: DailyMetricSchema }])],
  providers: [MetricsService, CustomLoggerService],
  exports: [MetricsService],
})
export class MetricsModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(HttpMetricsMiddleware).forRoutes('{*path}');
  }
}
