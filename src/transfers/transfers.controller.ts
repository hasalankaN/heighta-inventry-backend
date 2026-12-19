import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetUser } from '../auth/get-user.decorator';
import { RequirePrivilege } from '../auth/privileges';
import { CreateTransferDto, ListTransfersDto } from './dto/transfer.dto';
import { TransfersService } from './transfers.service';

@ApiTags('Transfers')
@ApiBearerAuth()
@RequirePrivilege('transfers')
@Controller('transfers')
export class TransfersController {
  constructor(private readonly service: TransfersService) {}

  @Get() @ApiOperation({ summary: 'List transfers' })
  list(@Query() q: ListTransfersDto) { return this.service.list(q); }

  @Get(':id') @ApiOperation({ summary: 'Get a transfer with its lines' })
  findOne(@Param('id', ParseUUIDPipe) id: string) { return this.service.findOne(id); }

  @Post() @ApiOperation({ summary: 'Create an internal transfer (transfer_no is auto-generated)' })
  create(@Body() dto: CreateTransferDto, @GetUser('sub') userId: string) { return this.service.create(dto, userId); }

  @Post(':id/cancel') @ApiOperation({ summary: 'Cancel a transfer (writes reversal movements)' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @GetUser('sub') userId: string) { return this.service.cancel(id, userId); }
}
