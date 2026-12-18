import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { DocLineDto } from '../../common/doc-line.dto';
import { DateRangePaginationDto } from '../../common/pagination';
import { DateField } from '../../common/qty.decorator';
import { DOC_STATUSES, DocStatus } from '../../database/schema';

export class CreatePurchaseDto {
  @ApiProperty()
  @IsUUID()
  supplierId: string;

  @ApiProperty({ description: 'Location whose stock is affected' })
  @IsUUID()
  locationId: string;

  @ApiProperty({ example: 'INV-0001' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  invNo: string;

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

export class ListPurchasesDto extends DateRangePaginationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  locationId?: string;

  @ApiPropertyOptional({ enum: DOC_STATUSES })
  @IsOptional()
  @IsIn(DOC_STATUSES)
  status?: DocStatus;
}
