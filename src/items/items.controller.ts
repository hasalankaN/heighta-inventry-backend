import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePrivilege } from '../auth/privileges';
import { UpdateStatusDto } from '../common/status.dto';
import { CreateItemDto, ListItemsDto, UpdateItemDto } from './dto/item.dto';
import { ItemsService } from './items.service';

@ApiTags('Items')
@ApiBearerAuth()
@RequirePrivilege('items')
@Controller('items')
export class ItemsController {
  constructor(private readonly service: ItemsService) {}

  @Get() @ApiOperation({ summary: 'List items (master data, no quantities)' })
  list(@Query() q: ListItemsDto) { return this.service.list(q); }

  @Get(':id') @ApiOperation({ summary: 'Get an item' })
  findOne(@Param('id', ParseUUIDPipe) id: string) { return this.service.findOne(id); }

  @Post() @ApiOperation({ summary: 'Create an item' })
  create(@Body() dto: CreateItemDto) { return this.service.create(dto); }

  @Patch(':id') @ApiOperation({ summary: 'Update an item' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateItemDto) { return this.service.update(id, dto); }

  @Patch(':id/status') @ApiOperation({ summary: 'Activate / deactivate an item' })
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStatusDto) { return this.service.setStatus(id, dto.isActive); }
}
