import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { InventoryReason, ProductStatus, UserRole } from '@caelens/database';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import type { Request } from 'express';

import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import {
  CreateProductImageDto,
  UpdateProductImageDto,
  UpsertCategoryDto,
  UpsertColorDto,
  CreateProductDto,
  UpsertProductDto,
  UpsertVariantDto,
} from './dto/catalogue.dto';
import { ProductsService } from './products.service';
import { TaxonomyService } from './taxonomy.service';
import { VariantsService } from './variants.service';

export class AdjustStockDto {
  @Type(() => Number)
  @IsInt()
  delta!: number;

  @IsEnum(InventoryReason)
  reason!: InventoryReason;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  note?: string;
}

export class SetStatusDto {
  @IsEnum(ProductStatus)
  status!: ProductStatus;
}

export class AdminProductQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pageSize?: number;
}

/**
 * Catalogue management. Staff and administrators only; the guard is on the
 * class, so a route added here is protected by default.
 */
@ApiTags('admin/catalogue')
@Controller('admin/catalogue')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class AdminCatalogueController {
  constructor(
    private readonly products: ProductsService,
    private readonly taxonomy: TaxonomyService,
    private readonly variants: VariantsService,
  ) {}

  // --- Categories ----------------------------------------------------------

  @Get('categories')
  @ApiOperation({ summary: 'Every category, active or not' })
  async listCategories() {
    return this.taxonomy.listCategories(false);
  }

  @Post('categories')
  @ApiOperation({ summary: 'Create a category' })
  async createCategory(
    @Body() dto: UpsertCategoryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.taxonomy.createCategory(dto, actorFrom(user, request));
  }

  @Patch('categories/:id')
  @ApiOperation({ summary: 'Update a category' })
  async updateCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpsertCategoryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.taxonomy.updateCategory(id, dto, actorFrom(user, request));
  }

  @Delete('categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an empty category' })
  async deleteCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    await this.taxonomy.deleteCategory(id, actorFrom(user, request));
  }

  // --- Colours -------------------------------------------------------------

  @Get('colors')
  @ApiOperation({ summary: 'Every colour, active or not' })
  async listColors() {
    return this.taxonomy.listColors(false);
  }

  @Post('colors')
  @ApiOperation({ summary: 'Add a colour to the palette' })
  async createColor(
    @Body() dto: UpsertColorDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.taxonomy.createColor(dto, actorFrom(user, request));
  }

  @Patch('colors/:id')
  @ApiOperation({ summary: 'Update a colour' })
  async updateColor(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpsertColorDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.taxonomy.updateColor(id, dto, actorFrom(user, request));
  }

  @Delete('colors/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an unused colour' })
  async deleteColor(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    await this.taxonomy.deleteColor(id, actorFrom(user, request));
  }

  // --- Products ------------------------------------------------------------

  @Get('products')
  @ApiOperation({ summary: 'Search the catalogue, including drafts' })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'status', required: false, enum: ProductStatus })
  async listProducts(@Query() query: AdminProductQueryDto) {
    return this.products.listForAdmin(query);
  }

  @Post('products')
  @ApiOperation({ summary: 'Create a product' })
  async createProduct(
    @Body() dto: CreateProductDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.products.create(dto, actorFrom(user, request));
  }

  @Get('products/:id')
  @ApiOperation({ summary: 'One product with its variants and images' })
  async getProduct(@Param('id', ParseUUIDPipe) id: string) {
    return this.products.findForAdmin(id);
  }

  @Patch('products/:id')
  @ApiOperation({ summary: 'Update a product' })
  async updateProduct(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpsertProductDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.products.update(id, dto, actorFrom(user, request));
  }

  @Post('products/:id/status')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Publish, unpublish or archive' })
  async setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetStatusDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    await this.products.setStatus(id, dto.status, actorFrom(user, request));
  }

  // --- Variants ------------------------------------------------------------

  @Post('products/:id/variants')
  @ApiOperation({ summary: 'Add a size and colour' })
  async createVariant(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpsertVariantDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.variants.create(id, dto, actorFrom(user, request));
  }

  @Patch('variants/:id')
  @ApiOperation({ summary: 'Update a variant' })
  async updateVariant(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpsertVariantDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.variants.update(id, dto, actorFrom(user, request));
  }

  @Delete('variants/:id')
  @ApiOperation({ summary: 'Remove a variant, or deactivate it if it has history' })
  async deleteVariant(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.variants.remove(id, actorFrom(user, request));
  }

  // --- Stock ---------------------------------------------------------------

  @Post('variants/:id/stock')
  @ApiOperation({ summary: 'Add or remove stock, with a reason' })
  async adjustStock(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdjustStockDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.variants.adjustStock(id, dto, actorFrom(user, request));
  }

  @Get('variants/:id/movements')
  @ApiOperation({ summary: 'Why this variant holds the stock it does' })
  async movements(@Param('id', ParseUUIDPipe) id: string) {
    return this.variants.movements(id);
  }

  @Get('inventory/low-stock')
  @ApiOperation({ summary: 'Variants at or below their threshold' })
  async lowStock() {
    return this.variants.lowStock();
  }

  // --- Images --------------------------------------------------------------

  @Post('products/:id/images')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: CreateProductImageDto })
  @ApiOperation({ summary: 'Upload a product photograph' })
  @UseInterceptors(FileInterceptor('file'))
  async addImage(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: CreateProductImageDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    if (!file?.buffer) throw new BadRequestException('Choose an image to upload');

    return this.variants.addImage(id, file.buffer, dto, actorFrom(user, request));
  }

  @Patch('images/:id')
  @ApiOperation({ summary: 'Reorder an image, retitle it, or make it the main one' })
  async updateImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductImageDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.variants.updateImage(id, dto, actorFrom(user, request));
  }

  @Delete('images/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a product photograph' })
  async deleteImage(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    await this.variants.removeImage(id, actorFrom(user, request));
  }
}

function actorFrom(user: AuthenticatedUser, request: Request) {
  return { actorId: user.id, ipAddress: request.ip ?? null };
}
