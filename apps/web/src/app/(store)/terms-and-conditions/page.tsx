import type { Metadata } from 'next';
import Link from 'next/link';

import { InfoPage, InfoSection } from '@/components/content/info-page';
import { BUSINESS, orPending } from '@/content/business';

export const metadata: Metadata = {
  title: 'Terms and conditions',
  description: 'The terms on which CAELENS sells.',
  alternates: { canonical: '/terms-and-conditions' },
};

/**
 * The terms checkout asks a customer to accept. Written to match what the
 * system does — prices are confirmed against the catalogue when an order is
 * placed, an order can be cancelled until it ships — so that nothing here is
 * a promise the code does not keep.
 */
export default function TermsPage() {
  return (
    <InfoPage eyebrow="Legal" title="Terms and conditions" lastUpdated="2026-12-03" isPolicy>
      <InfoSection title="Who you are buying from">
        <p>
          {orPending(BUSINESS.legalName, 'legal name')}
          {BUSINESS.address ? `, ${BUSINESS.address.join(', ')}` : ''}
          {BUSINESS.gstin ? ` (GSTIN ${BUSINESS.gstin})` : ''}.
        </p>
      </InfoSection>

      <InfoSection title="Prices">
        <p>
          Prices are in Indian rupees and include applicable taxes. The price you pay is the one
          shown when you place your order. If a price changes while an item is in your bag, we tell
          you at checkout before you pay.
        </p>
      </InfoSection>

      <InfoSection title="Your order">
        <p>
          Placing an order is an offer to buy. It is accepted when we confirm it — straight away for
          cash on delivery, and once payment is received for an order paid online. If we cannot
          fulfil an order after accepting it, we cancel it and refund anything you have paid in
          full.
        </p>
      </InfoSection>

      <InfoSection title="Cancelling">
        <p>
          You can cancel an order yourself, from the order page, until it is being prepared for
          dispatch. After that, please return it instead — see our{' '}
          <Link href="/return-policy" className="text-caelens-gold underline">
            return policy
          </Link>
          .
        </p>
      </InfoSection>

      <InfoSection title="Delivery">
        <p>
          Delivery charges, times and cash-on-delivery availability are set out in our{' '}
          <Link href="/shipping-policy" className="text-caelens-gold underline">
            shipping policy
          </Link>
          . Delivery times are estimates.
        </p>
      </InfoSection>

      <InfoSection title="Your account">
        <p>
          Keep your password to yourself. You are responsible for orders placed from your account
          unless you tell us it has been misused.
        </p>
      </InfoSection>

      <InfoSection title="Liability">
        <p>
          Nothing in these terms limits your rights under Indian consumer law. Beyond those rights,
          our liability for an order is limited to what you paid for it.
        </p>
      </InfoSection>

      <InfoSection title="Disputes">
        <p>
          These terms are governed by the laws of India. Any dispute is subject to the courts of{' '}
          {orPending(BUSINESS.jurisdiction, 'jurisdiction')}. Please talk to us first — most
          problems are quicker to fix than to argue about.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
