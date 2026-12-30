import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

const RETENTION_SECONDS = 90 * 24 * 60 * 60;

/** Totals of one kind of operation in one day (UTC). It never says who did it, or with what. */
@Schema({ collection: 'daily_metrics', versionKey: false })
export class DailyMetric {
  @Prop({ required: true, expires: RETENTION_SECONDS })
  day!: Date;

  @Prop({ required: true })
  name!: string;

  @Prop({ default: 0 })
  count!: number;

  @Prop({ default: 0 })
  errorCount!: number;

  @Prop({ default: 0 })
  totalMs!: number;

  @Prop({ default: 0 })
  maxMs!: number;

  @Prop({ default: 0 })
  inputTokens!: number;

  @Prop({ default: 0 })
  outputTokens!: number;

  @Prop({ default: 0 })
  chunks!: number;
}

export const DailyMetricSchema = SchemaFactory.createForClass(DailyMetric);
DailyMetricSchema.index({ name: 1, day: 1 }, { unique: true });
