/**
 * The emails CAELENS sends, as plain functions.
 *
 * No template engine: there are four messages, each a few lines long, and a
 * function that takes typed data is easier to read and harder to break than a
 * template with a second language in it. Every value is escaped before it goes
 * near HTML — a product name or an address is customer-controlled text.
 */

export interface RenderedMail {
  subject: string;
  text: string;
  html: string;
}

const BRAND = 'CAELENS';

/** The storefront's colours. Mirrors the tokens in the web app's globals.css. */
const INK = '#111111';
const MUTED = '#65645e';
const LINE = '#dddddd';
/** Email clients will not load the site's font, so the nearest installed one. */
const DISPLAY = "Jost,'Century Gothic',Futura,Arial,sans-serif";
const MUTED_TEXT = `color:${MUTED}`;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Formats paise as ₹2,490, matching the storefront. */
function rupees(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(paise / 100);
}

/**
 * The shared frame: white, square-edged and set apart by hairlines, like the
 * shop. Deliberately plain: email clients strip most CSS, and a message that
 * renders as a clean column everywhere beats one that is beautiful in one
 * client and broken in four.
 */
function frame(title: string, body: string, footer?: string): string {
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:${INK}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;padding:32px 12px">
<tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border:1px solid ${LINE}">
<tr><td align="center" style="padding:28px 32px;border-bottom:1px solid ${LINE};font-family:${DISPLAY};font-size:22px;font-weight:300;letter-spacing:8px">${BRAND}</td></tr>
<tr><td style="padding:36px 32px 0;font-family:${DISPLAY};font-size:22px;font-weight:300;letter-spacing:2px;line-height:1.3;text-transform:uppercase">${escapeHtml(title)}</td></tr>
<tr><td style="padding:12px 32px 36px;font-size:14px;line-height:1.7">${body}</td></tr>
</table>
<p style="font-size:11px;line-height:1.6;${MUTED_TEXT};margin:20px 16px">${footer ?? 'You are receiving this because of an order or account at CAELENS.'}</p>
</td></tr></table>
</body></html>`;
}

function button(href: string, label: string): string {
  return `<p style="margin:28px 0"><a href="${escapeHtml(href)}" style="background:${INK};color:#ffffff;padding:15px 32px;text-decoration:none;display:inline-block;font-size:11px;letter-spacing:2px;text-transform:uppercase">${escapeHtml(label)}</a></p>`;
}

// ---------------------------------------------------------------------------

export function passwordResetMail(input: {
  resetUrl: string;
  expiresInMinutes: number;
}): RenderedMail {
  const { resetUrl, expiresInMinutes } = input;

  return {
    subject: 'Reset your CAELENS password',
    text: [
      'Someone asked to reset the password for this CAELENS account.',
      '',
      `Choose a new one here: ${resetUrl}`,
      '',
      `The link works once and expires in ${expiresInMinutes} minutes.`,
      'If it was not you, ignore this email — your password has not changed.',
    ].join('\n'),
    html: frame(
      'Reset your password',
      `<p>Someone asked to reset the password for this CAELENS account.</p>
${button(resetUrl, 'Choose a new password')}
<p>The link works once and expires in ${expiresInMinutes} minutes.</p>
<p style="${MUTED_TEXT}">If it was not you, ignore this email — your password has not changed.</p>`,
    ),
  };
}

export function newsletterConfirmMail(input: {
  confirmUrl: string;
  expiresInHours: number;
}): RenderedMail {
  const { confirmUrl, expiresInHours } = input;
  const footer =
    'You are receiving this because this address was entered on the CAELENS website. If it was not you, ignore this email and nothing will be sent.';

  return {
    subject: 'Confirm your CAELENS newsletter subscription',
    text: [
      'Someone asked for the CAELENS newsletter to be sent to this address.',
      '',
      `To confirm it was you: ${confirmUrl}`,
      '',
      `The link works once and expires in ${expiresInHours} hours.`,
      'If it was not you, ignore this email. Nothing will be sent, and you will not hear from us.',
    ].join('\n'),
    html: frame(
      'Confirm your subscription',
      `<p>Someone asked for the CAELENS newsletter to be sent to this address.</p>
${button(confirmUrl, 'Yes, subscribe me')}
<p>The link works once and expires in ${expiresInHours} hours.</p>
<p style="${MUTED_TEXT}">If it was not you, ignore this email. Nothing will be sent, and you will not hear from us.</p>`,
      footer,
    ),
  };
}

export function emailChangeConfirmMail(input: {
  confirmUrl: string;
  expiresInMinutes: number;
}): RenderedMail {
  const { confirmUrl, expiresInMinutes } = input;

  return {
    subject: 'Confirm your new email address',
    text: [
      'A CAELENS account asked to use this address to sign in.',
      '',
      `Confirm it here: ${confirmUrl}`,
      '',
      `The link works once and expires in ${expiresInMinutes} minutes.`,
      'If you did not ask for this, ignore this email and nothing will change.',
    ].join('\n'),
    html: frame(
      'Confirm your new email address',
      `<p>A CAELENS account asked to use this address to sign in.</p>
${button(confirmUrl, 'Confirm this address')}
<p style="${MUTED_TEXT};font-size:12px">The link works once and expires in ${expiresInMinutes} minutes. If you did not ask for this, ignore this email and nothing will change.</p>`,
    ),
  };
}

export function emailChangeRequestedMail(input: {
  newEmail: string;
  forgotUrl: string;
}): RenderedMail {
  const { newEmail, forgotUrl } = input;

  return {
    subject: 'A change to your CAELENS email was requested',
    text: [
      `Someone signed in to your account asked to change its email to ${newEmail}.`,
      'Nothing changes unless that address confirms it.',
      '',
      `If it was not you, reset your password now, which cancels the request: ${forgotUrl}`,
    ].join('\n'),
    html: frame(
      'Email change requested',
      `<p>Someone signed in to your account asked to change its email to ${escapeHtml(newEmail)}. Nothing changes unless that address confirms it.</p>
<p>If it was not you, reset your password now, which cancels the request.</p>
${button(forgotUrl, 'Reset your password')}`,
    ),
  };
}

export function emailChangedMail(input: { newEmail: string }): RenderedMail {
  const { newEmail } = input;

  return {
    subject: 'Your CAELENS email was changed',
    text: [
      `Your account now signs in with ${newEmail}, and every device has been signed out.`,
      '',
      'If you did not do this, contact our support straight away.',
    ].join('\n'),
    html: frame(
      'Your email was changed',
      `<p>Your account now signs in with ${escapeHtml(newEmail)}, and every device has been signed out.</p>
<p>If you did not do this, contact our support straight away.</p>`,
    ),
  };
}

/**
 * A campaign, as written in the dashboard: paragraphs split by blank lines,
 * with web addresses made into links. Everything is escaped first, so the
 * text can never become markup.
 */
export function newsletterCampaignMail(input: {
  subject: string;
  body: string;
  unsubscribeUrl: string;
}): RenderedMail {
  const { subject, body, unsubscribeUrl } = input;

  const paragraphs = body
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${linkify(escapeHtml(paragraph)).replace(/\n/g, '<br>')}</p>`)
    .join('\n');

  return {
    subject,
    text: [body, '', '--', `Unsubscribe: ${unsubscribeUrl}`].join('\n'),
    html: frame(
      subject.replace(/^\[Test\] /, ''),
      paragraphs,
      `You are receiving this because you subscribed to CAELENS news. <a href="${escapeHtml(unsubscribeUrl)}" style="${MUTED_TEXT}">Unsubscribe</a>`,
    ),
  };
}

