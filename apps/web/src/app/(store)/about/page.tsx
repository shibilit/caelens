import type { Metadata } from 'next';
import Link from 'next/link';

import { InfoPage, InfoSection } from '@/components/content/info-page';

export const metadata: Metadata = {
  title: 'About',
  description: 'CAELENS makes premium everyday menswear.',
  alternates: { canonical: '/about' },
};

/**
 * Deliberately modest. A founding story, a mill or a number of happy
 * customers would all be inventions; this says what the shop is and leaves
 * the rest for the owner to write.
 */
export default function AboutPage() {
  return (
    <InfoPage
      image="/images/placeholder/jacket-4.jpg"
      eyebrow="About"
      title="Premium everyday wear for modern men"
    >
      <InfoSection title="The name">
        <p>
          CAELENS comes from the Latin <em>caelum</em>, the sky or limitless horizon, and{' '}
          <em>lens</em>, perspective and focus. Together they mean framing your own identity without
          limits: clarity in style, with the noise stripped away so your presence stands out.
        </p>
        <p>
          What you wear should reflect how you see the world. We craft clean, everyday essentials
          with quiet confidence — pieces made to move with you, and designed for your story.
        </p>
      </InfoSection>

      <InfoSection title="What we make">
        <p>
          CAELENS makes the pieces a man actually wears: shirts, overshirts, t-shirts, hoodies and
          trousers, cut well and made to last past a season.
        </p>
      </InfoSection>

      <InfoSection title="How we work">
        <p>
          We work with a manufacturing partner in Bengaluru who packs and dispatches every order.
          That keeps us small, and it keeps prices honest.
        </p>
      </InfoSection>

      <InfoSection title="Talk to us">
        <p>
          Questions about an order, a size or anything else —{' '}
          <Link href="/contact" className="text-caelens-gold underline">
            get in touch
          </Link>
          .
        </p>
      </InfoSection>
    </InfoPage>
  );
}
