import { zValidator } from "@hono/zod-validator";
import type { RecommendationCategory, WorkPriority } from "@prisma/client";
import { Hono, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import {
  createRateLimiter,
  isProductionCookieMode,
  requireOperator,
  type VulkasSessionVariables,
} from "../../middleware";
import {
  createOperatorSessionMiddleware,
  type OperatorRoutesOptions,
} from "./auth";
import {
  createPrismaOperatorPicStore,
  type OperatorPicStore,
  type RecommendationQueueFilter,
} from "./pic-store";

export const RECOMMENDATION_ID_RE =
  /^(VAR|VEN|GT|GEMPA)-[A-Za-z0-9-]{1,80}$/;

const MAX_JSON_BODY_BYTES = 32 * 1024;

const VALID_QUEUES = new Set<RecommendationQueueFilter>([
  "proposed",
  "needs_review",
  "approved",
  "pending_proposal",
  "all",
]);

const VALID_CATEGORIES = new Set<RecommendationCategory>([
  "VAR",
  "VEN",
  "GERAKAN_TANAH",
  "GEMPA_BUMI",
]);

const VALID_PRIORITIES = new Set<WorkPriority>([
  "Kritis",
  "Tinggi",
  "Sedang",
  "Rendah",
]);

const recommendationIdSchema = z
  .string()
  .trim()
  .regex(RECOMMENDATION_ID_RE, "Format ID rekomendasi tidak valid.");

const approveBodySchema = z
  .object({
    version: z
      .number()
      .int("Versi harus bilangan bulat.")
      .min(1, "Versi minimal 1."),
  })
  .strict();

const approveBulkBodySchema = z
  .object({
    items: z
      .array(
        z
          .object({
            id: recommendationIdSchema,
            version: z.number().int().min(1),
          })
          .strict(),
      )
      .min(1, "Minimal 1 item wajib dipilih.")
      .max(50, "Maksimal 50 item per persetujuan massal."),
  })
  .strict();

const updateAssignmentBodySchema = z
  .object({
    version: z
      .number()
      .int("Versi harus bilangan bulat.")
      .min(1, "Versi minimal 1."),
    primary_agency_id: z
      .string()
      .trim()
      .min(1, "PIC utama wajib dipilih.")
      .max(64),
    support_agency_ids: z
      .array(z.string().trim().min(1).max(64))
      .max(3, "Instansi pendukung maksimal 3.")
      .refine((arr) => new Set(arr).size === arr.length, {
        message: "Instansi pendukung tidak boleh duplikat.",
      }),
    priority: z.enum(["Kritis", "Tinggi", "Sedang", "Rendah"]),
    sla_target: z
      .string()
      .trim()
      .min(1, "Target SLA wajib diisi.")
      .max(40, "Target SLA maksimal 40 karakter."),
    point_owners: z.array(z.string().trim().min(1).max(64).nullable()),
    extra_actions: z
      .array(
        z
          .object({
            agency_id: z.string().trim().min(1).max(64),
            text: z
              .string()
              .trim()
              .min(1, "Teks tindak lanjut wajib diisi.")
              .max(200, "Teks tindak lanjut maksimal 200 karakter.")
              .refine((v) => !/<[^>]*>/.test(v), {
                message: "Teks tindak lanjut tidak boleh mengandung tag HTML.",
              }),
          })
          .strict(),
      )
      .max(5, "Tindak lanjut tambahan maksimal 5."),
    note: z
      .string()
      .trim()
      .max(500, "Catatan maksimal 500 karakter.")
      .nullable()
      .optional(),
  })
  .strict()
  .refine(
    (data) => !data.support_agency_ids.includes(data.primary_agency_id),
    {
      message: "Instansi pendukung tidak boleh sama dengan PIC utama.",
    },
  );

const proposalsBodySchema = z
  .object({
    recommendation_ids: z
      .array(recommendationIdSchema)
      .min(1, "Minimal 1 ID rekomendasi wajib dipilih.")
      .max(30, "Maksimal 30 rekomendasi per permintaan usulan ulang."),
    include_approved: z.boolean().optional().default(false),
  })
  .strict();

export interface OperatorPicRoutesOptions extends OperatorRoutesOptions {
  picStore?: OperatorPicStore;
  operatorRateLimit?: number;
  proposalsRateLimit?: number;
}

type PicRouterEnv = {
  Variables: Partial<VulkasSessionVariables> & {
    operatorTokenHash?: Buffer | null;
  };
};

function createJsonBodyLimitMiddleware(): MiddlewareHandler {
  return bodyLimit({
    maxSize: MAX_JSON_BODY_BYTES,
    onError: (c) =>
      c.json(
        {
          error: "PAYLOAD_TOO_LARGE",
          message: "Ukuran body JSON melebihi batas maksimal 32 KB.",
        },
        413,
      ),
  });
}

function attachOperatorGuards(
  router: Hono<PicRouterEnv>,
  options: OperatorPicRoutesOptions,
  rateLimit: { limit: number; windowMs: number },
) {
  const isProd = options.isProd ?? isProductionCookieMode();
  const now = options.now ?? (() => Date.now());

  router.use(
    "*",
    createOperatorSessionMiddleware({ ...options, isProd, now }),
  );
  router.use("*", requireOperator());
  router.use(
    "*",
    createRateLimiter({
      limit: rateLimit.limit,
      windowMs: rateLimit.windowMs,
      trustProxy: options.trustProxy,
      getDirectIp: options.getDirectIp,
      now,
      keyGenerator: (c) => {
        const op = c.get("operator");
        return op ? `op:${op.id}` : "op:anon";
      },
    }),
  );
}

function parseListQuery(raw: Record<string, string | undefined>):
  | {
      ok: true;
      params: {
        queue: RecommendationQueueFilter;
        categories: RecommendationCategory[];
        priorities: WorkPriority[];
        agency?: string;
        q?: string;
        archived: boolean;
        page: number;
      };
    }
  | { ok: false; message: string } {
  const queueRaw = (raw.queue ?? "all").trim();
  if (!VALID_QUEUES.has(queueRaw as RecommendationQueueFilter)) {
    return { ok: false, message: "Parameter filter 'queue' tidak valid." };
  }

  const categories: RecommendationCategory[] = [];
  if (raw.category && raw.category.trim().length > 0) {
    for (const part of raw.category.split(",")) {
      const val = part.trim() as RecommendationCategory;
      if (!VALID_CATEGORIES.has(val)) {
        return {
          ok: false,
          message: `Kategori '${part.trim()}' tidak dikenal.`,
        };
      }
      if (!categories.includes(val)) categories.push(val);
    }
  }

  const priorities: WorkPriority[] = [];
  if (raw.priority && raw.priority.trim().length > 0) {
    for (const part of raw.priority.split(",")) {
      const val = part.trim() as WorkPriority;
      if (!VALID_PRIORITIES.has(val)) {
        return {
          ok: false,
          message: `Prioritas '${part.trim()}' tidak dikenal.`,
        };
      }
      if (!priorities.includes(val)) priorities.push(val);
    }
  }

  const agency = raw.agency?.trim() || undefined;
  if (agency && agency.length > 64) {
    return { ok: false, message: "Parameter 'agency' terlalu panjang." };
  }

  const q = raw.q?.trim() || undefined;
  if (q && q.length > 100) {
    return { ok: false, message: "Kata kunci pencarian maksimal 100 karakter." };
  }

  const archivedRaw = (raw.archived ?? "0").trim().toLowerCase();
  if (!["0", "1", "true", "false"].includes(archivedRaw)) {
    return { ok: false, message: "Parameter 'archived' harus 0 atau 1." };
  }
  const archived = archivedRaw === "1" || archivedRaw === "true";

  const pageRaw = (raw.page ?? "1").trim();
  if (!/^\d+$/.test(pageRaw) || Number(pageRaw) < 1) {
    return { ok: false, message: "Parameter 'page' harus bilangan bulat >= 1." };
  }

  return {
    ok: true,
    params: {
      queue: queueRaw as RecommendationQueueFilter,
      categories,
      priorities,
      agency,
      q,
      archived,
      page: Number(pageRaw),
    },
  };
}

export function createOperatorRecommendationsRoutes(
  options: OperatorPicRoutesOptions = {},
) {
  const picStore = options.picStore ?? createPrismaOperatorPicStore();
  const now = options.now ?? (() => Date.now());
  const router = new Hono<PicRouterEnv>();

  attachOperatorGuards(router, options, {
    limit: options.operatorRateLimit ?? 120,
    windowMs: 60_000,
  });

  router.get("/", async (c) => {
    const parsed = parseListQuery(c.req.query());
    if (!parsed.ok) {
      return c.json(
        { error: "VALIDATION_ERROR", message: parsed.message },
        400,
      );
    }

    const result = await picStore.listRecommendations(
      parsed.params,
      new Date(now()),
    );
    return c.json(result);
  });

  router.get("/:id", async (c) => {
    const id = c.req.param("id");
    if (!RECOMMENDATION_ID_RE.test(id)) {
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message: "Format ID rekomendasi tidak valid.",
        },
        400,
      );
    }

    const detail = await picStore.getRecommendationDetail(id, new Date(now()));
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

export function createOperatorAssignmentsRoutes(
  options: OperatorPicRoutesOptions = {},
) {
  const picStore = options.picStore ?? createPrismaOperatorPicStore();
  const now = options.now ?? (() => Date.now());
  const router = new Hono<PicRouterEnv>();

  attachOperatorGuards(router, options, {
    limit: options.operatorRateLimit ?? 120,
    windowMs: 60_000,
  });

  router.post(
    "/approve-bulk",
    createJsonBodyLimitMiddleware(),
    zValidator("json", approveBulkBodySchema, (result, c) => {
      if (!result.success) {
        const msg =
          result.error.issues[0]?.message ??
          "Daftar persetujuan massal tidak valid.";
        return c.json({ error: "VALIDATION_ERROR", message: msg }, 400);
      }
    }),
    async (c) => {
      const actor = c.get("operator")!;
      const body = c.req.valid("json");
      const result = await picStore.approveAssignmentsBulk(
        body.items,
        {
          id: actor.id,
          username: actor.username,
          displayName: actor.displayName,
          role: actor.role,
        },
        new Date(now()),
      );
      return c.json(result);
    },
  );

  router.post(
    "/:id/approve",
    createJsonBodyLimitMiddleware(),
    zValidator("json", approveBodySchema, (result, c) => {
      if (!result.success) {
        const msg =
          result.error.issues[0]?.message ?? "Payload persetujuan tidak valid.";
        return c.json({ error: "VALIDATION_ERROR", message: msg }, 400);
      }
    }),
    async (c) => {
      const id = c.req.param("id");
      if (!RECOMMENDATION_ID_RE.test(id)) {
        return c.json(
          {
            error: "VALIDATION_ERROR",
            message: "Format ID rekomendasi tidak valid.",
          },
          400,
        );
      }

      const actor = c.get("operator")!;
      const body = c.req.valid("json");
      const res = await picStore.approveAssignment(
        id,
        body.version,
        {
          id: actor.id,
          username: actor.username,
          displayName: actor.displayName,
          role: actor.role,
        },
        new Date(now()),
      );

      if (!res.ok) {
        if (res.error === "VERSION_CONFLICT") {
          return c.json(
            {
              error: res.error,
              message: res.message,
              current_version: res.current_version,
              updated_by: res.updated_by,
              updated_by_name: res.updated_by_name,
              updated_at: res.updated_at,
            },
            409,
          );
        }
        return c.json({ error: res.error, message: res.message }, res.status);
      }

      return c.json({ assignment: res.assignment });
    },
  );

  router.put(
    "/:id",
    createJsonBodyLimitMiddleware(),
    zValidator("json", updateAssignmentBodySchema, (result, c) => {
      if (!result.success) {
        const msg =
          result.error.issues[0]?.message ??
          "Data perubahan penugasan tidak valid.";
        return c.json({ error: "VALIDATION_ERROR", message: msg }, 400);
      }
    }),
    async (c) => {
      const id = c.req.param("id");
      if (!RECOMMENDATION_ID_RE.test(id)) {
        return c.json(
          {
            error: "VALIDATION_ERROR",
            message: "Format ID rekomendasi tidak valid.",
          },
          400,
        );
      }

      const actor = c.get("operator")!;
      const body = c.req.valid("json");
      const res = await picStore.updateAssignment(
        id,
        {
          version: body.version,
          primary_agency_id: body.primary_agency_id,
          support_agency_ids: body.support_agency_ids,
          priority: body.priority,
          sla_target: body.sla_target,
          point_owners: body.point_owners,
          extra_actions: body.extra_actions,
          note: body.note ?? null,
        },
        {
          id: actor.id,
          username: actor.username,
          displayName: actor.displayName,
          role: actor.role,
        },
        new Date(now()),
      );

      if (!res.ok) {
        if (res.error === "VERSION_CONFLICT") {
          return c.json(
            {
              error: res.error,
              message: res.message,
              current_version: res.current_version,
              updated_by: res.updated_by,
              updated_by_name: res.updated_by_name,
              updated_at: res.updated_at,
            },
            409,
          );
        }
        return c.json({ error: res.error, message: res.message }, res.status);
      }

      return c.json({ assignment: res.assignment });
    },
  );

  return router;
}

export function createOperatorProposalsRoutes(
  options: OperatorPicRoutesOptions = {},
) {
  const picStore = options.picStore ?? createPrismaOperatorPicStore();
  const now = options.now ?? (() => Date.now());
  const router = new Hono<PicRouterEnv>();

  attachOperatorGuards(router, options, {
    limit: options.proposalsRateLimit ?? 10,
    windowMs: 60 * 60_000,
  });

  router.post(
    "/",
    createJsonBodyLimitMiddleware(),
    zValidator("json", proposalsBodySchema, (result, c) => {
      if (!result.success) {
        const msg =
          result.error.issues[0]?.message ??
          "Permintaan usulan ulang tidak valid.";
        return c.json({ error: "VALIDATION_ERROR", message: msg }, 400);
      }
    }),
    async (c) => {
      const actor = c.get("operator")!;
      const body = c.req.valid("json");
      const res = await picStore.requestProposals(
        body.recommendation_ids,
        body.include_approved,
        {
          id: actor.id,
          username: actor.username,
          displayName: actor.displayName,
          role: actor.role,
        },
        new Date(now()),
      );
      return c.json(res, 202);
    },
  );

  return router;
}
