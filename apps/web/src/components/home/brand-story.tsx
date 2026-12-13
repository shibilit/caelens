import Image from 'next/image';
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
      <div className="mx-auto grid w-full max-w-[1600px] gap-12 lg:grid-cols-2 lg:items-center lg:gap-24">
        <Reveal variant="image">
          <div className="bg-caelens-surface relative aspect-[4/5] overflow-hidden">
            <Image
              src="/images/demo/editorial-2.jpg"
              alt=""
              fill
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover object-top"
            />
          </div>
        </Reveal>

        <Reveal>
          <p className="eyebrow text-caelens-muted">The CAELENS way</p>
          <h2 id="brand-story-heading" className="mt-5 text-4xl leading-[1.1] lg:text-6xl">
            Made to be worn often.
          </h2>

          <div className="mt-10 space-y-8">
            <div>
              <h3 className="eyebrow">The name</h3>
              <p className="text-caelens-muted mt-3 text-sm leading-7">
                From the Latin <em>caelum</em>, the sky or limitless horizon, and <em>lens</em>,
                perspective and focus. CAELENS is about framing your identity without limits —
                clarity in style, with the noise stripped away so your presence stands out.
              </p>
            </div>

            <div>
              <h3 className="eyebrow">What we make</h3>
              <p className="text-caelens-muted mt-3 text-sm leading-7">
                The pieces a man actually wears — shirts, overshirts, t-shirts, hoodies and trousers
                — cut well and made to last past a season.
              </p>
            </div>

            <div>
              <h3 className="eyebrow">How we work</h3>
              <p className="text-caelens-muted mt-3 text-sm leading-7">
                A manufacturing partner in Bengaluru packs and dispatches every order. That keeps us
                small, and it keeps prices honest.
              </p>
            </div>
          </div>

          <p className="mt-10">
            <Link href="/about" className="eyebrow link-rule">
              About CAELENS
            </Link>
          </p>
        </Reveal>
      </div>
    </section>
  );
}