/** Turns web addresses in already-escaped text into links. */
function linkify(escaped: string): string {
  // Punctuation after an address belongs to the sentence, not the link.
  return escaped.replace(
    /https?:\/\/[^\s<]*[^\s<.,;:!?)\]]/g,
    (url) => `<a href="${url}" style="color:${INK};text-decoration:underline">${url}</a>`,
  );
}

export function passwordChangedMail(input: { forgotUrl: string }): RenderedMail {
  return {
    subject: 'Your CAELENS password was changed',
    text: [
      'The password for this CAELENS account was just changed, and every other',
      'device it was signed in on has been signed out.',
      '',
      'If that was you, there is nothing more to do.',
      `If it was not, reset it now: ${input.forgotUrl}`,
    ].join('\n'),
    html: frame(
      'Your password was changed',
      `<p>The password for this CAELENS account was just changed, and every other device it was signed in on has been signed out.</p>
<p>If that was you, there is nothing more to do.</p>
<p style="${MUTED_TEXT}">If it was not, reset it now:</p>
${button(input.forgotUrl, 'Reset your password')}`,
    ),
  };
}

export interface MailOrderLine {
  productName: string;
  size: string;
  colorName: string;
  quantity: number;
  lineTotalPaise: number;
}

export interface MailOrder {
  orderNumber: string;
  orderUrl: string;
  paymentMethod: 'PREPAID' | 'COD';
  isPaid: boolean;
  items: MailOrderLine[];
  subtotalPaise: number;
  shippingPaise: number;
  /** The customer paid for the faster service, and is told it was recorded. */
  isExpress?: boolean;
  codFeePaise: number;
  discountPaise: number;
  /** The coupon the discount came from, named beside it. */
  couponCode?: string | null;
  totalPaise: number;
  shipTo: { fullName: string; line1: string; city: string; state: string; postalCode: string };
  estimatedMinDays: number | null;
  estimatedMaxDays: number | null;
}

