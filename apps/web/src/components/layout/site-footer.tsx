import Link from 'next/link';

const COLUMNS = [
  {
    title: 'Shop',
    links: [
      { label: 'Shirts', href: '/collections/shirts' },
      { label: 'T-Shirts', href: '/collections/t-shirts' },
      { label: 'Trousers', href: '/collections/trousers' },
      { label: 'New Arrivals', href: '/shop?sort=newest' },
      { label: 'Lookbook', href: '/lookbook' },
    ],
  },
  {
    title: 'Help',
    links: [
      { label: 'Track Order', href: '/track-order' },
      { label: 'Shipping Policy', href: '/shipping-policy' },
      { label: 'Return Policy', href: '/return-policy' },
      { label: 'FAQ', href: '/faq' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About', href: '/about' },
      { label: 'Contact', href: '/contact' },
      { label: 'Privacy Policy', href: '/privacy-policy' },
      { label: 'Terms & Conditions', href: '/terms-and-conditions' },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="bg-caelens-bg border-caelens-footer-line border-t">
      <div className="mx-auto grid w-full max-w-[1600px] grid-cols-2 gap-x-6 gap-y-12 px-5 pt-20 pb-16 md:grid-cols-3 lg:grid-cols-[1.6fr_repeat(3,1fr)] lg:px-12">
        <p className="text-caelens-muted col-span-2 max-w-xs text-sm leading-relaxed md:col-span-3 lg:col-span-1">
          Premium everyday wear for modern men. Designed in India, made to be worn often.
        </p>

        {COLUMNS.map((column) => (
          <nav key={column.title} aria-label={column.title}>
            <p className="eyebrow">{column.title}</p>
            <ul className="mt-6 space-y-3.5">
              {column.links.map((link) => (
                <li key={link.label}>
                  <Link href={link.href} className="text-caelens-muted link-line text-sm">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      {/* The wordmark, set across the width of the page. */}
      <p
        aria-hidden
        className="font-display overflow-hidden px-5 text-center text-[13.5vw] leading-[0.9] font-light tracking-[0.12em] whitespace-nowrap select-none min-[1600px]:text-[216px] lg:px-12"
      >
        CAELENS
      </p>

      <div className="text-caelens-muted mx-auto flex w-full max-w-[1600px] flex-col gap-3 px-5 py-8 text-xs sm:flex-row sm:items-center sm:justify-between lg:px-12">
        <p>&copy; {new Date().getFullYear()} CAELENS®. All rights reserved.</p>
        <Link href="/status" className="link-line self-start">
          System status
        </Link>
      </div>
    </footer>
  );
}
