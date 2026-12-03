import type { Metadata } from 'next';
import Link from 'next/link';
import { RETURN_WINDOW_DAYS } from '@caelens/shared';

import { InfoPage, InfoSection } from '@/components/content/info-page';
import { BUSINESS, orPending } from '@/content/business';

export const metadata: Metadata = {
  title: 'Return policy',
  description: `How to return a CAELENS order within ${RETURN_WINDOW_DAYS} days of delivery, and how refunds work.`,
  alternates: { canonical: '/return-policy' },
};

/**
 * Written from what the returns workflow actually does, step for step: a
 * return is requested, agreed, sent back, inspected, and only then refunded.
 * The window is the same constant the API enforces.
 */
export default function ReturnPolicyPage() {
  return (
    <InfoPage eyebrow="Help" title="Return policy" lastUpdated="2026-12-03" isPolicy>
      <InfoSection title="The short version">
        <p>
          You can ask to return anything within {RETURN_WINDOW_DAYS} days of it being delivered.
          Once it is back with us and we have checked it, we refund you.
        </p>
      </InfoSection>

      <InfoSection title="What can be returned">
        <p>
          Items that are unworn, unwashed and in the condition they arrived in, with their tags. We
          cannot accept items that have been worn, washed or altered, except where the item was
          faulty or not what you ordered.
        </p>
      </InfoSection>

      <InfoSection title="How to return something">
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Signed in? Open the order under{' '}
            <Link href="/account/orders" className="text-caelens-gold underline">
              Orders
            </Link>{' '}
            and choose <em>Request a return</em>. Checked out as a guest? Email{' '}
            {orPending(BUSINESS.supportEmail, 'support email')} with your order number.
          </li>
          <li>
            We review the request and let you know whether it is approved, usually within two
            working days.
          </li>
          <li>Once approved, we tell you how and where to send the items back.</li>
          <li>When they arrive we check their condition.</li>
          <li>We then issue your refund.</li>
        </ol>
      </InfoSection>

      <InfoSection title="Refunds">
        <p>
          An order paid online is refunded to the original payment method. Your bank may take a
          further 5–7 working days to show it. A cash-on-delivery order is refunded by bank
          transfer; we will ask you for the details.
        </p>
        <p>
          We refund the price of the items returned. Delivery charges are refunded only when the
          item was faulty or was not what you ordered.
        </p>
      </InfoSection>

      <InfoSection title="Faulty or wrong items">
        <p>
          If something arrives damaged or is not what you ordered, tell us within{' '}
          {RETURN_WINDOW_DAYS} days with a photo. We cover the cost of sending it back and refund
          the full amount, including delivery.
        </p>
      </InfoSection>

      <InfoSection title="Exchanges">
        <p>
          The quickest way to a different size or colour is to return the item for a refund and
          place a new order — that way the new one is not held up waiting for the return.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
