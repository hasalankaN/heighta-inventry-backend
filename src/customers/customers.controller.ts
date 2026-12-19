import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePrivilege } from '../auth/privileges';
import { ActivePaginationDto } from '../common/pagination';
import { UpdateStatusDto } from '../common/status.dto';
import { CreateCustomerDto, UpdateCustomerDto } from './dto/customer.dto';
import { CustomersService } from './customers.service';

@ApiTags('Customers')
@ApiBearerAuth()
@RequirePrivilege('customers')
@Controller('customers')
export class CustomersController {
  constructor(private readonly service: CustomersService) {}

  @Get() @ApiOperation({ summary: 'List customers' })
  list(@Query() q: ActivePaginationDto) { return this.service.list(q); }

  @Get(':id') @ApiOperation({ summary: 'Get a customer' })
  findOne(@Param('id', ParseUUIDPipe) id: string) { return this.service.findOne(id); }

  @Post() @ApiOperation({ summary: 'Create a customer' })
  create(@Body() dto: CreateCustomerDto) { return this.service.create(dto); }

  @Patch(':id') @ApiOperation({ summary: 'Update a customer' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCustomerDto) { return this.service.update(id, dto); }

  @Patch(':id/status') @ApiOperation({ summary: 'Activate / deactivate a customer' })
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStatusDto) { return this.service.setStatus(id, dto.isActive); }
}
