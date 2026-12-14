import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

import { Alert } from '@/components/ui/alert';
import { ImageManager } from '@/features/admin-catalogue/components/image-manager';
import { ProductForm } from '@/features/admin-catalogue/components/product-form';
import { StatusControls } from '@/features/admin-catalogue/components/status-controls';
import { VariantsTable } from '@/features/admin-catalogue/components/variants-table';
import {
  getAdminCategories,
  getAdminColors,
  getAdminProduct,
} from '@/features/admin-catalogue/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const product = await getAdminProduct(id);
  return { title: product ? product.name : 'Product' };
}

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const [product, categories, colors] = await Promise.all([
    getAdminProduct(id),
    getAdminCategories(),
    getAdminColors(),
  ]);

  if (!product) notFound();

  return (
    <div className="max-w-5xl space-y-14">
      <div>
        <Link
          href="/admin/products"
          className="text-caelens-muted inline-flex items-center gap-2 text-sm transition-colors hover:text-white"
        >
          <ArrowLeft className="size-4" />
          Products
        </Link>

        <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold text-white">{product.name}</h1>
            <p className="text-caelens-muted mt-1 font-mono text-xs">{product.slug}</p>
          </div>
        </div>

        <div className="mt-6">
          <StatusControls
            productId={product.id}
            slug={product.slug}
            status={product.status}
            hasVariants={product.variants.some((variant) => variant.isActive)}
          />
        </div>
        {/* Published but with nothing on the shelf looks like a fault on the shop. */}
        {product.status === 'PUBLISHED' &&
          !product.variants.some((variant) => variant.isActive && variant.stockQuantity > 0) && (
            <Alert tone="info" className="mt-4">
              This product is on the shop with no stock, so it shows as sold out. Add stock with
              “Adjust” under Sizes and stock.
            </Alert>
          )}
      </div>

      <section>
        <h2 className="mb-6 text-lg font-semibold text-white">Details</h2>
        <ProductForm categories={categories} product={product} />
      </section>

      <VariantsTable
        productId={product.id}
        productName={product.name}
        variants={product.variants}
        colors={colors}
      />

      <ImageManager
        productId={product.id}
        images={product.images}
        colors={[
          ...new Map(product.variants.map((variant) => [variant.color.id, variant.color])).values(),
        ]}
      />
    </div>
  );
}
