import Link from 'next/link';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';

import { cn } from '@/lib/utils';

type Variant = 'primary' | 'outline' | 'ghost';
type Size = 'sm' | 'md';

const base =
  'inline-flex items-center justify-center gap-2.5 border text-center font-medium uppercase transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-caelens-cream disabled:pointer-events-none disabled:opacity-40';

const variants: Record<Variant, string> = {
  primary:
    'border-caelens-cream bg-caelens-cream text-caelens-bg hover:bg-transparent hover:text-caelens-cream',
  outline:
    'border-caelens-cream/45 text-caelens-cream hover:border-caelens-cream hover:bg-caelens-cream hover:text-caelens-bg',
  ghost: 'border-transparent text-caelens-cream/80 hover:text-white',
};

const sizes: Record<Size, string> = {
  sm: 'px-4 py-2.5 text-[10px] tracking-[0.18em]',
  md: 'px-7 py-3.5 text-[11px] tracking-[0.2em]',
};

interface CommonProps {
  variant?: Variant;
  size?: Size;
  className?: string;
  children: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...rest
}: CommonProps & ComponentPropsWithoutRef<'button'>) {
  return (
    <button className={cn(base, variants[variant], sizes[size], className)} {...rest}>
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = 'primary',
  size = 'md',
  className,
  children,
  href,
  ...rest
}: CommonProps & ComponentPropsWithoutRef<typeof Link>) {
  return (
    <Link href={href} className={cn(base, variants[variant], sizes[size], className)} {...rest}>
      {children}
    </Link>
  );
}
