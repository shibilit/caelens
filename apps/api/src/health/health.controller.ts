import { Controller, Get, HttpCode, HttpStatus } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { HealthResponse } from '@caelens/shared';

import { Public } from '../common/decorators/public.decorator';
import { HealthService } from './health.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Public()
  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Readiness probe: process status plus dependency checks' })
  @ApiOkResponse({ description: 'Service and all dependencies are healthy' })
  @ApiServiceUnavailableResponse({ description: 'A dependency is unavailable' })
  async getHealth(): Promise<HealthResponse> {
    return this.healthService.getHealth();
  }

  @Public()
  @Get('live')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Liveness probe: process is running' })
  getLiveness(): { status: 'ok'; timestamp: string } {
    return this.healthService.getLiveness();
  }
}
