import { Module } from '@nestjs/common';

import { CatalogueModule } from '../catalogue/catalogue.module';
import { AdminOverviewController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [CatalogueModule],
  controllers: [AdminOverviewController],
  providers: [ReportsService],
})
export class ReportsModule {}
