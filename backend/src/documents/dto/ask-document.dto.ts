import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class AskDocumentDto {
  @ApiProperty({
    example: '¿Cuáles son las políticas de seguridad para el trabajo remoto?',
    maxLength: 4000,
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  question!: string;
}

export class SearchDocumentsDto {
  @ApiProperty({
    example: 'días de vacaciones',
    maxLength: 4000,
    description: 'Text to search by meaning, not by exact words',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  query!: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, description: 'Defaults to TOP_K' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

/** Fragment of a document that supports an answer or matches a search. */
export class DocumentSourceDto {
  @ApiProperty({ example: '65f123456789abcdef012345' })
  documentId!: string;

  @ApiProperty({ example: 'Manual de Ciberseguridad' })
  documentTitle!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '65f123456789abcdef012399',
    description: 'Null if the source is the whole document, as the agent may cite',
  })
  chunkId!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 3, description: 'PDF only' })
  pageNumber!: number | null;

  @ApiProperty({ example: 'El acceso remoto requiere VPN y doble factor.' })
  content!: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 0.87,
    description: 'Cosine similarity with the text searched',
  })
  relevance!: number | null;
}

export class AskDocumentResponseDto {
  @ApiProperty({ example: '65f123456789abcdef012345' })
  documentId!: string;

  @ApiProperty()
  question!: string;

  @ApiProperty({ description: 'False when the document does not contain the answer' })
  answered!: boolean;

  @ApiProperty({ example: 'Hay que usar VPN y doble factor.' })
  answer!: string;

  @ApiProperty({ type: [DocumentSourceDto] })
  sources!: DocumentSourceDto[];
}

export class SummarizeDocumentResponseDto {
  @ApiProperty({ example: '65f123456789abcdef012345' })
  documentId!: string;

  @ApiProperty()
  summary!: string;
}
