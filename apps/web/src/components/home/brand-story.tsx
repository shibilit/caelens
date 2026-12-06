import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

/**
 * Who CAELENS is, in the About page's own words.
 *
 * Kept to what is true today — what the shop makes and how it works. A
 * founding story or a customer count would be invented; the owner can add
 * one to /about and this can grow with it.
 */
export function BrandStory() {
  return (
    <section
      aria-labelledby="brand-story-heading"
      className="theme-dark bg-caelens-bg text-caelens-cream relative z-10 py-24 lg:py-32"
    >
      <div className="mx-auto grid w-full max-w-[1600px] gap-12 px-6 lg:grid-cols-[1fr_1.2fr] lg:gap-20 lg:px-20">
        <div>
          <p className="text-caelens-gold text-[11px] tracking-[0.38em] uppercase">
            The CAELENS way
          </p>
          <h2
            id="brand-story-heading"
            className="mt-5 text-4xl font-semibold tracking-tight text-white lg:text-5xl"
          >
            Made to be worn often.
          </h2>
        </div>

        <div className="space-y-8">
          <div>
            <h3 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">The name</h3>
            <p className="text-caelens-cream/75 mt-3 text-lg leading-relaxed">
              From the Latin <em>caelum</em>, the sky or limitless horizon, and <em>lens</em>,
              perspective and focus. CAELENS is about framing your identity without limits — clarity
              in style, with the noise stripped away so your presence stands out.
            </p>
          </div>

          <div>
            <h3 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">What we make</h3>
            <p className="text-caelens-cream/75 mt-3 text-lg leading-relaxed">
              The pieces a man actually wears — shirts, overshirts, t-shirts, hoodies and trousers —
              cut well and made to last past a season.
            </p>
          </div>

          <div>
            <h3 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">How we work</h3>
            <p className="text-caelens-cream/75 mt-3 text-lg leading-relaxed">
              A manufacturing partner in Bengaluru packs and dispatches every order. That keeps us
              small, and it keeps prices honest.
            </p>
          </div>

          <Link
            href="/about"
            className="group text-caelens-cream inline-flex items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
          >
            About CAELENS
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
      </div>
    </section>
  );
}
