import type { Metadata } from 'next';
import Link from 'next/link';

import { InfoPage, InfoSection } from '@/components/content/info-page';
import { BUSINESS, orPending } from '@/content/business';

export const metadata: Metadata = {
  title: 'Contact',
  description: 'How to reach CAELENS about an order or anything else.',
  alternates: { canonical: '/contact' },
};

export default function ContactPage() {
  return (
    <InfoPage image="/images/placeholder/look-3.jpg" eyebrow="Help" title="Contact us" isPolicy>
      <InfoSection title="About an order">
        <p>
          Most questions are answered on your order page. Find it under{' '}
          <Link href="/account/orders" className="text-caelens-gold underline">
            Orders
          </Link>{' '}
          if you have an account, or with your order number on{' '}
          <Link href="/track-order" className="text-caelens-gold underline">
            Track your order
          </Link>
          .
        </p>
      </InfoSection>

      <InfoSection title="Write or call">
        <dl className="space-y-2">
          <div>
            <dt className="text-caelens-muted text-xs">Email</dt>
            <dd className="text-white">
              {BUSINESS.supportEmail ? (
                <a href={`mailto:${BUSINESS.supportEmail}`} className="underline">
                  {BUSINESS.supportEmail}
                </a>
              ) : (
                orPending(null, 'support email')
              )}
            </dd>
          </div>
          <div>
            <dt className="text-caelens-muted text-xs">Phone</dt>
            <dd className="text-white">
              {BUSINESS.supportPhone ? (
                <a
                  href={`tel:${BUSINESS.supportPhone.replace(/[^\d+]/g, '')}`}
                  className="underline"
                >
                  {BUSINESS.supportPhone}
                </a>
              ) : (
                orPending(null, 'support phone')
              )}
            </dd>
          </div>
          <div>
            <dt className="text-caelens-muted text-xs">Hours</dt>
            <dd className="text-white">{orPending(BUSINESS.supportHours, 'support hours')}</dd>
          </div>
        </dl>
        <p>Please include your order number if you have one — it lets us find it straight away.</p>
      </InfoSection>

      {BUSINESS.address && (
        <InfoSection title="Registered address">
          <address className="not-italic">
            {BUSINESS.address.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </address>
        </InfoSection>
      )}
    </InfoPage>
  );
}
