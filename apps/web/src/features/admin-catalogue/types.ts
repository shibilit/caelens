import type { ProductStatus } from '@/features/catalogue/types';

export interface AdminProductRow {
  id: string;
  name: string;
  slug: string;
  status: ProductStatus;
  /** Paise. */
  basePrice: number;
  isFeatured: boolean;
  category: { name: string; slug: string };
  variantCount: number;
  totalStock: number;
  primaryImageUrl: string | null;
  updatedAt: string;
}

export interface AdminVariant {
  id: string;
  sku: string;
  size: string;
  /** Paise. */
  price: number;
  inStock: boolean;
  /** The real count. The storefront sees it only once few are left. */
  stockQuantity: number;
  /** People who asked to be told when it is back. */
  waiting: number;
  lowStockThreshold: number;
  isActive: boolean;
  color: { id: string; name: string; slug: string; hexCode: string };
}

export interface AdminProductImage {
  id: string;
  url: string;
  altText: string;
  position: number;
  isPrimary: boolean;
  colorSlug: string | null;
}

export interface AdminProductDetail {
  id: string;
  name: string;
  slug: string;
  description: string;
  shortDescription: string | null;
  status: ProductStatus;
  category: { name: string; slug: string };
  /** Paise. */
  price: number;
  compareAtPrice: number | null;
  material: string | null;
  careInstructions: string | null;
  isFeatured: boolean;
  images: AdminProductImage[];
  variants: AdminVariant[];
}

export interface LowStockRow {
  id: string;
  sku: string;
  size: string;
  stockQuantity: number;
  lowStockThreshold: number;
  productId: string;
  productName: string;
  colorName: string;
}

export interface InventoryMovementRow {
  id: string;
  delta: number;
  balance: number;
  reason: string;
  note: string | null;
  createdAt: string;
}

export const INVENTORY_REASONS = [
  { value: 'RECEIPT', label: 'Stock received' },
  { value: 'ADJUSTMENT', label: 'Stock take adjustment' },
  { value: 'RETURN', label: 'Customer return' },
  { value: 'DAMAGE', label: 'Damaged or written off' },
  { value: 'CORRECTION', label: 'Correcting an earlier entry' },
] as const;
