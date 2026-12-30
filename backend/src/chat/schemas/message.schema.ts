import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

import { ConversationEntity } from './conversation.schema';

export type MessageDocument = HydratedDocument<MessageEntity>;

export enum MessageRole {
  USER = 'USER',
  ASSISTANT = 'ASSISTANT',
  SYSTEM = 'SYSTEM',
}

/** Copy of the fragment as it was when the answer was given. */
@Schema({ _id: false })
export class MessageSource {
  @Prop({ type: String, required: true })
  documentId!: string;

  @Prop({ type: String, default: '' })
  documentTitle!: string;

  /** Null if the source is the whole document. */
  @Prop({ type: String, default: null })
  chunkId!: string | null;

  @Prop({ type: Number, default: null })
  pageNumber!: number | null;

  @Prop({ type: String, default: '' })
  content!: string;

  @Prop({ type: Number, default: null })
  relevance!: number | null;
}

@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'messages',
})
export class MessageEntity {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: ConversationEntity.name,
    required: true,
  })
  conversationId!: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(MessageRole), required: true })
  role!: MessageRole;

  @Prop({ type: String, required: true })
  content!: string;

  @Prop({ type: [SchemaFactory.createForClass(MessageSource)], default: [] })
  sources!: MessageSource[];

  createdAt!: Date;
}

export const MessageSchema = SchemaFactory.createForClass(MessageEntity);
// The id grows with time and, unlike the date, is never repeated: it gives the order
MessageSchema.index({ conversationId: 1, _id: 1 });
