import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PRIVILEGES, Privilege } from '../../auth/privileges';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class SetAdminPrivilegesDto {
  @ApiPropertyOptional({
    example: false,
    description: 'Set true to grant access to all sections ("Select All")',
  })
  @IsOptional()
  @IsBoolean()
  allPrivileges?: boolean;

  @ApiPropertyOptional({
    example: ['dashboard', 'items', 'stock', 'purchases', 'sales'],
    enum: PRIVILEGES,
    isArray: true,
    description: 'List of allowed section keys when selecting separate sections',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(PRIVILEGES, { each: true })
  privileges?: Privilege[];
}

export class CreateAdminDto extends SetAdminPrivilegesDto {
  @ApiProperty({ example: 'manager1' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(100)
  username: string;

  @ApiProperty({ example: 'StrongPass123!' })
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  password: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateAdminDto extends SetAdminPrivilegesDto {
  @ApiPropertyOptional({ example: 'manager1' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(100)
  username?: string;

  @ApiPropertyOptional({ example: 'NewStrongPass123!' })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  password?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
