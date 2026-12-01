import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';

import { getLowStock } from '@/features/admin-catalogue/server';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Inventory' };
export const dynamic = 'force-dynamic';

export default async function AdminInventoryPage() {
  const lowStock = await getLowStock();
  const outOfStock = lowStock.filter((row) => row.stockQuantity === 0);

  return (
    <div className="max-w-5xl">
      <h1 className="text-3xl font-semibold text-white">Inventory</h1>
      <p className="text-caelens-cream/55 mt-2 max-w-2xl text-sm">
        Sizes at or below their low-stock threshold. Adjust stock from the product they belong to,
        so the change is recorded against a reason.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <article className="bg-caelens-surface/50 rounded-2xl border border-white/10 p-6">
          <p className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Out of stock</p>
          <p className="mt-3 text-3xl font-semibold text-white">{outOfStock.length}</p>
        </article>
        <article className="bg-caelens-surface/50 rounded-2xl border border-white/10 p-6">
          <p className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Running low</p>
          <p className="mt-3 text-3xl font-semibold text-white">
            {lowStock.length - outOfStock.length}
          </p>
        </article>
      </div>

      {lowStock.length === 0 ? (
        <p className="text-caelens-cream/50 mt-12 text-sm">Everything is above its threshold.</p>
      ) : (
        <div className="mt-10 overflow-x-auto">
          <table className="w-full min-w-3xl border-collapse text-left text-sm">
            <thead>
              <tr className="text-caelens-cream/45 border-b border-white/10 text-xs tracking-wider uppercase">
                <th scope="col" className="py-3 pr-4 font-medium">
                  Product
                </th>
                <th scope="col" className="py-3 pr-4 font-medium">
                  SKU
                </th>
                <th scope="col" className="py-3 pr-4 font-medium">
                  Size
                </th>
                <th scope="col" className="py-3 pr-4 font-medium">
                  Colour
                </th>
                <th scope="col" className="py-3 font-medium">
                  Stock
                </th>
              </tr>
            </thead>
            <tbody>
              {lowStock.map((row) => (
                <tr key={row.id} className="border-b border-white/5 last:border-b-0">
                  <td className="py-3 pr-4">
                    <Link
                      href={`/admin/products/${row.productId}`}
                      className="text-white hover:underline"
                    >
                      {row.productName}
                    </Link>
                  </td>
                  <td className="text-caelens-cream/60 py-3 pr-4 font-mono text-xs">{row.sku}</td>
                  <td className="text-caelens-cream/70 py-3 pr-4">{row.size}</td>
                  <td className="text-caelens-cream/70 py-3 pr-4">{row.colorName}</td>
                  <td
                    className={cn(
                      'flex items-center gap-2 py-3',
                      row.stockQuantity === 0 ? 'text-red-300' : 'text-amber-300',
                    )}
                  >
                    {row.stockQuantity === 0 && <AlertTriangle className="size-3.5" aria-hidden />}
                    {row.stockQuantity} / {row.lowStockThreshold}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
