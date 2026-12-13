import Link from 'next/link';

import { NewsletterSignup } from '@/features/newsletter/components/signup-form';

/**
 * The newsletter sign-up (PRD §4.1, last section before the footer).
 *
 * Says plainly what happens: a link is emailed first, nobody is added until
 * they follow it, and leaving is one click. No promise about how often or
 * what — nothing here is a campaign yet.
 */
export function NewsletterSection() {
  return (
    <section
      id="newsletter"
      aria-labelledby="newsletter-heading"
      className="border-caelens-line border-t px-5 py-24 text-center"
    >
      <div className="mx-auto w-full max-w-xl">
        <div>
          <h2 id="newsletter-heading" className="text-3xl lg:text-4xl">
            New pieces, by email.
          </h2>
          <p className="text-caelens-muted mt-4 text-sm">
            Word of new arrivals and offers, when there is something to say.
          </p>
        </div>

        <div className="mt-10">
          <NewsletterSignup />
          <p className="text-caelens-muted mt-4 text-xs">
            We email a link to confirm it is you, and nothing is sent until you follow it.
            Unsubscribe in one click, any time. See our{' '}
            <Link href="/privacy-policy" className="underline underline-offset-4">
              privacy policy
            </Link>
            .
          </p>
        </div>
      </div>
    </section>
  );
}
