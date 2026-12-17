import { describe, expect, it } from 'vitest';
import { KeyedLimiter, TokenBucket } from './rateLimit';

/** A clock the test moves by hand. */
function clock(start = 0) {
  let time = start;
  return {
    now: () => time,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

describe('TokenBucket', () => {
  it('allows a burst, then refuses', () => {
    const bucket = new TokenBucket(3, 1, clock().now);
    expect([bucket.take(), bucket.take(), bucket.take(), bucket.take()]).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  it('refills at its steady rate', () => {
    const time = clock();
    const bucket = new TokenBucket(2, 2, time.now);
    bucket.take();
    bucket.take();
    time.advance(499);
    expect(bucket.take()).toBe(false);
    time.advance(1);
    expect(bucket.take()).toBe(true);
  });

  it('never holds more than it can', () => {
    const time = clock();
    const bucket = new TokenBucket(2, 10, time.now);
    time.advance(60_000);
    expect([bucket.take(), bucket.take(), bucket.take()]).toEqual([true, true, false]);
  });

  it('is idle once it has refilled', () => {
    const time = clock();
    const bucket = new TokenBucket(1, 1, time.now);
    expect(bucket.idle).toBe(true);
    bucket.take();
    expect(bucket.idle).toBe(false);
    time.advance(1000);
    expect(bucket.idle).toBe(true);
  });
});

describe('KeyedLimiter', () => {
  it('limits each key on its own', () => {
    const limiter = new KeyedLimiter(1, 1, clock().now);
    expect(limiter.take('a')).toBe(true);
    expect(limiter.take('a')).toBe(false);
    expect(limiter.take('b')).toBe(true);
  });

  it('forgets keys that have recovered, so it does not grow without end', () => {
    const time = clock();
    const limiter = new KeyedLimiter(1, 1, time.now);
    limiter.take('a');
    limiter.take('b');
    limiter.sweep();
    expect(limiter.size).toBe(2);
    time.advance(1000);
    limiter.sweep();
    expect(limiter.size).toBe(0);
  });
});
