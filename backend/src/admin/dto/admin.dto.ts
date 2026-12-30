import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsMongoId, IsOptional, Max, Min } from 'class-validator';

import { UserRole } from '../../common/decorators/roles.decorator';
import { DocumentStatsDto } from '../../documents/dto/document-stats.dto';
import { DocumentStatus } from '../../documents/schemas/document.schema';

export class PageQueryDto {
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

export class AdminDocumentsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Only the documents of this user' })
  @IsOptional()
  @IsMongoId()
  ownerId?: string;
}

export class AdminActivityQueryDto {
  @ApiPropertyOptional({ default: 7, minimum: 1, maximum: 90 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  days: number = 7;
}

export class OperationSummaryDto {
  @ApiProperty({ example: 'ai/chat', description: '`ai/...` are the calls to the AI service' })
  name!: string;

  @ApiProperty({ example: 120 })
  count!: number;

  @ApiProperty({ example: 2 })
  errorCount!: number;

  @ApiProperty({ example: 1450 })
  averageMs!: number;

  @ApiProperty({ example: 6200 })
  maxMs!: number;

  @ApiProperty({ example: 52000, description: 'Tokens sent to Gemini' })
  inputTokens!: number;

  @ApiProperty({ example: 8100, description: 'Tokens Gemini answered, reasoning included' })
  outputTokens!: number;

  @ApiProperty({ example: 0, description: 'Only for `document`: fragments created' })
  chunks!: number;
}

export class AdminMetricsDto {
  @ApiProperty({ example: 8 })
  users!: number;

  @ApiProperty({ type: DocumentStatsDto })
  documents!: DocumentStatsDto;

  @ApiProperty({ example: 10485760, description: 'Bytes of the uploaded files' })
  storedBytes!: number;

  @ApiProperty({ example: 42 })
  conversations!: number;

  @ApiProperty({ example: 130, description: 'Questions in the chat in the last 7 days' })
  questionsLastWeek!: number;
}

export class AdminUserDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Ana Pérez' })
  name!: string;

  @ApiProperty({ example: 'ana@example.com' })
  email!: string;

  @ApiProperty({ enum: UserRole })
  role!: UserRole;

  @ApiProperty({ example: 4 })
  documents!: number;

  @ApiProperty({ example: 2048 })
  storedBytes!: number;

  @ApiProperty()
  createdAt?: Date;
}

export class AdminDocumentDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Reglamento' })
  title!: string;

  @ApiProperty({ enum: DocumentStatus })
  status!: DocumentStatus;

  @ApiProperty({ example: 2048 })
  size!: number;

  @ApiProperty({ example: 'Ana Pérez', nullable: true, type: String })
  ownerName!: string | null;

  @ApiProperty()
  createdAt?: Date;
}

class AdminPageDto {
  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  totalPages!: number;
}

export class AdminUsersPageDto extends AdminPageDto {
  @ApiProperty({ type: [AdminUserDto] })
  data!: AdminUserDto[];
}

export class AdminDocumentsPageDto extends AdminPageDto {
  @ApiProperty({ type: [AdminDocumentDto] })
  data!: AdminDocumentDto[];
}
