import type { Metadata } from 'next';

import { InfoPage, InfoSection } from '@/components/content/info-page';
import { BUSINESS, orPending } from '@/content/business';

export const metadata: Metadata = {
  title: 'Privacy policy',
  description: 'What CAELENS collects, why, who it is shared with, and your rights.',
  alternates: { canonical: '/privacy-policy' },
};

/**
 * Describes what the code actually collects and where it goes. If a tracker,
 * an analytics tool or a new processor is ever added, this page has to change
 * in the same commit — it currently promises there are none.
 */
export default function PrivacyPolicyPage() {
  const officer = BUSINESS.grievanceOfficer;

  return (
    <InfoPage eyebrow="Legal" title="Privacy policy" lastUpdated="2026-12-15" isPolicy>
      <InfoSection title="Who we are">
        <p>
          This shop is run by {orPending(BUSINESS.legalName, 'legal name')}. Questions about your
          information go to {orPending(BUSINESS.supportEmail, 'support email')}.
        </p>
      </InfoSection>

      <InfoSection title="What we collect">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong className="text-white">To deliver your order:</strong> your name, delivery
            address, phone number and email address.
          </li>
          <li>
            <strong className="text-white">If you create an account:</strong> your email address and
            a password. We store only a one-way hash of the password; nobody at CAELENS can read it.
          </li>
          <li>
            <strong className="text-white">If you sign up for the newsletter:</strong> your email
            address, when you confirmed it, and which newsletters we sent you. We email a link first
            and add you only once you follow it.
          </li>
          <li>
            <strong className="text-white">If you ask to be told a size is back:</strong> your email
            address and the size you asked about. We email you once, and use it for nothing else.
          </li>
          <li>
            <strong className="text-white">About your orders:</strong> what you bought, what you
            paid, and where it was sent.
          </li>
          <li>
            <strong className="text-white">Security records:</strong> the IP address and browser of
            sign-ins, kept so we can spot misuse of an account.
          </li>
        </ul>
        <p>
          We do not collect or store card numbers, CVVs, UPI PINs or bank login details. Online
          payments are handled entirely by our payment provider, Razorpay.
        </p>
      </InfoSection>

      <InfoSection title="Cookies and storage">
        <p>
          We use two cookies, and only when you sign in: one keeps you signed in, the other renews
          it. Your bag is kept in your own browser&rsquo;s storage, not on our servers. We use no
          advertising cookies and no third-party analytics or tracking.
        </p>
      </InfoSection>

      <InfoSection title="Who we share it with">
        <p>Only the people who need it to get your order to you, and only what they need:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>Our fulfilment partner and courier — your name, address and phone number.</li>
          <li>Razorpay — to take payment, if you pay online.</li>
          <li>Our email provider — to send order, account and newsletter emails.</li>
          <li>The companies that host our website, database and images.</li>
        </ul>
        <p>We do not sell your information, and we do not share it for marketing.</p>
      </InfoSection>

      <InfoSection title="How long we keep it">
        <p>
          Order records are kept for as long as tax and accounting law requires. Account details are
          kept while you have an account. If you ask us to delete your account, we remove what we
          can and keep only what the law obliges us to.
        </p>
        <p>
          Newsletter addresses are kept until you unsubscribe. After that we keep the address,
          marked as unsubscribed, so we never email you again by mistake. Ask us and we will erase
          it entirely.
        </p>
      </InfoSection>

      <InfoSection title="Your rights">
        <p>
          You can ask to see the information we hold about you, have it corrected, or have it
          deleted, by writing to {orPending(BUSINESS.supportEmail, 'support email')}.
        </p>
      </InfoSection>

      <InfoSection title="Grievance officer">
        <p>
          {officer
            ? `${officer.name}, ${officer.email}.`
            : orPending(null, 'grievance officer name and email')}{' '}
          We acknowledge complaints within 48 hours and aim to resolve them within one month.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
