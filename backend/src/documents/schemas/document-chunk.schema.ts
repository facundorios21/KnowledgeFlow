import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type DocumentChunkDocument = HydratedDocument<DocumentChunkEntity>;

@Schema({ _id: false })
export class ChunkMetadata {
  /** Position of the chunk in the cleaned text of the document. */
  @Prop({ required: true })
  charStart!: number;

  @Prop({ required: true })
  charEnd!: number;

  /** Page where the chunk starts, or null for formats without pages. */
  @Prop({ type: Number, default: null })
  pageNumber!: number | null;
}

@Schema({
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'document_chunks',
})
export class DocumentChunkEntity {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'DocumentEntity',
    required: true,
  })
  documentId!: Types.ObjectId;

  @Prop({ required: true })
  chunkIndex!: number;

  @Prop({ required: true })
  content!: string;

  @Prop({ type: SchemaFactory.createForClass(ChunkMetadata), required: true })
  metadata!: ChunkMetadata;

  createdAt?: Date;
}

export const DocumentChunkSchema =
  SchemaFactory.createForClass(DocumentChunkEntity);
// Also serves lookups by documentId alone, and makes duplicated chunks impossible.
DocumentChunkSchema.index({ documentId: 1, chunkIndex: 1 }, { unique: true });
