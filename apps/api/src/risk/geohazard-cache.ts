import type { Prisma, PrismaClient } from "@prisma/client";
import { gridKey } from "@vulkas/shared";
import { prisma } from "../db";
import { getMagmaClient } from "../magma";
import { getPostmanSnapshot } from "../magma/snapshot";
import { hasMagmaCredentials } from "../magma/sources";

/** TTL cache geohazard per kotak grid ~220 m (R-GRID: 24 jam). */
export const GEOHAZARD_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/** Usia maksimal sebelum entri geohazard_cache dibersihkan (Job J8: 7 hari). */
export const GEOHAZARD_PURGE_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface GeohazardCacheRecord {
  gridKey: string;
  payload: Record<string, unknown>;
  fetchedAt: Date;
}

export interface GeohazardCacheStore {
  get(key: string): Promise<GeohazardCacheRecord | null>;
  upsert(
    key: string,
    payload: Record<string, unknown>,
    fetchedAt: Date,
  ): Promise<GeohazardCacheRecord>;
  purgeOlderThan(cutoff: Date): Promise<number>;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Mengekstrak objek `data` dari respons `/api/public/geohazard/my-location`.
 * Mendukung bentuk `{ success: true, data: { ... } }` maupun objek polos.
 */
export function unwrapGeohazardPayload(
  raw: unknown,
): Record<string, unknown> | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const nestedData = asRecord(obj.data);
  if (nestedData) return nestedData;
  return obj;
}

export function createPrismaGeohazardCacheStore(
  db: PrismaClient = prisma,
): GeohazardCacheStore {
  return {
    async get(key) {
      const row = await db.geohazardCache.findUnique({
        where: { gridKey: key },
      });
      if (!row) return null;
      const payload = asRecord(row.payload);
      if (!payload) return null;
      return {
        gridKey: row.gridKey,
        payload,
        fetchedAt: row.fetchedAt,
      };
    },

    async upsert(key, payload, fetchedAt) {
      const row = await db.geohazardCache.upsert({
        where: { gridKey: key },
        create: {
          gridKey: key,
          payload: payload as Prisma.InputJsonValue,
          fetchedAt,
        },
        update: {
          payload: payload as Prisma.InputJsonValue,
          fetchedAt,
        },
      });
      return {
        gridKey: row.gridKey,
        payload: asRecord(row.payload) ?? payload,
        fetchedAt: row.fetchedAt,
      };
    },

    async purgeOlderThan(cutoff) {
      const result = await db.geohazardCache.deleteMany({
        where: { fetchedAt: { lt: cutoff } },
      });
      return result.count;
    },
  };
}

export interface MemoryGeohazardCacheStore extends GeohazardCacheStore {
  seed(key: string, payload: Record<string, unknown>, fetchedAt?: Date): void;
  size(): number;
}

export function createMemoryGeohazardCacheStore(): MemoryGeohazardCacheStore {
  const map = new Map<string, GeohazardCacheRecord>();

  return {
    seed(key, payload, fetchedAt = new Date()) {
      map.set(key, { gridKey: key, payload, fetchedAt });
    },

    size() {
      return map.size;
    },

    async get(key) {
      return map.get(key) ?? null;
    },

    async upsert(key, payload, fetchedAt) {
      const rec: GeohazardCacheRecord = { gridKey: key, payload, fetchedAt };
      map.set(key, rec);
      return rec;
    },

    async purgeOlderThan(cutoff) {
      let deleted = 0;
      for (const [k, v] of map.entries()) {
        if (v.fetchedAt.getTime() < cutoff.getTime()) {
          map.delete(k);
          deleted += 1;
        }
      }
      return deleted;
    },
  };
}

export type GeohazardUpstreamFetcher = (
  lat: number,
  lng: number,
) => Promise<Record<string, unknown> | null>;

export async function defaultGeohazardUpstreamFetcher(
  lat: number,
  lng: number,
): Promise<Record<string, unknown> | null> {
  if (hasMagmaCredentials()) {
    try {
      const raw = await getMagmaClient().publicJson<unknown>(
        "/api/public/geohazard/my-location",
        { lat: String(lat), lng: String(lng) },
      );
      const unwrapped = unwrapGeohazardPayload(raw);
      if (unwrapped) return unwrapped;
    } catch {
      // Jatuh mulus ke snapshot lokal bila upstream gangguan
    }
  }

  const snap = getPostmanSnapshot().myLocation(lat, lng);
  return unwrapGeohazardPayload(snap);
}

