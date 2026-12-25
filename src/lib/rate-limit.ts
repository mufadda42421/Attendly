/** Simple in-process sliding-window rate limiter. Good for a single server node. */

type Bucket = number[];

const store = new Map<string, Bucket>();
let lastPrune = Date.now();

function prune(now: number) {
  if (now - lastPrune < 60000) return;
  lastPrune = now;
  for (const [key, hits] of store) {
    const fresh = hits.filter((t) => now - t < 15 * 60000);
    if (fresh.length === 0) store.delete(key);
    else store.set(key, fresh);
  }
}

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  prune(now);
  const hits = (store.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - hits[0])) / 1000));
    store.set(key, hits);
    return { ok: false, remaining: 0, retryAfterSeconds };
  }
  hits.push(now);
  store.set(key, hits);
  return { ok: true, remaining: limit - hits.length, retryAfterSeconds: 0 };
}

export function resetRateLimit(key: string) {
  store.delete(key);
}
