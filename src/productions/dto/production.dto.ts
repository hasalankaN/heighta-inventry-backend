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
import { DateRangePaginationDto } from '../../common/pagination';
import { DateField, QtyField } from '../../common/qty.decorator';
import { DOC_STATUSES, DocStatus } from '../../database/schema';

export class ProductionLineDto {
  @ApiProperty({ description: 'Input item - must be a loose item' })
  @IsUUID()
  itemId: string;

  @QtyField({ example: '20', description: 'Quantity needed for ONE unit of output' })
  qtyPerUnit: string;
}

export class CreateProductionDto {
  @ApiProperty({ example: 'JC-0001' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  jcNo: string;

  @ApiProperty()
  @IsUUID()
  locationId: string;

  @DateField()
  date: string;

  @ApiProperty({ description: 'Item that is produced (e.g. Thinner)' })
  @IsUUID()
  outputItemId: string;

  @QtyField({ example: '5' })
  outputQty: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;

  @ApiProperty({ type: [ProductionLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ProductionLineDto)
  lines: ProductionLineDto[];
}

export class ListProductionsDto extends DateRangePaginationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  locationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  outputItemId?: string;

  @ApiPropertyOptional({ enum: DOC_STATUSES })
  @IsOptional()
  @IsIn(DOC_STATUSES)
  status?: DocStatus;
}
