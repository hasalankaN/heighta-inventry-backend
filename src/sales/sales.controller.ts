import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetUser } from '../auth/get-user.decorator';
import { RequirePrivilege } from '../auth/privileges';
import { CreateSaleDto, ListSalesDto } from './dto/sale.dto';
import { SalesService } from './sales.service';

@ApiTags('Sales')
@ApiBearerAuth()
@RequirePrivilege('sales')
@Controller('sales')
export class SalesController {
  constructor(private readonly service: SalesService) {}

  @Get() @ApiOperation({ summary: 'List sales' })
  list(@Query() q: ListSalesDto) { return this.service.list(q); }

  @Get(':id') @ApiOperation({ summary: 'Get a sale with its lines' })
  findOne(@Param('id', ParseUUIDPipe) id: string) { return this.service.findOne(id); }

  @Post() @ApiOperation({ summary: 'Create (post) a sale' })
  create(@Body() dto: CreateSaleDto, @GetUser('sub') userId: string) { return this.service.create(dto, userId); }

  @Post(':id/cancel') @ApiOperation({ summary: 'Cancel a sale (writes reversal movements)' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @GetUser('sub') userId: string) { return this.service.cancel(id, userId); }
}
