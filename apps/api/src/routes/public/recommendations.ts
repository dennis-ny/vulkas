import type { RecommendationCategory } from "@prisma/client";
import { Hono } from "hono";
import { createRateLimiter, type RateLimiterOptions } from "../../middleware";
import {
  createPrismaPublicRecommendationsStore,
  PIC_RECOMMENDATION_ID_RE,
  type PublicRecommendationsStore,
} from "../operator/pic-ops-store";

/** Batas laju endpoint publik (Bagian 13: 60 req/menit per IP). */
export const PUBLIC_RECOMMENDATIONS_RATE_LIMIT = 60;
export const PUBLIC_RECOMMENDATIONS_WINDOW_MS = 60_000;

const VALID_CATEGORIES = new Set<RecommendationCategory>([
  "VAR",
  "VEN",
  "GERAKAN_TANAH",
  "GEMPA_BUMI",
]);

export interface PublicRecommendationsRoutesOptions {
  store?: PublicRecommendationsStore;
  rateLimit?: Partial<RateLimiterOptions>;
  now?: () => number;
}

export function createPublicRecommendationsRoutes(
  options: PublicRecommendationsRoutesOptions = {},
) {
  const store = options.store ?? createPrismaPublicRecommendationsStore();
  const now = options.now ?? (() => Date.now());
  const router = new Hono();

  router.use(
    "*",
    createRateLimiter({
      limit: options.rateLimit?.limit ?? PUBLIC_RECOMMENDATIONS_RATE_LIMIT,
      windowMs: options.rateLimit?.windowMs ?? PUBLIC_RECOMMENDATIONS_WINDOW_MS,
      trustProxy: options.rateLimit?.trustProxy,
      getDirectIp: options.rateLimit?.getDirectIp,
      keyGenerator: options.rateLimit?.keyGenerator,
      now: options.rateLimit?.now ?? now,
    }),
  );

  router.get("/", async (c) => {
    const rawCat = c.req.query("category");
    const categories: RecommendationCategory[] = [];
    if (rawCat && rawCat.trim().length > 0) {
      for (const part of rawCat.split(",")) {
        const val = part.trim() as RecommendationCategory;
        if (!VALID_CATEGORIES.has(val)) {
          return c.json(
            {
              error: "VALIDATION_ERROR",
              message: `Kategori '${part.trim()}' tidak dikenal.`,
            },
            400,
          );
        }
        if (!categories.includes(val)) categories.push(val);
      }
    }

    const q = c.req.query("q")?.trim() || undefined;
    if (q && q.length > 100) {
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message: "Kata kunci pencarian maksimal 100 karakter.",
        },
        400,
      );
    }

    const pageRaw = (c.req.query("page") ?? "1").trim();
    if (!/^\d+$/.test(pageRaw) || Number(pageRaw) < 1) {
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message: "Parameter 'page' harus bilangan bulat >= 1.",
        },
        400,
      );
    }

    const result = await store.listPublicRecommendations(
      {
        categories,
        q,
        page: Number(pageRaw),
      },
      new Date(now()),
    );

    return c.json(result);
  });

  router.get("/:id", async (c) => {
    const id = c.req.param("id");
    if (!PIC_RECOMMENDATION_ID_RE.test(id)) {
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message: "Format ID rekomendasi tidak valid.",
        },
        400,
      );
    }

    const detail = await store.getPublicRecommendationById(id, new Date(now()));
    if (!detail) {
      return c.json(
        {
          error: "NOT_FOUND",
          message: "Rekomendasi tidak ditemukan.",
        },
        404,
      );
    }

    return c.json(detail);
  });

  return router;
}
