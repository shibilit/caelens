/**
 * The Content-Security-Policy: which scripts, frames and connections a page
 * of this site may use. See docs/decisions/0012-content-security-policy.md.
 *
 * Scripts are strict. Only scripts carrying this request's nonce run, plus
 * whatever those scripts load themselves ('strict-dynamic'), which is how
 * Razorpay's checkout script gets in: our own checkout code adds it. A script
 * injected into a page — through a review, a product name, a compromised
 * campaign field — has no nonce and does not run.
 *
 * Styles allow inline. React renders `style="…"` attributes on the server
 * (the hero backdrop, image focal points), and a nonce cannot cover an
 * attribute. CSS injection is a far smaller risk than script, and every
 * other directive here still holds.
 */

/** The origin of a URL, or null for anything that is not an absolute http(s) URL. */
function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.origin : null;
  } catch {
    return null;
  }
}

export interface CspOptions {
  nonce: string;
  /** The API the browser calls: sign-in, the bag, checkout, the dashboard. */
  apiUrl: string | undefined;
  /** Where uploaded media is served from in production (Cloudflare R2). */
  mediaUrl: string | undefined;
  /** `next dev` needs eval for error overlays, and a socket for hot reload. */
  isDev: boolean;
  /** Only a production deployment is guaranteed to be served over HTTPS. */
  isProduction: boolean;
  /** Whether the Turnstile check is switched on, which needs Cloudflare's challenge. */
  turnstile?: boolean;
}

/** Cloudflare's challenge: a script, and the frame it draws the box in. */
const TURNSTILE = 'https://challenges.cloudflare.com';

const RAZORPAY = {
  script: 'https://checkout.razorpay.com',
  // The payment window is Razorpay's own page in a frame.
  frames: ['https://api.razorpay.com', 'https://checkout.razorpay.com'],
  // checkout.js reports to Razorpay from our page, and shows their logos.
  connect: 'https://*.razorpay.com',
  images: 'https://*.razorpay.com',
};

/**
 * Draco-compressed 3D models are decoded by Google's published decoder,
 * fetched on demand by the 3D hero's model loader. Nothing is fetched from
 * here unless an uploaded model is Draco-compressed.
 */
const DRACO_DECODER = 'https://www.gstatic.com';

/** Cloudflare R2's default public hosts, as next.config.ts allows for images. */
const R2_PUBLIC = 'https://*.r2.dev';

export function buildCsp({
  nonce,
  apiUrl,
  mediaUrl,
  isDev,
  isProduction,
  turnstile = false,
}: CspOptions): string {
  const api = originOf(apiUrl);
  const media = originOf(mediaUrl);
  const hosts = (...values: Array<string | null | false>) =>
    values.filter((value): value is string => Boolean(value));

  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': hosts(
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      // Ignored by browsers that understand 'strict-dynamic'; a fallback for
      // the few that do not, so checkout still loads there.
      RAZORPAY.script,
      turnstile && TURNSTILE,
      // WebAssembly only (the 3D model decoders) — not eval of JavaScript.
      "'wasm-unsafe-eval'",
      isDev && "'unsafe-eval'",
    ),
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': hosts("'self'", 'blob:', 'data:', media, R2_PUBLIC, RAZORPAY.images),
    'font-src': ["'self'", 'data:'],
    'connect-src': hosts(
      "'self'",
      api,
      media,
      R2_PUBLIC,
      RAZORPAY.connect,
      DRACO_DECODER,
      turnstile && TURNSTILE,
      isDev && 'ws:',
    ),
    'frame-src': hosts(...RAZORPAY.frames, turnstile && TURNSTILE),
    'worker-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };

  const policy = Object.entries(directives).map(
    ([name, values]) => `${name} ${[...new Set(values)].join(' ')}`,
  );

  // On plain-http local builds this would point every request at an https
  // address nothing is listening on.
  if (isProduction) policy.push('upgrade-insecure-requests');

  return policy.join('; ');
}
