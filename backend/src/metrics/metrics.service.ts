import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

import { DailyMetric } from './metric.schema';
import { CustomLoggerService } from '../common/logger/custom-logger.service';

const FLUSH_MS = 10_000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface Measurement {
  durationMs: number;
  failed?: boolean;
  inputTokens?: number;
  outputTokens?: number;
  /** Fragments a document was split into. */
  chunks?: number;
}

export interface OperationSummary {
  name: string;
  count: number;
  errorCount: number;
  averageMs: number;
  maxMs: number;
  inputTokens: number;
  outputTokens: number;
  chunks: number;
}

type Totals = Omit<DailyMetric, 'day' | 'name'>;

const startOfDay = (time: number) => new Date(Math.floor(time / DAY_MS) * DAY_MS);

/**
 * Counts operations and how long they take. The totals are kept in memory and saved every few
 * seconds, so that measuring does not add a write to each request.
 */
@Injectable()
export class MetricsService implements OnModuleDestroy {
  private pending = new Map<string, { day: Date; name: string; totals: Totals }>();
  private readonly timer = setInterval(() => void this.flush(), FLUSH_MS).unref();

  constructor(
    @InjectModel(DailyMetric.name) private readonly model: Model<DailyMetric>,
    private readonly logger: CustomLoggerService,
  ) {}

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.flush();
  }

  record(name: string, measurement: Measurement): void {
    const { durationMs, failed, inputTokens = 0, outputTokens = 0, chunks = 0 } = measurement;
    const ms = Math.round(durationMs);
    this.add(startOfDay(Date.now()), name, {
      count: 1,
      errorCount: failed ? 1 : 0,
      totalMs: ms,
      maxMs: ms,
      inputTokens,
      outputTokens,
      chunks,
    });
  }

  /** Runs the action and records how long it took, also when it fails. */
  async measure<T>(
    name: string,
    action: () => Promise<T>,
    details: (result: T) => Partial<Measurement> = () => ({}),
  ): Promise<T> {
    const started = performance.now();
    try {
      const result = await action();
      this.record(name, { durationMs: performance.now() - started, ...details(result) });
      return result;
    } catch (error) {
      this.record(name, { durationMs: performance.now() - started, failed: true });
      throw error;
    }
  }

  /** Never fails: losing a count is better than breaking what was being counted. */
  async flush(): Promise<void> {
    const saving = [...this.pending.values()];
    if (saving.length === 0) {
      return;
    }
    this.pending = new Map();
    try {
      await this.model.bulkWrite(
        saving.map(({ day, name, totals: { maxMs, ...sums } }) => ({
          updateOne: {
            filter: { day, name },
            update: { $inc: sums, $max: { maxMs } },
            upsert: true,
          },
        })),
        { ordered: false },
      );
    } catch (error) {
      this.logger.warn(`Metrics were not saved: ${(error as Error).message}`, 'MetricsService');
    }
  }

  /** Totals of the last days, today included, by operation. */
  async summarize(days: number): Promise<OperationSummary[]> {
    await this.flush();
    const from = startOfDay(Date.now() - (days - 1) * DAY_MS);
    const sum = (field: keyof Totals) => ({ $sum: `$${field}` });
    const rows = await this.model
      .aggregate<{ _id: string } & Totals>([
        { $match: { day: { $gte: from } } },
        {
          $group: {
            _id: '$name',
            count: sum('count'),
            errorCount: sum('errorCount'),
            totalMs: sum('totalMs'),
            maxMs: { $max: '$maxMs' },
            inputTokens: sum('inputTokens'),
            outputTokens: sum('outputTokens'),
            chunks: sum('chunks'),
          },
        },
        { $sort: { _id: 1 } },
      ])
      .exec();
    return rows.map(({ _id, totalMs, ...row }) => ({
      name: _id,
      ...row,
      averageMs: Math.round(totalMs / row.count),
    }));
  }

  private add(day: Date, name: string, more: Totals): void {
    const key = `${day.getTime()} ${name}`;
    const entry = this.pending.get(key);
    if (!entry) {
      this.pending.set(key, { day, name, totals: more });
      return;
    }
    const { totals } = entry;
    const maxMs = Math.max(totals.maxMs, more.maxMs);
    for (const field of Object.keys(more) as (keyof Totals)[]) {
      totals[field] += more[field];
    }
    totals.maxMs = maxMs;
  }
}