export interface GeohazardCacheManagerOptions {
  store?: GeohazardCacheStore;
  fetcher?: GeohazardUpstreamFetcher;
  ttlMs?: number;
  now?: () => number;
}

export interface GeohazardLookupResult {
  gridKey: string;
  payload: Record<string, unknown> | null;
  fetchedAt: Date | null;
  fromCache: boolean;
  stale: boolean;
}

export interface GeohazardCacheManager {
  /** Jalur baca murni (TIDAK PERNAH memanggil HTTP eksternal). */
  getCachedOnly(lat: number, lng: number): Promise<GeohazardLookupResult>;
  /**
   * Jalur tulis / simulasi: memakai cache bila belum kedaluwarsa (< 24 jam),
   * atau memanggil `/api/public/geohazard/my-location` via backend dengan
   * single-flight deduplication per gridKey.
   */
  ensureFresh(lat: number, lng: number): Promise<GeohazardLookupResult>;
  /** Membersihkan entri cache lebih tua dari 7 hari (Job J8). */
  purgeExpired(maxAgeMs?: number): Promise<number>;
}

export function createGeohazardCacheManager(
  options: GeohazardCacheManagerOptions = {},
): GeohazardCacheManager {
  const store = options.store ?? createPrismaGeohazardCacheStore();
  const fetcher = options.fetcher ?? defaultGeohazardUpstreamFetcher;
  const ttlMs = options.ttlMs ?? GEOHAZARD_CACHE_TTL_MS;
  const now = options.now ?? (() => Date.now());

  const inflight = new Map<string, Promise<GeohazardLookupResult>>();

  function isFresh(record: GeohazardCacheRecord, nowMs: number): boolean {
    return nowMs - record.fetchedAt.getTime() < ttlMs;
  }

  return {
    async getCachedOnly(lat, lng) {
      const key = gridKey(lat, lng);
      const existing = await store.get(key);
      if (!existing) {
        return {
          gridKey: key,
          payload: null,
          fetchedAt: null,
          fromCache: false,
          stale: false,
        };
      }
      return {
        gridKey: key,
        payload: existing.payload,
        fetchedAt: existing.fetchedAt,
        fromCache: true,
        stale: !isFresh(existing, now()),
      };
    },

    async ensureFresh(lat, lng) {
      const key = gridKey(lat, lng);
      const running = inflight.get(key);
      if (running) return running;

      const promise = (async (): Promise<GeohazardLookupResult> => {
        const nowMs = now();
        const existing = await store.get(key);
        if (existing && isFresh(existing, nowMs)) {
          return {
            gridKey: key,
            payload: existing.payload,
            fetchedAt: existing.fetchedAt,
            fromCache: true,
            stale: false,
          };
        }

        try {
          const freshPayload = await fetcher(lat, lng);
          if (freshPayload) {
            const fetchedAt = new Date(now());
            const saved = await store.upsert(key, freshPayload, fetchedAt);
            return {
              gridKey: key,
              payload: saved.payload,
              fetchedAt: saved.fetchedAt,
              fromCache: false,
              stale: false,
            };
          }
        } catch {
          // Jangan pernah menghapus cache lama bila upstream gagal (Bagian 9.3)
        }

        if (existing) {
          return {
            gridKey: key,
            payload: existing.payload,
            fetchedAt: existing.fetchedAt,
            fromCache: true,
            stale: true,
          };
        }

        return {
          gridKey: key,
          payload: null,
          fetchedAt: null,
          fromCache: false,
          stale: true,
        };
      })().finally(() => {
        inflight.delete(key);
      });

      inflight.set(key, promise);
      return promise;
    },

    async purgeExpired(maxAgeMs = GEOHAZARD_PURGE_AGE_MS) {
      const cutoff = new Date(now() - maxAgeMs);
      return store.purgeOlderThan(cutoff);
    },
  };
}
