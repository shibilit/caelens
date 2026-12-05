import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResult } from '@caelens/shared';

import { Public } from '../common/decorators/public.decorator';
import { CategoryDto, ColorDto, ProductQueryDto } from './dto/catalogue.dto';
import { ProductsService, type ProductCard, type ProductDetail } from './products.service';
import { TaxonomyService } from './taxonomy.service';

/**
 * The storefront's read-only view of the catalogue.
 *
 * Every route is public and every one returns published products only. Stock
 * is exposed as a boolean, never a count: how many are left is the business's
 * information, not the shopper's.
 */
@ApiTags('catalogue')
@Controller()
@Public()
export class CatalogueController {
  constructor(
    private readonly products: ProductsService,
    private readonly taxonomy: TaxonomyService,
  ) {}

  @Get('categories')
  @ApiOperation({ summary: 'Active categories, in navigation order' })
  @ApiOkResponse({ type: [CategoryDto] })
  async categories(): Promise<CategoryDto[]> {
    return this.taxonomy.listCategories(true);
  }

  @Get('colors')
  @ApiOperation({ summary: 'Active colours, for swatches and filters' })
  @ApiOkResponse({ type: [ColorDto] })
  async colors(): Promise<ColorDto[]> {
    return this.taxonomy.listColors(true);
  }

  @Get('products')
  @ApiOperation({ summary: 'Search and filter published products' })
  async list(@Query() query: ProductQueryDto): Promise<PaginatedResult<ProductCard>> {
    return this.products.search(query);
  }

  /**
   * Declared before `products/:slug` on purpose: Nest matches routes in the
   * order they are declared, so a dynamic segment would otherwise swallow
   * "filters" and look for a product with that slug.
   */
  /**
   * Declared before `products/:slug`, which would otherwise take
   * "best-sellers" for a product's slug.
   */
  @Get('products/best-sellers')
  @ApiOperation({ summary: 'Published products that have sold most over the last 90 days' })
  async bestSellers(): Promise<ProductCard[]> {
    return this.products.bestSellers(4, 90);
  }

  @Get('products/filters')
  @ApiOperation({ summary: 'Sizes, colours and the price range available to filter by' })
  async filters(@Query('category') category?: string) {
    return this.products.filterOptions(category);
  }

  @Get('products/:slug')
  @ApiOperation({ summary: 'One published product, with its variants and images' })
  async detail(@Param('slug') slug: string): Promise<ProductDetail> {
    return this.products.findBySlug(slug);
  }

  @Get('products/:slug/related')
  @ApiOperation({ summary: 'Other products from the same category' })
  async related(@Param('slug') slug: string): Promise<ProductCard[]> {
    return this.products.related(slug);
  }

  @Get('collections/:slug')
  @ApiOperation({ summary: 'A category and its products' })
  async collection(
    @Param('slug') slug: string,
    @Query() query: ProductQueryDto,
  ): Promise<{ category: CategoryDto; products: PaginatedResult<ProductCard> }> {
    const categories = await this.taxonomy.listCategories(true);
    const category = categories.find((candidate) => candidate.slug === slug);

    if (!category) throw new NotFoundException('Collection not found');

    const products = await this.products.search({ ...query, category: slug });

    return { category, products };
  }
}
