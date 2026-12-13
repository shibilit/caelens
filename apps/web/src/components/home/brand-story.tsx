import Link from 'next/link';

import { Reveal } from '@/components/motion/reveal';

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
      className="border-caelens-line border-t px-5 py-24 lg:px-12 lg:py-40"
    >
      <Reveal className="mx-auto max-w-4xl text-center">
        <p className="eyebrow text-caelens-muted">The CAELENS way</p>
        <h2 id="brand-story-heading" className="mt-6 text-4xl leading-[1.1] lg:text-7xl">
          Made to be worn often.
        </h2>
      </Reveal>

      <Reveal variant="stagger" className="mx-auto mt-16 max-w-6xl lg:mt-24">
        <div className="grid gap-12 md:grid-cols-3">
          <div>
            <h3 className="eyebrow">The name</h3>
            <p className="text-caelens-muted mt-4 text-sm leading-7">
              From the Latin <em>caelum</em>, the sky or limitless horizon, and <em>lens</em>,
              perspective and focus. CAELENS is about framing your identity without limits — clarity
              in style, with the noise stripped away so your presence stands out.
            </p>
          </div>

          <div>
            <h3 className="eyebrow">What we make</h3>
            <p className="text-caelens-muted mt-4 text-sm leading-7">
              The pieces a man actually wears — shirts, overshirts, t-shirts, hoodies and trousers —
              cut well and made to last past a season.
            </p>
          </div>

          <div>
            <h3 className="eyebrow">How we work</h3>
            <p className="text-caelens-muted mt-4 text-sm leading-7">
              A manufacturing partner in Bengaluru packs and dispatches every order. That keeps us
              small, and it keeps prices honest.
            </p>
          </div>
        </div>
      </Reveal>

      <p className="mt-16 text-center">
        <Link href="/about" className="eyebrow link-rule">
          About CAELENS
        </Link>
      </p>
    </section>
  );
}
