import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { AdminService } from './admin.service';
import {
  AdminDocumentsPageDto,
  AdminDocumentsQueryDto,
  AdminMetricsDto,
  AdminUsersPageDto,
  PageQueryDto,
} from './dto/admin.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles, UserRole } from '../common/decorators/roles.decorator';
import { UserContext } from '../documents/documents.service';

@ApiTags('Admin')
@ApiBearerAuth('JWT')
@ApiForbiddenResponse({ description: 'Only for administrators' })
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('metrics')
  @ApiOperation({ summary: 'Basic metrics of the whole application' })
  @ApiOkResponse({ type: AdminMetricsDto })
  getMetrics(@CurrentUser() user: UserContext): Promise<AdminMetricsDto> {
    return this.adminService.getMetrics(user);
  }

  @Get('users')
  @ApiOperation({ summary: 'Users who have signed in, with what they store' })
  @ApiOkResponse({ type: AdminUsersPageDto })
  listUsers(@Query() query: PageQueryDto): Promise<AdminUsersPageDto> {
    return this.adminService.listUsers(query);
  }

  @Get('documents')
  @ApiOperation({ summary: 'Documents of every user, or of one' })
  @ApiOkResponse({ type: AdminDocumentsPageDto })
  listDocuments(@Query() query: AdminDocumentsQueryDto): Promise<AdminDocumentsPageDto> {
    return this.adminService.listDocuments(query);
  }
}
