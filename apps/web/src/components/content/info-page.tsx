import Image from 'next/image';
import type { ReactNode } from 'react';

import { missingBusinessDetails } from '@/content/business';

/**
 * The frame every information and policy page shares.
 *
 * `isPolicy` turns on the draft notice: a page that makes legal promises is
 * marked as a draft, visibly, for as long as the business details it depends
 * on are missing. Better a customer sees "draft" than reads a policy that
 * names nobody responsible for it.
 */
export function InfoPage({
  eyebrow,
  title,
  lastUpdated,
  isPolicy = false,
  image,
  children,
}: {
  /** A decorative photograph above the text. */
  image?: string;
  eyebrow: string;
  title: string;
  /** ISO date. Shown on policies, which customers are entitled to date. */
  lastUpdated?: string;
  isPolicy?: boolean;
  children: ReactNode;
}) {
  const missing = isPolicy ? missingBusinessDetails() : [];

  return (
    <main className="mx-auto min-h-dvh w-full max-w-3xl px-6 pt-[calc(var(--header-h)+3rem)] pb-24">
      <p className="eyebrow text-caelens-muted">{eyebrow}</p>
      <h1 className="mt-4 text-4xl text-white lg:text-5xl">{title}</h1>

      {lastUpdated && (
        <p className="text-caelens-muted mt-3 text-xs">
          Last updated{' '}
          {new Date(lastUpdated).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </p>
      )}

      {missing.length > 0 && (
        <div
          role="note"
          className="mt-8 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100"
        >
          <strong className="block">Draft.</strong>
          This page describes how the shop works, but is not final until the business details it
          depends on are confirmed: {missing.join(', ')}.
        </div>
      )}

      {image && (
        <div className="bg-caelens-surface relative mt-10 aspect-[4/3] overflow-hidden">
          <Image
            src={image}
            alt=""
            fill
            priority
            sizes="(max-width: 768px) 100vw, 768px"
            className="object-cover object-[50%_20%]"
          />
        </div>
      )}

      <div className="prose-caelens mt-10 space-y-6 text-[15px] leading-relaxed">{children}</div>
    </main>
  );
}

/** A titled section inside an information page. */
export function InfoSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-medium text-white">{title}</h2>
      <div className="text-caelens-muted space-y-3">{children}</div>
    </section>
  );
}
