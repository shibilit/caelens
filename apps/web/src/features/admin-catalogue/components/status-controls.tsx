'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { adminFetch } from '@/features/admin-catalogue/client';
import type { ProductStatus } from '@/features/catalogue/types';
import { cn } from '@/lib/utils';

const STATUS_STYLES: Record<ProductStatus, string> = {
  PUBLISHED: 'bg-emerald-400/15 text-emerald-300',
  DRAFT: 'bg-white/10 text-caelens-cream/70',
  ARCHIVED: 'bg-amber-400/15 text-amber-300',
};

export function StatusControls({
  productId,
  slug,
  status,
  hasVariants,
}: {
  productId: string;
  slug: string;
  status: ProductStatus;
  hasVariants: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function setStatus(next: ProductStatus) {
    setError(null);
    setPending(true);

    try {
      await adminFetch(`/admin/catalogue/products/${productId}/status`, {
        method: 'POST',
        json: { status: next },
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the status.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      {error && <Alert tone="error">{error}</Alert>}

      <div className="flex flex-wrap items-center gap-3">
        <span
          className={cn('rounded-pill px-3 py-1 text-[11px] font-medium', STATUS_STYLES[status])}
        >
          {status}
        </span>

        {status !== 'PUBLISHED' && (
          <Button
            size="sm"
            disabled={pending || !hasVariants}
            onClick={() => setStatus('PUBLISHED')}
            title={hasVariants ? undefined : 'Add a size first'}
          >
            Publish
          </Button>
        )}

        {status === 'PUBLISHED' && (
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => setStatus('DRAFT')}
            >
              Unpublish
            </Button>
            <Link
              href={`/products/${slug}`}
              target="_blank"
              rel="noreferrer"
              className="text-caelens-cream/60 inline-flex items-center gap-1.5 text-sm transition-colors hover:text-white"
            >
              View on the storefront
              <ExternalLink className="size-3.5" />
            </Link>
          </>
        )}

        {status !== 'ARCHIVED' && (
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              if (window.confirm('Archive this product? It disappears from the storefront.')) {
                void setStatus('ARCHIVED');
              }
            }}
          >
            Archive
          </Button>
        )}
      </div>

      {!hasVariants && status !== 'PUBLISHED' && (
        <p className="text-caelens-cream/45 text-xs">Add at least one size before publishing.</p>
      )}
    </div>
  );
}
