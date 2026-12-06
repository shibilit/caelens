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
      className="bg-caelens-light text-caelens-ink relative z-10 py-24"
    >
      <div className="mx-auto grid w-full max-w-[1600px] gap-8 px-6 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:gap-20 lg:px-20">
        <div>
          <h2 id="newsletter-heading" className="text-4xl font-semibold tracking-tight lg:text-5xl">
            New pieces, by email.
          </h2>
          <p className="text-caelens-ink/60 mt-4 max-w-md text-sm">
            Word of new arrivals and offers, when there is something to say.
          </p>
        </div>

        <div className="max-w-xl">
          <NewsletterSignup />
          <p className="text-caelens-ink/50 mt-4 text-xs">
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
