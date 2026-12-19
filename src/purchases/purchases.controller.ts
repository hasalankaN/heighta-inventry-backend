import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetUser } from '../auth/get-user.decorator';
import { RequirePrivilege } from '../auth/privileges';
import { CreatePurchaseDto, ListPurchasesDto } from './dto/purchase.dto';
import { PurchasesService } from './purchases.service';

@ApiTags('Purchases')
@ApiBearerAuth()
@RequirePrivilege('purchases')
@Controller('purchases')
export class PurchasesController {
  constructor(private readonly service: PurchasesService) {}

  @Get() @ApiOperation({ summary: 'List purchases' })
  list(@Query() q: ListPurchasesDto) { return this.service.list(q); }

  @Get(':id') @ApiOperation({ summary: 'Get a purchase with its lines' })
  findOne(@Param('id', ParseUUIDPipe) id: string) { return this.service.findOne(id); }

  @Post() @ApiOperation({ summary: 'Create (post) a purchase' })
  create(@Body() dto: CreatePurchaseDto, @GetUser('sub') userId: string) { return this.service.create(dto, userId); }

  @Post(':id/cancel') @ApiOperation({ summary: 'Cancel a purchase (writes reversal movements)' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @GetUser('sub') userId: string) { return this.service.cancel(id, userId); }
}
