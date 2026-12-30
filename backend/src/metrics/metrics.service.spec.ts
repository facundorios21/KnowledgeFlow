import { Model } from 'mongoose';

import { DailyMetric } from './metric.schema';
import { MetricsService } from './metrics.service';
import { CustomLoggerService } from '../common/logger/custom-logger.service';

describe('MetricsService', () => {
  const model = { bulkWrite: jest.fn(), aggregate: jest.fn() };
  const logger = { warn: jest.fn() };
  let metrics: MetricsService;

  beforeEach(() => {
    jest.resetAllMocks();
    metrics = new MetricsService(
      model as unknown as Model<DailyMetric>,
      logger as unknown as CustomLoggerService,
    );
  });
  afterEach(() => metrics.onModuleDestroy());

  it('saves the totals once, adding up what happened in between', async () => {
    metrics.record('ai/chat', { durationMs: 100, inputTokens: 10, outputTokens: 2 });
    metrics.record('ai/chat', { durationMs: 300.4, inputTokens: 5, failed: true });
    metrics.record('ai/chat', { durationMs: 200 });
    await metrics.flush();
    await metrics.flush();

    expect(model.bulkWrite).toHaveBeenCalledTimes(1);
    const [[{ updateOne }]] = model.bulkWrite.mock.calls[0];
    expect(updateOne.filter.name).toBe('ai/chat');
    expect(updateOne.filter.day.toISOString()).toMatch(/T00:00:00\.000Z$/);
    expect(updateOne.update).toEqual({
      $inc: { count: 3, errorCount: 1, totalMs: 600, inputTokens: 15, outputTokens: 2, chunks: 0 },
      $max: { maxMs: 300 },
    });
  });

  it('measures what succeeds and what fails, without changing the result', async () => {
    const record = jest.spyOn(metrics, 'record');
    await expect(metrics.measure('x', () => Promise.resolve([1, 2]), (r) => ({ chunks: r.length })))
      .resolves.toEqual([1, 2]);
    await expect(metrics.measure('x', () => Promise.reject(new Error('no')))).rejects.toThrow('no');
    expect(record.mock.calls.map(([, m]) => [m.chunks, m.failed])).toEqual([
      [2, undefined],
      [undefined, true],
    ]);
  });

  it('does not fail when the database does', async () => {
    metrics.record('http', { durationMs: 1 });
    model.bulkWrite.mockRejectedValue(new Error('down'));
    await expect(metrics.flush()).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalled();
  });
});
