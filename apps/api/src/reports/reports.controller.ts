import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@caelens/database';

import { Roles } from '../common/decorators/roles.decorator';
import { OverviewDto } from './dto/overview.dto';
import { ReportsService } from './reports.service';

@ApiTags('admin/overview')
@Controller('admin/overview')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class AdminOverviewController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  @ApiOperation({ summary: 'Orders, sales, returns, refunds, payables, best sellers, low stock' })
  @ApiOkResponse({ type: OverviewDto })
  async overview(): Promise<OverviewDto> {
    return this.reports.overview();
  }
}
