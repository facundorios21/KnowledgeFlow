import { ApiProperty } from '@nestjs/swagger';

export class DocumentStatsDto {
  @ApiProperty({ example: 12 })
  total!: number;

  @ApiProperty({ example: 10 })
  ready!: number;

  @ApiProperty({ example: 1, description: 'Still uploading or being processed' })
  pending!: number;

  @ApiProperty({ example: 1 })
  failed!: number;
}
