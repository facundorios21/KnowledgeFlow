import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { DocumentSourceDto } from '../../documents/dto/ask-document.dto';
import { MessageRole } from '../schemas/message.schema';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const EXAMPLE_ID = '65f123456789abcdef012345';

export enum ChatMode {
  /** One search, one answer. */
  RAG = 'RAG',
  /** The model chooses which tools to use, in several steps. Slower and costs more. */
  AGENT = 'AGENT',
}

export class SendMessageDto {
  @ApiProperty({ example: '¿Cuántos días de vacaciones hay?', maxLength: 4000 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  message!: string;

  @ApiPropertyOptional({
    example: EXAMPLE_ID,
    description: 'Conversation to continue. Without it, a new one is created.',
  })
  @IsOptional()
  @IsMongoId()
  conversationId?: string;

  @ApiPropertyOptional({
    type: [String],
    example: [EXAMPLE_ID],
    description:
      'Only for a new conversation: limits it to these documents. By default it uses every READY document of the user.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsMongoId({ each: true })
  documentIds?: string[];

  @ApiPropertyOptional({
    enum: ChatMode,
    default: ChatMode.RAG,
    description:
      'AGENT can list, read and summarize documents, for requests that one search does not solve.',
  })
  @IsOptional()
  @IsEnum(ChatMode)
  mode?: ChatMode;
}

export class UpdateConversationDto {
  @ApiProperty({ example: 'Vacaciones', maxLength: 120 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title!: string;
}

export class QueryConversationsDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}

export class QueryMessagesDto {
  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 50;

  @ApiPropertyOptional({
    example: EXAMPLE_ID,
    description: 'Id of the oldest message already loaded, to get the previous ones',
  })
  @IsOptional()
  @IsMongoId()
  before?: string;
}

export class ConversationDto {
  @ApiProperty({ example: EXAMPLE_ID })
  id!: string;

  @ApiProperty({ example: '¿Cuántos días de vacaciones hay?' })
  title!: string;

  @ApiProperty({ type: [String], description: 'Empty: every document of the user' })
  documentIds!: string[];

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ description: 'Date of the last message or change' })
  updatedAt!: Date;
}

export class PaginatedConversationsDto {
  @ApiProperty({ type: [ConversationDto] })
  data!: ConversationDto[];

  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  totalPages!: number;
}

export class MessageDto {
  @ApiProperty({ example: EXAMPLE_ID })
  id!: string;

  @ApiProperty({ enum: MessageRole })
  role!: MessageRole;

  @ApiProperty({ example: 'Hay 14 días de vacaciones.' })
  content!: string;

  @ApiProperty({
    type: [DocumentSourceDto],
    description: 'Fragments that support the answer. Empty if the answer was not found.',
  })
  sources!: DocumentSourceDto[];

  @ApiProperty()
  createdAt!: Date;
}

export class MessagesPageDto {
  @ApiProperty({ type: [MessageDto], description: 'From oldest to newest' })
  data!: MessageDto[];

  @ApiProperty({ description: 'Whether there are older messages' })
  hasMore!: boolean;
}

export class ChatResponseDto {
  @ApiProperty({ type: ConversationDto })
  conversation!: ConversationDto;

  @ApiProperty({ type: MessageDto })
  userMessage!: MessageDto;

  @ApiProperty({ type: MessageDto })
  assistantMessage!: MessageDto;

  @ApiProperty({ description: 'False when the documents do not contain the answer' })
  answered!: boolean;
}
