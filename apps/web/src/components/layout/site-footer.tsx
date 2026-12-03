import Link from 'next/link';

const COLUMNS = [
  {
    title: 'Shop',
    links: [
      { label: 'Shirts', href: '/collections/shirts' },
      { label: 'T-Shirts', href: '/collections/t-shirts' },
      { label: 'Trousers', href: '/collections/trousers' },
      { label: 'New Arrivals', href: '/shop?sort=newest' },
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
    // The coffee palette, like the header, so the off-white pages sit
    // between two dark bands.
    <footer className="theme-dark bg-caelens-bg border-t border-white/8">
      <div className="mx-auto grid w-full max-w-[1600px] grid-cols-2 gap-10 px-6 py-16 lg:grid-cols-[1.4fr_repeat(3,1fr)] lg:px-20">
        <div className="col-span-2 lg:col-span-1">
          <p className="text-lg font-semibold tracking-[0.18em] text-white">
            CAELENS<sup className="ml-0.5 align-super text-[9px] tracking-normal">®</sup>
          </p>
          <p className="text-caelens-cream/50 mt-4 max-w-xs text-sm leading-relaxed">
            Premium everyday wear for modern men. Designed in India, made to be worn often.
          </p>
        </div>

        {COLUMNS.map((column) => (
          <nav key={column.title} aria-label={column.title}>
            <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">{column.title}</h2>
            <ul className="mt-5 space-y-3">
              {column.links.map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    className="text-caelens-cream/55 text-sm transition-colors hover:text-white"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className="border-t border-white/8">
        <div className="text-caelens-cream/35 mx-auto flex w-full max-w-[1600px] flex-col gap-3 px-6 py-6 text-xs sm:flex-row sm:items-center sm:justify-between lg:px-20">
          <p>&copy; {new Date().getFullYear()} CAELENS. All rights reserved.</p>
          <Link href="/status" className="hover:text-caelens-cream/70 transition-colors">
            System status
          </Link>
        </div>
      </div>
    </footer>
  );
}
