import type { Metadata } from 'next';

const title = 'CAELENS — Coming soon';

export const metadata: Metadata = {
  title: { absolute: title },
  openGraph: { title },
};

/**
 * What every visitor sees before the shop opens. proxy.ts serves it at `/`
 * while COMING_SOON is `true`, outside the storefront layout, so there is no
 * header, bag or footer leading into a shop that is not ready.
 */
export default function ComingSoonPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <h1 className="pl-[0.18em] text-4xl font-semibold tracking-[0.18em] sm:text-6xl">CAELENS</h1>
      <span aria-hidden className="bg-caelens-gold my-6 h-px w-16" />
      <p className="text-caelens-gold pl-[0.38em] text-xs tracking-[0.38em] uppercase sm:text-sm">
        Coming soon
      </p>
    </main>
  );
}
