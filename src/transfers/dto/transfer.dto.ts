import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { DocLineDto } from '../../common/doc-line.dto';
import { DateRangePaginationDto } from '../../common/pagination';
import { DateField } from '../../common/qty.decorator';
import { DOC_STATUSES, DocStatus } from '../../database/schema';

export class CreateTransferDto {
  @ApiProperty()
  @IsUUID()
  fromLocationId: string;

  @ApiProperty()
  @IsUUID()
  toLocationId: string;

  @DateField()
  date: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;

  @ApiProperty({ type: [DocLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => DocLineDto)
  lines: DocLineDto[];
}

export class ListTransfersDto extends DateRangePaginationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  fromLocationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  toLocationId?: string;

  @ApiPropertyOptional({ enum: DOC_STATUSES })
  @IsOptional()
  @IsIn(DOC_STATUSES)
  status?: DocStatus;
}
