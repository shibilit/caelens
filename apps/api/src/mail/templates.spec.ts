import { MailService, redact } from './mail.service';
import {
  dispatchedMail,
  newsletterCampaignMail,
  newsletterConfirmMail,
  orderPlacedMail,
  passwordResetMail,
  type MailOrder,
} from './templates';
import type { ConfigService } from '@nestjs/config';

const ORDER: MailOrder = {
  orderNumber: 'CL-2612-00001',
  orderUrl: 'https://caelens.com/orders/CL-2612-00001',
  paymentMethod: 'COD',
  isPaid: false,
  items: [
    {
      productName: 'Essential Hoodie',
      size: 'M',
      colorName: 'Black',
      quantity: 2,
      lineTotalPaise: 598000,
    },
  ],
  subtotalPaise: 598000,
  shippingPaise: 0,
  codFeePaise: 3900,
  discountPaise: 0,
  totalPaise: 601900,
  shipTo: {
    fullName: 'Arun Menon',
    line1: '12 Residency Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560025',
  },
  estimatedMinDays: 2,
  estimatedMaxDays: 4,
};

describe('newsletterCampaignMail', () => {
  const unsubscribeUrl = 'https://caelens.com/newsletter/unsubscribe?token=abc';
  const mail = newsletterCampaignMail({
    subject: 'New in',
    body: 'First <b>line</b>\nsecond line.\n\nShop at https://caelens.com/shop?a=1&b=2, today.',
    unsubscribeUrl,
  });

  it('keeps paragraphs and line breaks, and never treats the text as markup', () => {
    expect(mail.html).toContain('<p>First &lt;b&gt;line&lt;/b&gt;<br>second line.</p>');
  });

  it('links web addresses without swallowing the punctuation after them', () => {
    expect(mail.html).toContain('<a href="https://caelens.com/shop?a=1&amp;b=2"');
    expect(mail.html).toContain('</a>, today.');
  });

  it('always carries the way out', () => {
    expect(mail.text).toContain(`Unsubscribe: ${unsubscribeUrl}`);
    expect(mail.html).toContain(`href="${unsubscribeUrl}"`);
  });
});

describe('email templates', () => {
  it('escapes customer-controlled text in the HTML', () => {
    // A product name or an address is text somebody else typed.
    const mail = orderPlacedMail({
      ...ORDER,
      shipTo: { ...ORDER.shipTo, fullName: '<script>alert(1)</script>' },
    });

    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
  });

  it('formats money the way the storefront does', () => {
    const mail = orderPlacedMail(ORDER);

    expect(mail.text).toContain('₹6,019');
    expect(mail.text).toContain('Delivery: Free');
    expect(mail.text).toContain('Cash on delivery charge: ₹39');
  });

  it('tells a COD customer what to pay at the door', () => {
    expect(orderPlacedMail(ORDER).text).toMatch(/Pay ₹6,019 in cash when it arrives/);
  });

  it('tells an unpaid prepaid customer it will not ship yet', () => {
    const mail = orderPlacedMail({ ...ORDER, paymentMethod: 'PREPAID', isPaid: false });

    expect(mail.text).toMatch(/will not be sent until it is paid/);
  });

  it('puts the reset link in both parts, and says how long it lasts', () => {
    const mail = passwordResetMail({
      resetUrl: 'https://caelens.com/reset-password?token=abc',
      expiresInMinutes: 60,
    });

    expect(mail.text).toContain('https://caelens.com/reset-password?token=abc');
    expect(mail.html).toContain('https://caelens.com/reset-password?token=abc');
    expect(mail.text).toContain('60 minutes');
  });

  it('asks a newsletter sign-up to confirm, and says why they are being emailed', () => {
    const mail = newsletterConfirmMail({
      confirmUrl: 'https://caelens.com/newsletter/confirm?token=a%2Bb&x=1',
      expiresInHours: 48,
    });

    expect(mail.text).toContain('https://caelens.com/newsletter/confirm?token=a%2Bb&x=1');
    // In the HTML the `&` is escaped, as it must be inside an attribute.
    expect(mail.html).toContain('token=a%2Bb&amp;x=1');
    expect(mail.text).toContain('48 hours');
    // Not the order-and-account footer: this person has no account.
    expect(mail.html).toContain('entered on the CAELENS website');
    expect(mail.html).not.toContain('because of an order or account');
    expect(mail.text).toMatch(/nothing will be sent/i);
  });

  it('includes tracking when there is some, and does not invent it when there is not', () => {
    const tracked = dispatchedMail({
      orderNumber: 'CL-2612-00001',
      orderUrl: 'https://caelens.com/track-order',
      courierName: 'Delhivery',
      trackingNumber: 'DL123',
      trackingUrl: null,
    });
    const untracked = dispatchedMail({
      orderNumber: 'CL-2612-00001',
      orderUrl: 'https://caelens.com/track-order',
      courierName: null,
      trackingNumber: null,
      trackingUrl: null,
    });

    expect(tracked.text).toContain('Delhivery tracking number DL123');
    expect(untracked.text).not.toMatch(/tracking number/);
  });
});

describe('MailService', () => {
  function service(settings: Record<string, string | undefined>) {
    const config = { get: (key: string) => settings[key] } as unknown as ConfigService;
    return new MailService(config);
  }

  const MESSAGE = { to: 'arun@example.com', subject: 'Hi', text: 'Hello', html: '<p>Hello</p>' };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('only logs in development, and never touches the network', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');

    await expect(service({}).send(MESSAGE)).resolves.toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('reports failure rather than throwing when the provider refuses', async () => {
    // An order must not be un-placed because an email bounced.
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{"message":"bad key"}', { status: 401 }));

    await expect(
      service({ EMAIL_PROVIDER: 'resend', EMAIL_PROVIDER_API_KEY: 're_x' }).send(MESSAGE),
    ).resolves.toBe(false);
  });

  it('reports failure rather than throwing when the network fails', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('ECONNRESET'));

    await expect(
      service({ EMAIL_PROVIDER: 'resend', EMAIL_PROVIDER_API_KEY: 're_x' }).send(MESSAGE),
    ).resolves.toBe(false);
  });

  it('sends the idempotency key, so a retried request emails once', async () => {
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{"id":"x"}', { status: 200 }));

    await service({ EMAIL_PROVIDER: 'resend', EMAIL_PROVIDER_API_KEY: 're_x' }).send({
      ...MESSAGE,
      idempotencyKey: 'order-placed-CL-2612-00001',
    });

    const init = fetchSpy.mock.calls[0]![1]!;
    expect((init.headers as Record<string, string>)['idempotency-key']).toBe(
      'order-placed-CL-2612-00001',
    );
  });

  it('sends replies to the support inbox, not to the sending address', async () => {
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{"id":"x"}', { status: 200 }));

    await service({ EMAIL_PROVIDER: 'resend', EMAIL_PROVIDER_API_KEY: 're_x' }).send(MESSAGE);

    const body = JSON.parse(fetchSpy.mock.calls[0]![1]!.body as string) as Record<string, unknown>;
    expect(body.reply_to).toBe('support@caelens.com');
  });

  it('redacts addresses for logs', () => {
    expect(redact('arun@example.com')).toBe('a***@example.com');
  });
});
