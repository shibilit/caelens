import { Module } from '@nestjs/common';

import { AdminCatalogueController } from './admin-catalogue.controller';
import { CatalogueController } from './catalogue.controller';
import { ProductsService } from './products.service';
import { StockAlertsService } from './stock-alerts.service';
import { TaxonomyService } from './taxonomy.service';
import { VariantsService } from './variants.service';

@Module({
  controllers: [CatalogueController, AdminCatalogueController],
  providers: [ProductsService, StockAlertsService, TaxonomyService, VariantsService],
  exports: [ProductsService, TaxonomyService, VariantsService],
})
export class CatalogueModule {}
