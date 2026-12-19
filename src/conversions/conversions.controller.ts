import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetUser } from '../auth/get-user.decorator';
import { RequirePrivilege } from '../auth/privileges';
import { ConversionsService } from './conversions.service';
import { CreateConversionDto, ListConversionsDto } from './dto/conversion.dto';

@ApiTags('Conversions')
@ApiBearerAuth()
@RequirePrivilege('conversions')
@Controller('conversions')
export class ConversionsController {
  constructor(private readonly service: ConversionsService) {}

  @Get() @ApiOperation({ summary: 'List conversions' })
  list(@Query() q: ListConversionsDto) { return this.service.list(q); }

  @Post('preview') @HttpCode(200)
  @ApiOperation({ summary: 'Calculate the result and check stock. Saves nothing.' })
  preview(@Body() dto: CreateConversionDto) { return this.service.preview(dto); }

  @Get(':id') @ApiOperation({ summary: 'Get a conversion' })
  findOne(@Param('id', ParseUUIDPipe) id: string) { return this.service.findOne(id); }

  @Post() @ApiOperation({ summary: 'Convert packed <-> loose (result is computed by the backend)' })
  create(@Body() dto: CreateConversionDto, @GetUser('sub') userId: string) { return this.service.create(dto, userId); }

  @Post(':id/cancel') @ApiOperation({ summary: 'Cancel a conversion (writes reversal movements)' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @GetUser('sub') userId: string) { return this.service.cancel(id, userId); }
}
