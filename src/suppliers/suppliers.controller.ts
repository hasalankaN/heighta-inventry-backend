import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePrivilege } from '../auth/privileges';
import { ActivePaginationDto } from '../common/pagination';
import { UpdateStatusDto } from '../common/status.dto';
import { CreateSupplierDto, UpdateSupplierDto } from './dto/supplier.dto';
import { SuppliersService } from './suppliers.service';

@ApiTags('Suppliers')
@ApiBearerAuth()
@RequirePrivilege('suppliers')
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly service: SuppliersService) {}

  @Get() @ApiOperation({ summary: 'List suppliers' })
  list(@Query() q: ActivePaginationDto) { return this.service.list(q); }

  @Get(':id') @ApiOperation({ summary: 'Get a supplier' })
  findOne(@Param('id', ParseUUIDPipe) id: string) { return this.service.findOne(id); }

  @Post() @ApiOperation({ summary: 'Create a supplier' })
  create(@Body() dto: CreateSupplierDto) { return this.service.create(dto); }

  @Patch(':id') @ApiOperation({ summary: 'Update a supplier' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSupplierDto) { return this.service.update(id, dto); }

  @Patch(':id/status') @ApiOperation({ summary: 'Activate / deactivate a supplier' })
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStatusDto) { return this.service.setStatus(id, dto.isActive); }
}
