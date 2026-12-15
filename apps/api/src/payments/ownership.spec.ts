import { createHash } from 'node:crypto';

import { ownsOrder } from './payments.service';

/**
 * Who may open a payment for an order.
 *
 * Order numbers run in sequence, so knowing one proves nothing. The caller
 * must be the signed-in owner, or hold the guest link's token, or know the
 * email the order was placed with.
 */

const sha = (value: string) => createHash('sha256').update(value).digest('hex');

const GUEST_ORDER = {
  userId: null,
  contactEmail: 'Buyer@Example.test',
  trackingTokenHash: sha('the-secret-link-token'),
};

const ACCOUNT_ORDER = { ...GUEST_ORDER, userId: 'user-1', trackingTokenHash: null };

describe('who may pay for an order', () => {
  it('refuses a stranger who only knows the order number', () => {
    expect(ownsOrder(GUEST_ORDER, null, {})).toBe(false);
    expect(ownsOrder(ACCOUNT_ORDER, null, {})).toBe(false);
  });

  it('lets the signed-in owner, and nobody else who is signed in', () => {
    expect(ownsOrder(ACCOUNT_ORDER, 'user-1', {})).toBe(true);
    expect(ownsOrder(ACCOUNT_ORDER, 'user-2', {})).toBe(false);
    expect(ownsOrder(GUEST_ORDER, 'user-2', {})).toBe(false);
  });

  it('lets a guest who holds the link token', () => {
    expect(ownsOrder(GUEST_ORDER, null, { trackingToken: 'the-secret-link-token' })).toBe(true);
    expect(ownsOrder(GUEST_ORDER, null, { trackingToken: 'a-guess' })).toBe(false);
  });

  it('lets a guest who knows the email, in any case', () => {
    expect(ownsOrder(GUEST_ORDER, null, { contactEmail: 'buyer@example.test' })).toBe(true);
    expect(ownsOrder(GUEST_ORDER, null, { contactEmail: ' BUYER@example.test ' })).toBe(true);
    expect(ownsOrder(GUEST_ORDER, null, { contactEmail: 'someone@else.test' })).toBe(false);
  });

  it('does not accept a token for an order that has none', () => {
    expect(ownsOrder(ACCOUNT_ORDER, null, { trackingToken: '' })).toBe(false);
    expect(ownsOrder(ACCOUNT_ORDER, null, { trackingToken: 'anything' })).toBe(false);
  });
});
