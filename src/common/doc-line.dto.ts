import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { QtyField } from './qty.decorator';

export class DocLineDto {
  @ApiProperty()
  @IsUUID()
  itemId: string;

  @QtyField()
  qty: string;
}
