import type { NextFunction, Response } from 'express';

import { Alerts } from './alerts';
import { REQUEST_ID_HEADER, requestId, type RequestWithId } from './request-id';

function run(incoming?: string) {
  const headers: Record<string, string> = {};
  const request = {
    header: (name: string) => (name === REQUEST_ID_HEADER ? incoming : undefined),
  } as unknown as RequestWithId;
  const response = {
    setHeader: (name: string, value: string) => {
      headers[name] = value;
    },
  } as unknown as Response;
  const next = jest.fn() as unknown as NextFunction;

  requestId(request, response, next);
  return { request, headers, next };
}

describe('request ids', () => {
  it('generates one when none arrives', () => {
    const { request, headers, next } = run();

    expect(request.requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(headers[REQUEST_ID_HEADER]).toBe(request.requestId);
    expect(next).toHaveBeenCalled();
  });

  it('reuses a well-formed id from a proxy, so a request can be followed', () => {
    expect(run('lb-1234567890abcdef').request.requestId).toBe('lb-1234567890abcdef');
  });

  it('refuses one that could inject into the logs', () => {
    // A newline in a header becomes a fake log line if echoed.
    const { request } = run('abc\nERROR forged entry');

    expect(request.requestId).not.toContain('\n');
    expect(request.requestId).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('alerts', () => {
  afterEach(() => jest.restoreAllMocks());

  it('do nothing without a webhook', () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');

    new Alerts(undefined, 'production').serverError({
      method: 'POST',
      path: '/api/v1/orders',
      status: 500,
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('send one message per failure per minute, not one per request', () => {
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('ok', { status: 200 }));
    const alerts = new Alerts('https://hooks.example/abc', 'production');

    // Different order ids, same broken route: one alert.
    alerts.serverError({ method: 'GET', path: '/api/v1/orders/CL-2612-00001', status: 500 });
    alerts.serverError({ method: 'GET', path: '/api/v1/orders/CL-2612-00002', status: 500 });
    alerts.serverError({
      method: 'GET',
      path: '/api/v1/admin/orders/01a23813-a519-7080-9ceb-086d94bf21eb',
      status: 500,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('say which route and request, and nothing about the payload', () => {
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('ok', { status: 200 }));

    new Alerts('https://hooks.example/abc', 'production').serverError({
      method: 'POST',
      path: '/api/v1/orders?email=someone@example.com',
      status: 502,
      requestId: 'req-123456789',
    });

    const body = JSON.parse(fetchSpy.mock.calls[0]![1]!.body as string) as {
      text: string;
      content: string;
    };

    expect(body.text).toContain('POST /api/v1/orders answered 502');
    expect(body.text).toContain('req-123456789');
    // The query string can carry personal data; it never reaches the channel.
    expect(body.text).not.toContain('someone@example.com');
    // Same text under both names, for Slack and Discord alike.
    expect(body.content).toBe(body.text);
  });
});
