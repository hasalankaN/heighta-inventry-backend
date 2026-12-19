import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetUser } from '../auth/get-user.decorator';
import { RequirePrivilege } from '../auth/privileges';
import { CreateProductionDto, ListProductionsDto } from './dto/production.dto';
import { ProductionsService } from './productions.service';

@ApiTags('Productions')
@ApiBearerAuth()
@RequirePrivilege('productions')
@Controller('productions')
export class ProductionsController {
  constructor(private readonly service: ProductionsService) {}

  @Get() @ApiOperation({ summary: 'List productions (job cards)' })
  list(@Query() q: ListProductionsDto) { return this.service.list(q); }

  @Post('preview') @HttpCode(200)
  @ApiOperation({ summary: 'Calculate totals and check stock for every input. Saves nothing.' })
  preview(@Body() dto: CreateProductionDto) { return this.service.preview(dto); }

  @Get(':id') @ApiOperation({ summary: 'Get a production with its lines' })
  findOne(@Param('id', ParseUUIDPipe) id: string) { return this.service.findOne(id); }

  @Post() @ApiOperation({ summary: 'Produce an item by mixing loose chemicals (BOM)' })
  create(@Body() dto: CreateProductionDto, @GetUser('sub') userId: string) { return this.service.create(dto, userId); }

  @Post(':id/cancel') @ApiOperation({ summary: 'Cancel a production (writes reversal movements)' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @GetUser('sub') userId: string) { return this.service.cancel(id, userId); }
}
