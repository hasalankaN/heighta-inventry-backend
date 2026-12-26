import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { QtyField } from '../../common/qty.decorator';
import { ActivePaginationDto } from '../../common/pagination';
import { Uom, UOMS } from '../../database/schema';

export class CreateItemDto {
  @ApiProperty({ example: 'MEOH-PP-160' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  itemCode: string;

  @ApiProperty({ example: 'Methanol Ponpure 160kg' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  itemName: string;

  @ApiPropertyOptional({ nullable: true, description: 'Null for unrelated items' })
  @IsOptional()
  @IsUUID()
  chemicalId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  brandId?: string | null;

  @ApiProperty({ enum: UOMS })
  @IsIn(UOMS)
  uom: Uom;

  @QtyField({ optional: true, example: '160' })
  packSize?: string | null;

  @ApiPropertyOptional({ enum: UOMS, nullable: true })
  @IsOptional()
  @IsIn(UOMS)
  packSizeUom?: Uom | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isLoose?: boolean;

  @QtyField({
    optional: true,
    example: '200',
    description:
      'How much loose stock ONE unit of this packed item equals, in the loose item\'s UOM. Entered by the user.',
  })
  looseEquivalent?: string | null;

  @QtyField({
    optional: true,
    example: '100',
    description: 'Optional threshold for Dashboard low-stock alerts.',
  })
  lowStockAlertLevel?: string | null;
}

export class UpdateItemDto extends PartialType(CreateItemDto) {}

export class ListItemsDto extends ActivePaginationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  chemicalId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  brandId?: string;

  @ApiPropertyOptional({ enum: UOMS })
  @IsOptional()
  @IsIn(UOMS)
  uom?: Uom;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  isLoose?: boolean;
}
