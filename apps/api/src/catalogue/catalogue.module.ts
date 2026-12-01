import { Module } from '@nestjs/common';

import { AdminCatalogueController } from './admin-catalogue.controller';
import { CatalogueController } from './catalogue.controller';
import { ProductsService } from './products.service';
import { TaxonomyService } from './taxonomy.service';
import { VariantsService } from './variants.service';

@Module({
  controllers: [CatalogueController, AdminCatalogueController],
  providers: [ProductsService, TaxonomyService, VariantsService],
  exports: [ProductsService, TaxonomyService, VariantsService],
})
export class CatalogueModule {}
