import type { Metadata } from 'next';

import { TaxonomyManager } from '@/features/admin-catalogue/components/taxonomy-manager';
import { getAdminCategories, getAdminColors } from '@/features/admin-catalogue/server';

export const metadata: Metadata = { title: 'Categories & colours' };
export const dynamic = 'force-dynamic';

export default async function AdminTaxonomyPage() {
  const [categories, colors] = await Promise.all([getAdminCategories(), getAdminColors()]);

  return (
    <div className="max-w-4xl">
      <h1 className="text-3xl font-semibold text-white">Categories &amp; colours</h1>
      <p className="text-caelens-cream/55 mt-2 max-w-2xl text-sm">
        The two lists the catalogue hangs off. Neither can be deleted while a product or variant
        still uses it.
      </p>

      <div className="mt-12">
        <TaxonomyManager categories={categories} colors={colors} />
      </div>
    </div>
  );
}
