import type { NextFunction, Request, Response } from 'express';

import { clientIpFromHeader } from './client-ip';

/** The address rate limits are keyed on must not be one a visitor can invent. */

function run(headers: Record<string, string | string[]>, ip = '10.0.0.1') {
  const request = { headers, ip } as unknown as Request;
  const next = jest.fn() as unknown as NextFunction;

  clientIpFromHeader('CF-Connecting-IP')(request, {} as Response, next);

  expect(next).toHaveBeenCalledTimes(1);
  return request.ip;
}

describe('clientIpFromHeader', () => {
  it('uses the address the proxy reports', () => {
    expect(run({ 'cf-connecting-ip': '203.0.113.7' })).toBe('203.0.113.7');
    expect(run({ 'cf-connecting-ip': '2001:db8::1' })).toBe('2001:db8::1');
  });

  it('keeps what Express worked out when the header is missing', () => {
    expect(run({})).toBe('10.0.0.1');
  });

  it.each(['not-an-address', '999.1.1.1', '', "1.1.1.1'; DROP TABLE users;--", '<script>'])(
    'ignores a value that is not an address: %j',
    (value) => {
      expect(run({ 'cf-connecting-ip': value })).toBe('10.0.0.1');
    },
  );

  it('takes the first address when several are listed', () => {
    expect(run({ 'cf-connecting-ip': '203.0.113.7, 198.51.100.2' })).toBe('203.0.113.7');
  });
});
