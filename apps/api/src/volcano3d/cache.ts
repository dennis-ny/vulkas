export const MAX_STALE_MS = 6 * 60 * 60 * 1000; // 6 jam

export interface CacheEntry<T> {
  value: T;
  fetchedAt: number;
  expiresAt: number;
}

export interface CacheResult<T> {
  value: T;
  fetchedAt: number;
  ttlMs: number;
  stale: boolean;
  error?: unknown;
}

/**
 * In-memory TTL cache dengan LRU eviction, single-flight deduplication,
 * dan fallback stale-while-error (maks. 6 jam) sesuai Bagian 8 spec 3D.
 */
export class TtlCache {
  private readonly entries = new Map<string, CacheEntry<unknown>>();
  private readonly inflight = new Map<string, Promise<CacheResult<unknown>>>();

  constructor(
    private readonly maxEntries = 800,
    private readonly now: () => number = () => Date.now(),
  ) {}

  async get<T>(
    key: string,
    ttlMs: number,
    loader: () => Promise<T>,
  ): Promise<CacheResult<T>> {
    const current = this.now();
    const existing = this.entries.get(key) as CacheEntry<T> | undefined;
    if (existing && existing.expiresAt > current) {
      return {
        value: existing.value,
        fetchedAt: existing.fetchedAt,
        ttlMs,
        stale: false,
      };
    }

    const pending = this.inflight.get(key) as
      | Promise<CacheResult<T>>
      | undefined;
    if (pending) return pending;

    const promise = (async (): Promise<CacheResult<T>> => {
      try {
        const value = await loader();
        const fetchedAt = this.now();
        this.set(key, { value, fetchedAt, expiresAt: fetchedAt + ttlMs });
        return { value, fetchedAt, ttlMs, stale: false };
      } catch (err) {
        const errCode =
          typeof err === "object" && err !== null && "code" in err
            ? (err as { code?: unknown }).code
            : undefined;
        if (
          existing &&
          this.now() - existing.fetchedAt < MAX_STALE_MS &&
          errCode !== "NOT_FOUND" &&
          errCode !== "BAD_REQUEST"
        ) {
          return {
            value: existing.value,
            fetchedAt: existing.fetchedAt,
            ttlMs,
            stale: true,
            error: err,
          };
        }
        throw err;
      } finally {
        this.inflight.delete(key);
      }
    })();

    this.inflight.set(key, promise as Promise<CacheResult<unknown>>);
    return promise;
  }

  private set(key: string, entry: CacheEntry<unknown>): void {
    this.entries.delete(key);
    this.entries.set(key, entry);
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  clear(): void {
    this.entries.clear();
    this.inflight.clear();
  }
}
