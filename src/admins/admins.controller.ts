import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetUser, AuthUser } from '../auth/get-user.decorator';
import { RequirePrivilege } from '../auth/privileges';
import { ActivePaginationDto } from '../common/pagination';
import { UpdateStatusDto } from '../common/status.dto';
import { AdminsService } from './admins.service';
import {
  CreateAdminDto,
  SetAdminPrivilegesDto,
  UpdateAdminDto,
} from './dto/admin.dto';

@ApiTags('Admins')
@ApiBearerAuth()
@RequirePrivilege('admins')
@Controller('admins')
export class AdminsController {
  constructor(private readonly service: AdminsService) {}

  @Get('privileges')
  @ApiOperation({ summary: 'List all available section privileges' })
  listSections() {
    return this.service.listSections();
  }

  @Get()
  @ApiOperation({ summary: 'List admin accounts' })
  list(@Query() q: ActivePaginationDto) {
    return this.service.list(q);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an admin account' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create an admin account with privileges' })
  create(@Body() dto: CreateAdminDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an admin account and/or its privileges' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAdminDto,
    @GetUser() actor: AuthUser,
  ) {
    return this.service.update(id, dto, actor);
  }

  @Patch(':id/privileges')
  @ApiOperation({ summary: 'Set all or separate section privileges for an admin' })
  setPrivileges(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetAdminPrivilegesDto,
    @GetUser() actor: AuthUser,
  ) {
    return this.service.setPrivileges(id, dto, actor);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activate / deactivate an admin account' })
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStatusDto,
    @GetUser() actor: AuthUser,
  ) {
    return this.service.setStatus(id, dto.isActive, actor);
  }
}
