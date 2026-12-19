import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePrivilege } from '../auth/privileges';
import { ActivePaginationDto } from '../common/pagination';
import { UpdateStatusDto } from '../common/status.dto';
import { CreateLocationDto, UpdateLocationDto } from './dto/location.dto';
import { LocationsService } from './locations.service';

@ApiTags('Locations')
@ApiBearerAuth()
@RequirePrivilege('locations')
@Controller('locations')
export class LocationsController {
  constructor(private readonly service: LocationsService) {}

  @Get() @ApiOperation({ summary: 'List locations' })
  list(@Query() q: ActivePaginationDto) { return this.service.list(q); }

  @Get(':id') @ApiOperation({ summary: 'Get a location' })
  findOne(@Param('id', ParseUUIDPipe) id: string) { return this.service.findOne(id); }

  @Post() @ApiOperation({ summary: 'Create a location' })
  create(@Body() dto: CreateLocationDto) { return this.service.create(dto); }

  @Patch(':id') @ApiOperation({ summary: 'Update a location' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLocationDto) { return this.service.update(id, dto); }

  @Patch(':id/status') @ApiOperation({ summary: 'Activate / deactivate a location' })
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStatusDto) { return this.service.setStatus(id, dto.isActive); }
}
