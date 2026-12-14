import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProductStatus } from '@caelens/database';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsHexColor,
  IsIn,
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

/** Lower-case, hyphenated, no leading or trailing hyphen. */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Multipart form fields arrive as strings; accept the usual spellings. */
const toBoolean = ({ value }: { value: unknown }): unknown => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return ['true', '1', 'on', 'yes'].includes(value.toLowerCase());
  return value;
};

/** Splits `a,b,c` from a query string into a trimmed array. */
const csv = ({ value }: { value: unknown }): string[] | undefined => {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value !== 'string') return undefined;
  const parts = value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : undefined;
};

export const PRODUCT_SORTS = ['newest', 'price-asc', 'price-desc', 'name'] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

// ---------------------------------------------------------------------------
// Public queries
// ---------------------------------------------------------------------------

export class ProductQueryDto {
  @ApiPropertyOptional({ description: 'Category slug.' })
  @IsOptional()
  @IsString()
  @Matches(SLUG)
  category?: string;

  @ApiPropertyOptional({ description: 'Comma-separated colour slugs.' })
  @IsOptional()
  @Transform(csv)
  @IsArray()
  @IsString({ each: true })
  colors?: string[];

  @ApiPropertyOptional({ description: 'Comma-separated sizes.' })
  @IsOptional()
  @Transform(csv)
  @IsArray()
  @IsString({ each: true })
  sizes?: string[];

  @ApiPropertyOptional({ description: 'Minimum price in paise.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional({ description: 'Maximum price in paise.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional({ description: 'Free-text search over name and description.' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @ApiPropertyOptional({ enum: PRODUCT_SORTS, default: 'newest' })
  @IsOptional()
  @IsIn(PRODUCT_SORTS)
  sort?: ProductSort;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 24, maximum: 60 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  pageSize?: number;

  @ApiPropertyOptional({ description: 'Only products marked featured.' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  featured?: boolean;
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export class UpsertCategoryDto {
  @ApiProperty()
  @IsString()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ description: 'Derived from the name when omitted.' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  @Matches(SLUG, { message: 'Slug must be lower-case words separated by hyphens' })
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  position?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CategoryDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ nullable: true }) description!: string | null;
  @ApiProperty() position!: number;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ description: 'Published products in this category.' })
  productCount!: number;
}

// ---------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------

export class UpsertColorDto {
  @ApiProperty()
  @IsString()
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(90)
  @Matches(SLUG)
  slug?: string;

  @ApiProperty({ example: '#d3b194' })
  @IsHexColor({ message: 'Use a hex colour such as #d3b194' })
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'Use the six-digit form, such as #d3b194' })
  hexCode!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  position?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ColorDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() hexCode!: string;
  @ApiProperty() position!: number;
  @ApiProperty() isActive!: boolean;
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export class UpsertProductDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional({ description: 'Derived from the name when omitted.' })
  @IsOptional()
  @IsString()
  @MaxLength(220)
  @Matches(SLUG, { message: 'Slug must be lower-case words separated by hyphens' })
  slug?: string;

  @ApiProperty()
  @IsString()
  @MaxLength(8000)
  description!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  shortDescription?: string;

  @ApiProperty()
  @IsUUID()
  categoryId!: string;

  @ApiProperty({ description: 'Price in paise.' })
  @Type(() => Number)
  @IsInt()
  // Zero is a slip of the keyboard, not a price.
  @Min(100)
  basePrice!: number;

  @ApiPropertyOptional({ description: 'Was-price in paise. Must exceed basePrice.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  compareAtPrice?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  material?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  careInstructions?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @ApiPropertyOptional({ enum: ProductStatus })
  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;
}

// ---------------------------------------------------------------------------
// Variants
/** A colour and size made along with its product, with what is on the shelf. */
export class NewVariantDto {
  @ApiProperty()
  @IsUUID()
  colorId!: string;

  @ApiProperty({ example: 'M' })
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  size!: string;

  @ApiProperty({ description: 'Pieces in stock to begin with.' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  stock!: number;
}

export class CreateProductDto extends UpsertProductDto {
  @ApiPropertyOptional({ type: [NewVariantDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(120)
  @ValidateNested({ each: true })
  @Type(() => NewVariantDto)
  variants?: NewVariantDto[];
}

// ---------------------------------------------------------------------------

export class UpsertVariantDto {
  @ApiProperty({ example: 'CAE-SHO-SAN-M' })
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Z0-9][A-Z0-9-]*$/, {
    message: 'SKU must be upper-case letters, digits and hyphens',
  })
  sku!: string;

  @ApiProperty({ example: 'M' })
  @IsString()
  @MaxLength(20)
  size!: string;

  @ApiProperty()
  @IsUUID()
  colorId!: string;

  @ApiPropertyOptional({ description: 'Overrides the product price, in paise.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  price?: number | null;

  @ApiPropertyOptional({ default: 3 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  lowStockThreshold?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  position?: number;
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

export class CreateProductImageDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  altText?: string;

  @ApiPropertyOptional({ description: 'Tie the shot to one colourway.' })
  @IsOptional()
  @IsUUID()
  colorId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  isPrimary?: boolean;
}

export class UpdateProductImageDto {
  @ApiPropertyOptional({ nullable: true, description: 'Null ties it to no colour.' })
  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @IsUUID()
  colorId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  altText?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  position?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class StockAlertDto {
  @ApiProperty()
  @IsUUID()
  variantId!: string;

  @ApiProperty({ description: 'Where to say it is back.' })
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(320)
  email!: string;
}
