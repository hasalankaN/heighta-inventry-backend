import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePrivilege } from '../auth/privileges';
import { PaginationDto } from '../common/pagination';
import { ChemicalsService } from './chemicals.service';
import { CreateChemicalDto, UpdateChemicalDto } from './dto/chemical.dto';

@ApiTags('Chemicals')
@ApiBearerAuth()
@RequirePrivilege('chemicals')
@Controller('chemicals')
export class ChemicalsController {
  constructor(private readonly service: ChemicalsService) {}

  @Get() @ApiOperation({ summary: 'List chemicals' })
  list(@Query() q: PaginationDto) { return this.service.list(q); }

  @Get(':id') @ApiOperation({ summary: 'Get a chemical' })
  findOne(@Param('id', ParseUUIDPipe) id: string) { return this.service.findOne(id); }

  @Post() @ApiOperation({ summary: 'Create a chemical' })
  create(@Body() dto: CreateChemicalDto) { return this.service.create(dto); }

  @Patch(':id') @ApiOperation({ summary: 'Rename a chemical' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateChemicalDto) { return this.service.update(id, dto); }

  @Delete(':id') @ApiOperation({ summary: 'Delete a chemical (only if no item uses it)' })
  remove(@Param('id', ParseUUIDPipe) id: string) { return this.service.remove(id); }
}