function itemsTable(order: MailOrder): { text: string; html: string } {
  const text = order.items
    .map(
      (item) =>
        `  ${item.productName} (${item.size}, ${item.colorName}) ×${item.quantity}  ${rupees(item.lineTotalPaise)}`,
    )
    .join('\n');

  const rows = order.items
    .map(
      (item) => `<tr>
<td style="padding:6px 0">${escapeHtml(item.productName)}<br><span style="${MUTED_TEXT};font-size:12px">${escapeHtml(item.size)} · ${escapeHtml(item.colorName)} · ×${item.quantity}</span></td>
<td style="padding:6px 0;text-align:right;vertical-align:top">${rupees(item.lineTotalPaise)}</td>
</tr>`,
    )
    .join('');

  const totals: Array<[string, string]> = [
    ['Subtotal', rupees(order.subtotalPaise)],
    [
      order.isExpress ? 'Express delivery' : 'Delivery',
      order.shippingPaise === 0 ? 'Free' : rupees(order.shippingPaise),
    ],
    ...(order.codFeePaise > 0
      ? [['Cash on delivery charge', rupees(order.codFeePaise)] as [string, string]]
      : []),
    ...(order.discountPaise > 0
      ? [
          [
            order.couponCode ? `Coupon ${order.couponCode}` : 'Discount',
            `−${rupees(order.discountPaise)}`,
          ] as [string, string],
        ]
      : []),
  ];

  const totalRows = totals
    .map(
      ([label, value]) =>
        `<tr><td style="padding:2px 0;${MUTED_TEXT}">${label}</td><td style="padding:2px 0;text-align:right;${MUTED_TEXT}">${value}</td></tr>`,
    )
    .join('');

  return {
    text: `${text}\n\n${totals.map(([l, v]) => `  ${l}: ${v}`).join('\n')}\n  Total: ${rupees(order.totalPaise)}`,
    html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;border-top:1px solid ${LINE};border-bottom:1px solid ${LINE}">${rows}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${totalRows}
<tr><td style="padding:8px 0 0;font-weight:bold">Total</td><td style="padding:8px 0 0;text-align:right;font-weight:bold">${rupees(order.totalPaise)}</td></tr></table>`,
  };
}

export function orderPlacedMail(order: MailOrder): RenderedMail {
  const table = itemsTable(order);

  const paymentLine =
    order.paymentMethod === 'COD'
      ? `Pay ${rupees(order.totalPaise)} in cash when it arrives. Please keep it ready and your phone switched on.`
      : order.isPaid
        ? 'Your payment has been received.'
        : 'Your order is waiting for payment — it will not be sent until it is paid.';

  const eta =
    order.estimatedMinDays !== null && order.estimatedMaxDays !== null
      ? `Expected in ${order.estimatedMinDays}–${order.estimatedMaxDays} days.`
      : '';

  const address = `${order.shipTo.fullName}, ${order.shipTo.line1}, ${order.shipTo.city}, ${order.shipTo.state} ${order.shipTo.postalCode}`;

  return {
    subject: `Your CAELENS order ${order.orderNumber}`,
    text: [
      `Thank you. Your order ${order.orderNumber} is in.`,
      '',
      table.text,
      '',
      paymentLine,
      eta,
      '',
      `Delivering to: ${address}`,
      '',
      `Follow it here: ${order.orderUrl}`,
    ]
      .filter((line) => line !== undefined)
      .join('\n'),
    html: frame(
      `Order ${order.orderNumber}`,
      `<p>Thank you — your order is in.</p>
${table.html}
<p>${escapeHtml(paymentLine)}${eta ? `<br>${escapeHtml(eta)}` : ''}</p>
<p style="${MUTED_TEXT}">Delivering to ${escapeHtml(address)}</p>
${button(order.orderUrl, 'View your order')}`,
    ),
  };
}

export function paymentReceivedMail(input: {
  orderNumber: string;
  orderUrl: string;
  totalPaise: number;
}): RenderedMail {
  return {
    subject: `Payment received for ${input.orderNumber}`,
    text: [
      `We have received ${rupees(input.totalPaise)} for order ${input.orderNumber}.`,
      'It is confirmed and will be prepared for dispatch.',
      '',
      `Follow it here: ${input.orderUrl}`,
    ].join('\n'),
    html: frame(
      'Payment received',
      `<p>We have received ${rupees(input.totalPaise)} for order <strong>${escapeHtml(input.orderNumber)}</strong>.</p>
<p>It is confirmed and will be prepared for dispatch.</p>
${button(input.orderUrl, 'View your order')}`,
    ),
  };
}

/**
 * Money was taken and is being given back, with the reason in plain words.
 *
 * Sent for the cases the shop caused or could not avoid: a second payment for
 * one order, a payment that arrived after the order was cancelled, or one that
 * arrived after the last piece had sold.
 */
export function paymentRefundedMail(input: {
  orderNumber: string;
  orderUrl: string;
  refundedPaise: number;
  reason: string;
}): RenderedMail {
  return {
    subject: `Your payment for ${input.orderNumber} is being refunded`,
    text: [
      `We are refunding ${rupees(input.refundedPaise)} for order ${input.orderNumber}.`,
      input.reason,
      '',
      'It usually reaches your account in 5 to 7 working days, depending on your bank.',
      '',
      `Your order: ${input.orderUrl}`,
    ].join('\n'),
    html: frame(
      'Your payment is being refunded',
      `<p>We are refunding ${rupees(input.refundedPaise)} for order <strong>${escapeHtml(input.orderNumber)}</strong>.</p>
<p>${escapeHtml(input.reason)}</p>
<p>It usually reaches your account in 5 to 7 working days, depending on your bank.</p>
${button(input.orderUrl, 'View your order')}`,
    ),
  };
}

export function dispatchedMail(input: {
  orderNumber: string;
  orderUrl: string;
  courierName: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  /** Paise still to be paid to the courier, on a cash order. */
  codDuePaise?: number;
}): RenderedMail {
  const cashLine = input.codDuePaise
    ? `Please keep ${rupees(input.codDuePaise)} ready in cash for the courier, and your phone switched on.`
    : '';
  const tracking = input.trackingNumber
    ? `${input.courierName ? `${input.courierName} ` : ''}tracking number ${input.trackingNumber}`
    : null;

  return {
    subject: `Your CAELENS order ${input.orderNumber} is on its way`,
    text: [
      `Order ${input.orderNumber} has been handed to the courier.`,
      tracking ? `${tracking[0]!.toUpperCase()}${tracking.slice(1)}.` : '',
      input.trackingUrl ? `Track it: ${input.trackingUrl}` : '',
      cashLine,
      '',
      `Your order: ${input.orderUrl}`,
    ]
      .filter(Boolean)
      .join('\n'),
    html: frame(
      'On its way',
      `<p>Order <strong>${escapeHtml(input.orderNumber)}</strong> has been handed to the courier.</p>
${tracking ? `<p>${escapeHtml(tracking)}</p>` : ''}
${cashLine ? `<p><strong>${escapeHtml(cashLine)}</strong></p>` : ''}
${input.trackingUrl ? button(input.trackingUrl, 'Track the parcel') : button(input.orderUrl, 'View your order')}`,
    ),
  };
}

/** Sent once, to somebody who asked, when a sold-out size can be bought again. */
export function stockBackMail(input: {
  productName: string;
  size: string;
  colorName: string;
  productUrl: string;
}): RenderedMail {
  const what = `${input.productName} (${input.colorName}, size ${input.size})`;

  return {
    subject: `Back in stock: ${input.productName}`,
    text: [
      `${what} is back in stock.`,
      '',
      `See it here: ${input.productUrl}`,
      '',
      'Stock is limited and is not held for you. We will not email you about this again.',
    ].join('\n'),
    html: frame(
      'Back in stock',
      `<p>${escapeHtml(what)} is back in stock.</p>
${button(input.productUrl, 'See it')}
<p style="${MUTED_TEXT}">Stock is limited and is not held for you. We will not email you about this again.</p>`,
      'You are receiving this because you asked to be told when this was back.',
    ),
  };
}

export { escapeHtml, rupees };
