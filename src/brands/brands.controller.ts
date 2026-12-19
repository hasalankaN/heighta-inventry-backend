import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePrivilege } from '../auth/privileges';
import { PaginationDto } from '../common/pagination';
import { BrandsService } from './brands.service';
import { CreateBrandDto, UpdateBrandDto } from './dto/brand.dto';

@ApiTags('Brands')
@ApiBearerAuth()
@RequirePrivilege('brands')
@Controller('brands')
export class BrandsController {
  constructor(private readonly service: BrandsService) {}

  @Get() @ApiOperation({ summary: 'List brands' })
  list(@Query() q: PaginationDto) { return this.service.list(q); }

  @Get(':id') @ApiOperation({ summary: 'Get a brand' })
  findOne(@Param('id', ParseUUIDPipe) id: string) { return this.service.findOne(id); }

  @Post() @ApiOperation({ summary: 'Create a brand' })
  create(@Body() dto: CreateBrandDto) { return this.service.create(dto); }

  @Patch(':id') @ApiOperation({ summary: 'Rename a brand' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBrandDto) { return this.service.update(id, dto); }

  @Delete(':id') @ApiOperation({ summary: 'Delete a brand (only if no item uses it)' })
  remove(@Param('id', ParseUUIDPipe) id: string) { return this.service.remove(id); }
}
