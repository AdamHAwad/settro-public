interface RateWindow {
  count: number;
  resetAt: number;
}

interface RateEntry {
  minute: RateWindow;
  day: RateWindow;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * 60_000;
const MAX_PER_MINUTE = 30;
const MAX_PER_DAY = 300;

export class DualWindowRateLimiter {
  private readonly store = new Map<string, RateEntry>();

  check(key: string, now = Date.now()): RateLimitResult {
    const entry = this.store.get(key) || {
      minute: { count: 0, resetAt: now + MINUTE_MS },
      day: { count: 0, resetAt: now + DAY_MS },
    };

    if (entry.minute.resetAt <= now) {
      entry.minute = { count: 0, resetAt: now + MINUTE_MS };
    }

    if (entry.day.resetAt <= now) {
      entry.day = { count: 0, resetAt: now + DAY_MS };
    }

    entry.minute.count += 1;
    entry.day.count += 1;
    this.store.set(key, entry);

    if (entry.minute.count > MAX_PER_MINUTE) {
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil((entry.minute.resetAt - now) / 1000),
      };
    }

    if (entry.day.count > MAX_PER_DAY) {
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil((entry.day.resetAt - now) / 1000),
      };
    }

    return {
      allowed: true,
      retryAfterSeconds: 0,
    };
  }
}
