import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

import { User } from '../../users/schemas/user.schema';

export type ConversationDocument = HydratedDocument<ConversationEntity>;

@Schema({ timestamps: true, collection: 'conversations' })
export class ConversationEntity {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: User.name, required: true })
  userId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  title!: string;

  /** Documents the conversation is about. Empty means every document the user can read. */
  @Prop({ type: [MongooseSchema.Types.ObjectId], default: [] })
  documentIds!: Types.ObjectId[];

  createdAt!: Date;
  updatedAt!: Date;
}

export const ConversationSchema = SchemaFactory.createForClass(ConversationEntity);
ConversationSchema.index({ userId: 1, updatedAt: -1 });
