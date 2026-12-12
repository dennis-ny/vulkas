import type { PrismaClient } from "@prisma/client";
import { indonesiaLatSchema, indonesiaLngSchema } from "@vulkas/shared";
import { Hono } from "hono";
import { z } from "zod";
import { prisma } from "../../db";
import { buildSources } from "../../magma/sources";
import { createRateLimiter, type RateLimiterOptions } from "../../middleware";
import {
  buildRiskProfile,
  createGeohazardCacheManager,
  type GeohazardCacheManager,
  type RiskVolcanoRecord,
} from "../../risk";

/** Batas laju simulasi publik GET /api/public/risk (Bagian 13: 20 req/menit per IP). */
export const PUBLIC_RISK_RATE_LIMIT = 20;
export const PUBLIC_RISK_WINDOW_MS = 60_000;

const riskQuerySchema = z.object({
  lat: z.coerce.number().pipe(indonesiaLatSchema),
  lng: z.coerce.number().pipe(indonesiaLngSchema),
});

export interface PublicRiskStore {
  listVolcanoesWithRecommendations(): Promise<RiskVolcanoRecord[]>;
  getStaleSources(): Promise<string[]>;
}

function asJsonRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function createPrismaPublicRiskStore(
  db: PrismaClient = prisma,
): PublicRiskStore {
  return {
    async listVolcanoesWithRecommendations() {
      const rows = await db.volcano.findMany({
        include: {
          recommendations: {
            orderBy: { publishedAt: "desc" },
            take: 1,
          },
        },
      });
      return rows.map((v) => {
        const latest = v.recommendations[0] ?? null;
        return {
          code: v.code,
          name: v.name,
          nameNorm: v.nameNorm,
          lat: v.lat,
          lng: v.lng,
          statusLevel: v.statusLevel,
          statusLabel: v.statusLabel,
          statusSince: v.statusSince,
          fetchedAt: v.fetchedAt,
          latestRecommendation: latest
            ? {
                source: latest.source,
                sourceRef: latest.sourceRef,
                publishedAt: latest.publishedAt,
                recommendation: latest.recommendation,
                extracted: asJsonRecord(latest.extracted),
                extractionStatus: latest.extractionStatus,
              }
            : null,
        };
      });
    },

    async getStaleSources() {
      const rows = await db.syncState.findMany({
        where: { consecutiveFails: { gte: 2 } },
        select: { job: true },
        orderBy: { job: "asc" },
      });
      return rows.map((r) => r.job);
    },
  };
}

export interface MemoryPublicRiskStore extends PublicRiskStore {
  setVolcanoes(volcanoes: RiskVolcanoRecord[]): void;
  setStaleSources(sources: string[]): void;
}

export function createMemoryPublicRiskStore(): MemoryPublicRiskStore {
  let volcanoes: RiskVolcanoRecord[] = [];
  let staleSources: string[] = [];

  return {
    setVolcanoes(list) {
      volcanoes = [...list];
    },
    setStaleSources(list) {
      staleSources = [...list];
    },
    async listVolcanoesWithRecommendations() {
      return [...volcanoes];
    },
    async getStaleSources() {
      return [...staleSources];
    },
  };
}

export interface PublicRiskRoutesOptions {
  store?: PublicRiskStore;
  geohazardCache?: GeohazardCacheManager;
  rateLimit?: Partial<RateLimiterOptions>;
  now?: () => number;
}

export function createPublicRiskRoutes(options: PublicRiskRoutesOptions = {}) {
  const store = options.store ?? createPrismaPublicRiskStore();
  const geohazardCache =
    options.geohazardCache ?? createGeohazardCacheManager();
  const now = options.now ?? (() => Date.now());

  const router = new Hono();

  router.use(
    "/risk",
    createRateLimiter({
      limit: options.rateLimit?.limit ?? PUBLIC_RISK_RATE_LIMIT,
      windowMs: options.rateLimit?.windowMs ?? PUBLIC_RISK_WINDOW_MS,
      trustProxy: options.rateLimit?.trustProxy,
      getDirectIp: options.rateLimit?.getDirectIp,
      keyGenerator: options.rateLimit?.keyGenerator,
      now: options.rateLimit?.now ?? now,
    }),
  );

  router.get("/risk", async (c) => {
    const rawLat = c.req.query("lat");
    const rawLng = c.req.query("lng");

    if (
      rawLat === undefined ||
      rawLng === undefined ||
      rawLat.trim() === "" ||
      rawLng.trim() === ""
    ) {
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message:
            "Parameter query lat dan lng wajib diisi dalam wilayah Indonesia.",
        },
        400,
      );
    }

    const parsed = riskQuerySchema.safeParse({ lat: rawLat, lng: rawLng });
    if (!parsed.success) {
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message:
            parsed.error.issues[0]?.message ??
            "Koordinat harus berada di wilayah Indonesia (lat -11.5..6.5, lng 94.5..141.5).",
        },
        400,
      );
    }

    const { lat, lng } = parsed.data;
    const [geo, volcanoes, staleSources] = await Promise.all([
      geohazardCache.ensureFresh(lat, lng),
      store.listVolcanoesWithRecommendations(),
      store.getStaleSources(),
    ]);

    const riskProfile = buildRiskProfile(lat, lng, {
      geohazardPayload: geo.payload,
      geohazardFetchedAt: geo.fetchedAt,
      volcanoes,
    });

    let latestUpdated: Date | null = geo.fetchedAt;
    for (const v of volcanoes) {
      if (!latestUpdated || v.fetchedAt.getTime() > latestUpdated.getTime()) {
        latestUpdated = v.fetchedAt;
      }
    }

    const combinedStaleSources = geo.stale
      ? Array.from(new Set([...staleSources, "geohazard"]))
      : staleSources;

    const sources = buildSources({
      updatedAt: latestUpdated ?? new Date(now()),
      stale: combinedStaleSources.length > 0,
      staleSources: combinedStaleSources,
    });

    return c.json({
      risk_profile: riskProfile,
      cache: {
        grid_key: geo.gridKey,
        from_cache: geo.fromCache,
        fetched_at: geo.fetchedAt ? geo.fetchedAt.toISOString() : null,
      },
      sources,
    });
  });

  return router;
}
