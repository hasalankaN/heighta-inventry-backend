import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { DateRangePaginationDto } from '../../common/pagination';
import { DateField, QtyField } from '../../common/qty.decorator';
import {
  CONVERSION_DIRECTIONS,
  ConversionDirection,
  DOC_STATUSES,
  DocStatus,
} from '../../database/schema';

export class CreateConversionDto {
  @ApiProperty()
  @IsUUID()
  locationId: string;

  @DateField()
  date: string;

  @ApiProperty({ enum: CONVERSION_DIRECTIONS })
  @IsIn(CONVERSION_DIRECTIONS)
  direction: ConversionDirection;

  @ApiProperty({
    description:
      'PACK_TO_LOOSE: the packed item (e.g. Methanol Ponpure 160kg). LOOSE_TO_PACK: the loose item.',
  })
  @IsUUID()
  fromItemId: string;

  @ApiProperty({
    description:
      'PACK_TO_LOOSE: the loose item. LOOSE_TO_PACK: the packed item to create.',
  })
  @IsUUID()
  toItemId: string;

  @QtyField({
    example: '2',
    description:
      'The ONLY quantity the client sends. PACK_TO_LOOSE: number of packs. LOOSE_TO_PACK: loose quantity. The result is always computed by the backend.',
  })
  fromQty: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}

export class ListConversionsDto extends DateRangePaginationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  locationId?: string;

  @ApiPropertyOptional({ enum: CONVERSION_DIRECTIONS })
  @IsOptional()
  @IsIn(CONVERSION_DIRECTIONS)
  direction?: ConversionDirection;

  @ApiPropertyOptional({ enum: DOC_STATUSES })
  @IsOptional()
  @IsIn(DOC_STATUSES)
  status?: DocStatus;
}
