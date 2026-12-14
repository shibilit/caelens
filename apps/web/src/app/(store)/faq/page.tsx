import type { Metadata } from 'next';
import Link from 'next/link';
import { PREPAID_HOLD_MINUTES, RETURN_WINDOW_DAYS } from '@caelens/shared';
import type { ReactNode } from 'react';

import { InfoPage } from '@/components/content/info-page';
import { JsonLd } from '@/features/catalogue/structured-data';

export const metadata: Metadata = {
  title: 'Frequently asked questions',
  description: 'Delivery, payment, returns and your account at CAELENS.',
  alternates: { canonical: '/faq' },
};

/**
 * Every answer here is a rule the code enforces, quoted from the same
 * constants where there is a number involved.
 */
const QUESTIONS: Array<{ q: string; a: string; link?: { href: string; label: string } }> = [
  {
    q: 'How much is delivery?',
    a: 'It depends on where you are. Enter your PIN code at checkout and you will see the exact charge, how long it takes, and whether delivery is free on your order.',
    link: { href: '/shipping-policy', label: 'Shipping policy' },
  },
  {
    q: 'Can I pay cash on delivery?',
    a: 'Yes, at most PIN codes. Checkout tells you whether it is offered at your address and shows any extra charge before you order. Paying online avoids that charge.',
  },
  {
    q: 'Is paying online safe?',
    a: 'Online payments are handled by Razorpay. Your card and UPI details go straight to them; CAELENS never sees or stores them.',
  },
  {
    q: 'My payment did not go through. Was I charged?',
    a: `If the payment did not complete, nothing was taken. An unpaid order holds its items for ${PREPAID_HOLD_MINUTES} minutes; after that you can simply order again. If money did leave your account, it will show as paid on your order page shortly, or be returned by your bank.`,
  },
  {
    q: 'Do I need an account?',
    a: 'No. You can check out as a guest and follow your order with its number and your email address. An account keeps your orders and addresses in one place.',
    link: { href: '/track-order', label: 'Track your order' },
  },
  {
    q: 'Can I cancel my order?',
    a: 'Yes, from the order page, until it is being prepared for dispatch. After that, return it instead.',
  },
  {
    q: 'What is your return policy?',
    a: `You can ask to return anything within ${RETURN_WINDOW_DAYS} days of delivery. We refund once the items are back and checked.`,
    link: { href: '/return-policy', label: 'Return policy' },
  },
  {
    q: 'I forgot my password.',
    a: 'Use “Forgot password” on the sign-in page and we will email you a link to choose a new one. The link works once and lasts an hour.',
    link: { href: '/forgot-password', label: 'Reset your password' },
  },
];

export default function FaqPage() {
  // FAQ structured data, from the same list the page renders.
  const structured = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: QUESTIONS.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  };

  return (
    <InfoPage eyebrow="Help" title="Frequently asked questions">
      <JsonLd data={structured} />

      <div className="divide-caelens-line divide-y">
        {QUESTIONS.map((item) => (
          <Question key={item.q} question={item.q}>
            <p>{item.a}</p>
            {item.link && (
              <Link href={item.link.href} className="text-caelens-gold text-sm underline">
                {item.link.label}
              </Link>
            )}
          </Question>
        ))}
      </div>
    </InfoPage>
  );
}

/** A native disclosure: keyboard- and screen-reader-friendly with no script. */
function Question({ question, children }: { question: string; children: ReactNode }) {
  return (
    <details className="group py-5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-white">
        {question}
        <span aria-hidden className="text-caelens-muted transition-transform group-open:rotate-45">
          +
        </span>
      </summary>
      <div className="text-caelens-muted mt-3 space-y-2">{children}</div>
    </details>
  );
}
