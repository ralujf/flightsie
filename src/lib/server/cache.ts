/**
 * Tiny in-memory TTL cache with single-flight dedupe.
 *
 * Next.js route handlers run in a long-lived Node process, so module-level
 * caches are shared across requests. Entries stay in the map after expiry so
 * callers can fall back to a stale snapshot when an upstream fails; eviction is
 * insertion-ordered (oldest first) once `maxEntries` is exceeded.
 */

export interface CacheEntry<T> {
  value: T;
  storedAt: number;
  expiresAt: number;
}

interface InflightEntry<T> {
  promise: Promise<T>;
}

export class MemoryCache<T> {
  private readonly entries = new Map<string, CacheEntry<T>>();
  private readonly inflight = new Map<string, InflightEntry<T>>();

  constructor(private readonly maxEntries = 500) {}

  /** Returns the cached value only when it is still within its TTL. */
  get(key: string, now = Date.now()): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now) return undefined;
    return entry.value;
  }

  /** Returns the latest value even if its TTL has elapsed (for stale fallback). */
  peek(key: string): { value: T; storedAt: number; expiresAt: number } | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    return { value: entry.value, storedAt: entry.storedAt, expiresAt: entry.expiresAt };
  }

  set(key: string, value: T, ttlMs: number, now = Date.now()): void {
    this.entries.delete(key);
    this.entries.set(key, {
      value,
      storedAt: now,
      expiresAt: now + Math.max(0, ttlMs),
    });
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next();
      if (oldest.done) break;
      this.entries.delete(oldest.value);
    }
  }

  delete(key: string): void {
    this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
    this.inflight.clear();
  }

  /**
   * Returns a fresh cached value when available, otherwise runs `loader` once
   * per key (concurrent callers share the same promise) and caches the result.
   */
  async getOrLoad(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
    const cached = this.get(key);
    if (cached !== undefined) return cached;

    const existing = this.inflight.get(key);
    if (existing) return existing.promise;

    const promise = (async () => {
      try {
        const value = await loader();
        this.set(key, value, ttlMs);
        return value;
      } finally {
        this.inflight.delete(key);
      }
    })();

    this.inflight.set(key, { promise });
    return promise;
  }
}

/** Deduplicates concurrent async work by key without storing the result. */
export async function singleFlight<T>(
  inflight: Map<string, Promise<T>>,
  key: string,
  loader: () => Promise<T>,
): Promise<T> {
  const existing = inflight.get(key);
  if (existing) return existing;

  const promise = (async () => {
    try {
      return await loader();
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, promise);
  return promise;
}
