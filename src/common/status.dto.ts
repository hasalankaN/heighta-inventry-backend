import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class UpdateStatusDto {
  @ApiProperty({ example: false, description: 'false = deactivate' })
  @IsBoolean()
  isActive: boolean;
}
