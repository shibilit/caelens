import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import { ProductForm } from '@/features/admin-catalogue/components/product-form';
import { getAdminCategories, getAdminColors } from '@/features/admin-catalogue/server';

export const metadata: Metadata = { title: 'New product' };
export const dynamic = 'force-dynamic';

export default async function NewProductPage() {
  const [categories, colors] = await Promise.all([getAdminCategories(), getAdminColors()]);

  return (
    <div className="max-w-3xl">
      <Link
        href="/admin/products"
        className="text-caelens-muted inline-flex items-center gap-2 text-sm transition-colors hover:text-white"
      >
        <ArrowLeft className="size-4" />
        Products
      </Link>

      <h1 className="mt-6 text-3xl font-semibold text-white">New product</h1>
      <p className="text-caelens-muted mt-2 text-sm">
        Fill in the details, choose colours and sizes, then add photographs on the next screen.
      </p>

      {categories.length === 0 ? (
        <p className="text-caelens-muted mt-8 text-sm">
          Add a category first, under{' '}
          <Link href="/admin/catalogue" className="text-caelens-gold hover:underline">
            Categories &amp; colours
          </Link>
          .
        </p>
      ) : (
        <div className="mt-10">
          <ProductForm categories={categories} colors={colors.filter((color) => color.isActive)} />
        </div>
      )}
    </div>
  );
}
