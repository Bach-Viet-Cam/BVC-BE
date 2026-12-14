import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { NextFunction, Request, Response } from 'express';
import AppError from '../utils/AppError.ts';
import { rateLimit } from './RateLimitMiddleware.ts';

function call(handler: ReturnType<typeof rateLimit>, ip: string) {
  const headers: Record<string, string> = {};
  const response = { setHeader: (name: string, value: string) => { headers[name] = value; } } as unknown as Response;
  let passed: unknown = 'not-called';
  handler({ ip, socket: {} } as unknown as Request, response, ((error?: unknown) => { passed = error; }) as NextFunction);
  return { error: passed, headers };
}

describe('rateLimit', () => {
  it('cho qua đến đúng giới hạn rồi trả 429 kèm Retry-After', () => {
    const handler = rateLimit({ name: 't', windowMs: 60_000, max: 3, now: () => 0 });
    for (let i = 0; i < 3; i += 1) assert.equal(call(handler, '1.1.1.1').error, undefined);
    const blocked = call(handler, '1.1.1.1');
    assert.ok(blocked.error instanceof AppError);
    assert.equal((blocked.error as AppError).statusCode, 429);
    assert.equal(blocked.headers['Retry-After'], '60');
  });

  it('đếm riêng từng IP', () => {
    const handler = rateLimit({ name: 't', windowMs: 60_000, max: 1, now: () => 0 });
    assert.equal(call(handler, '1.1.1.1').error, undefined);
    assert.equal(call(handler, '2.2.2.2').error, undefined);
    assert.ok(call(handler, '1.1.1.1').error instanceof AppError);
  });

  it('mở lại sau khi hết khung thời gian', () => {
    let clock = 0;
    const handler = rateLimit({ name: 't', windowMs: 60_000, max: 1, now: () => clock });
    call(handler, '1.1.1.1');
    assert.ok(call(handler, '1.1.1.1').error instanceof AppError);
    clock = 60_000;
    assert.equal(call(handler, '1.1.1.1').error, undefined);
  });
});
