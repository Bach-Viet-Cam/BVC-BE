import type { NextFunction, Request, RequestHandler, Response } from 'express';
import AppError from '../utils/AppError.ts';

interface RateLimitOptions {
  // Tên nhóm giới hạn; mỗi nhóm đếm riêng
  name: string;
  windowMs: number;
  max: number;
  now?: () => number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const CLEANUP_EVERY_MS = 60_000;

export const RATE_LIMIT_MESSAGE = (seconds: number): string =>
  `Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau ${seconds} giây.`;

// Giới hạn số request theo IP trong một khung thời gian cố định (bộ nhớ trong tiến trình, đủ cho một instance BE).
// Vượt giới hạn thì trả 429 kèm Retry-After.
export function rateLimit({ name, windowMs, max, now = Date.now }: RateLimitOptions): RequestHandler {
  const buckets = new Map<string, Bucket>();
  let lastCleanup = now();

  return function rateLimitMiddleware(request: Request, response: Response, next: NextFunction): void {
    const current = now();
    if (current - lastCleanup >= CLEANUP_EVERY_MS) {
      for (const [key, bucket] of buckets) if (bucket.resetAt <= current) buckets.delete(key);
      lastCleanup = current;
    }

    const key = `${name}:${request.ip ?? request.socket.remoteAddress ?? 'unknown'}`;
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= current) {
      bucket = { count: 0, resetAt: current + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;

    const remaining = Math.max(0, max - bucket.count);
    const resetSec = Math.max(1, Math.ceil((bucket.resetAt - current) / 1000));
    response.setHeader('RateLimit-Limit', String(max));
    response.setHeader('RateLimit-Remaining', String(remaining));
    response.setHeader('RateLimit-Reset', String(resetSec));

    if (bucket.count > max) {
      response.setHeader('Retry-After', String(resetSec));
      return next(new AppError(RATE_LIMIT_MESSAGE(resetSec), 429));
    }
    return next();
  };
}
