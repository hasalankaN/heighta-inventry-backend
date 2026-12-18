import { ApiProperty, PartialType } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateChemicalDto {
  @ApiProperty({ example: 'Methanol' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;
}

export class UpdateChemicalDto extends PartialType(CreateChemicalDto) {}
