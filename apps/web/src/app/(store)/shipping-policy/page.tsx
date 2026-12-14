import type { Metadata } from 'next';
import Link from 'next/link';
import { formatPaise, PREPAID_HOLD_MINUTES } from '@caelens/shared';

import { InfoPage, InfoSection } from '@/components/content/info-page';
import { getServerApiUrl } from '@/lib/env';

export const metadata: Metadata = {
  title: 'Shipping policy',
  description: 'Where CAELENS delivers, what it costs, how long it takes, and cash on delivery.',
  alternates: { canonical: '/shipping-policy' },
};

/** Charges change rarely; an hour of staleness is fine for a policy page. */
export const revalidate = 3600;

interface Zone {
  name: string;
  feePaise: number;
  freeAbovePaise: number | null;
  codAvailable: boolean;
  codFeePaise: number;
  codMaxPaise: number | null;
  minDays: number;
  maxDays: number;
  express: { extraPaise: number; minDays: number; maxDays: number } | null;
  isDefault: boolean;
}

/**
 * The delivery zones, read from the same rows checkout charges by.
 *
 * Restating them by hand would mean the policy and the checkout could
 * disagree the first time somebody changed a rate — and a customer shown one
 * price here and charged another at checkout has a fair complaint.
 */
async function getZones(): Promise<Zone[]> {
  try {
    const response = await fetch(`${getServerApiUrl().replace(/\/$/, '')}/shipping/zones`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(6000),
    });

    return response.ok ? ((await response.json()) as Zone[]) : [];
  } catch {
    return [];
  }
}

export default async function ShippingPolicyPage() {
  const zones = await getZones();
  const offersExpress = zones.some((zone) => zone.express);

  return (
    <InfoPage eyebrow="Help" title="Shipping policy" lastUpdated="2026-12-14" isPolicy>
      <InfoSection title="Where we deliver">
        <p>
          We deliver across India. Enter your PIN code at checkout to see exactly what delivery
          costs, how long it takes and whether cash on delivery is offered at your address — that
          figure is the one you will be charged.
        </p>
      </InfoSection>

      <InfoSection title="Delivery options">
        <p>
          <strong>Standard delivery</strong> is the courier&rsquo;s regular service, and it is
          selected for you at checkout.
        </p>
        <p>
          <strong>Express delivery</strong> sends your parcel by the courier&rsquo;s faster service
          for an extra charge. It is offered for some PIN codes only: if it is available to yours,
          you can choose it at checkout and see the price and the estimated days before you pay.
        </p>
        <p>
          The express charge is added to the standard delivery charge. Free delivery covers standard
          delivery only, so choosing express on an order that ships free costs the express charge.
        </p>
      </InfoSection>

      <InfoSection title="Charges and delivery times">
        {zones.length === 0 ? (
          <p>Delivery charges are shown at checkout once you enter your PIN code.</p>
        ) : (
          <div className="border-caelens-line overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="text-caelens-muted border-caelens-line border-b text-left text-xs">
                  <th className="px-4 py-3 font-normal">Region</th>
                  <th className="px-4 py-3 font-normal">Standard</th>
                  <th className="px-4 py-3 font-normal">Free above</th>
                  {offersExpress && <th className="px-4 py-3 font-normal">Express</th>}
                  <th className="px-4 py-3 font-normal">Cash on delivery</th>
                </tr>
              </thead>
              <tbody>
                {zones.map((zone) => (
                  <tr key={zone.name} className="border-caelens-line border-b last:border-0">
                    <td className="px-4 py-3 text-white">
                      {zone.isDefault ? 'Rest of India' : zone.name}
                    </td>
                    <td className="px-4 py-3">
                      {formatPaise(zone.feePaise)}
                      <span className="text-caelens-muted block text-xs">
                        {zone.minDays}–{zone.maxDays} days
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {zone.freeAbovePaise === null ? '—' : formatPaise(zone.freeAbovePaise)}
                    </td>
                    {offersExpress && (
                      <td className="px-4 py-3">
                        {zone.express ? (
                          <>
                            +{formatPaise(zone.express.extraPaise)}
                            <span className="text-caelens-muted block text-xs">
                              {zone.express.minDays}–{zone.express.maxDays} days
                            </span>
                          </>
                        ) : (
                          'Not available'
                        )}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      {zone.codAvailable
                        ? zone.codFeePaise > 0
                          ? `Yes, ${formatPaise(zone.codFeePaise)} extra`
                          : 'Yes'
                        : 'Not available'}
                      {zone.codAvailable && zone.codMaxPaise !== null && (
                        <span className="text-caelens-muted block text-xs">
                          Orders up to {formatPaise(zone.codMaxPaise)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p>
          Delivery times are working days from dispatch and are estimates, not guarantees. Free
          delivery is worked out on the value of the items before any discount.
        </p>
      </InfoSection>

      <InfoSection title="Paying online">
        <p>
          An order paid online is held for {PREPAID_HOLD_MINUTES} minutes while you pay. If payment
          does not complete in that time the items are released for other customers, and you will
          need to place the order again. Nothing is charged for an order that was not paid.
        </p>
      </InfoSection>

      <InfoSection title="Cash on delivery">
        <p>
          <strong>Paying online costs less.</strong> Where cash on delivery carries an extra charge,
          it is shown at checkout before you place the order, and paying online avoids it.
        </p>
        <p>
          Where it is offered, you pay the courier when the parcel arrives. Please have the exact
          amount ready, couriers often cannot give change, and keep your phone switched on. We may
          call you to confirm a cash order before sending it.
        </p>
        <p>
          Cash on delivery may not be offered for larger orders, if several cash orders are already
          on their way to you, or if an earlier parcel was returned to us. You can still order by
          paying online.
        </p>
      </InfoSection>

      <InfoSection title="Tracking">
        <p>
          When your order is handed to the courier we email you the courier&rsquo;s name and
          tracking number. You can also follow it on{' '}
          <Link href="/track-order" className="text-caelens-gold underline">
            Track your order
          </Link>{' '}
          or, if you have an account, under Orders.
        </p>
      </InfoSection>

      <InfoSection title="If delivery fails">
        <p>
          The courier will usually try more than once. If they cannot deliver and the parcel is
          returned to us, an order paid online is refunded in full to the original payment method,
          and a cash-on-delivery order is simply cancelled with nothing to pay.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
