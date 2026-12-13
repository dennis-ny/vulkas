import { zValidator } from "@hono/zod-validator";
import type { RecommendationCategory, WorkPriority } from "@prisma/client";
import { Hono, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import {
  createRateLimiter,
  isProductionCookieMode,
  requireAdmin,
  requireOperator,
  type VulkasSessionVariables,
} from "../../middleware";
import {
  createOperatorSessionMiddleware,
  type OperatorRoutesOptions,
} from "./auth";
import {
  buildExportCsv,
  buildShareText,
  createPrismaOperatorPicOpsStore,
  MAX_EXPORT_IDS,
  PIC_RECOMMENDATION_ID_RE,
  type ExportQueryParams,
  type OperatorPicOpsStore,
  type PicQueueFilter,
} from "./pic-ops-store";

const MAX_JSON_BODY_BYTES = 32 * 1024;
const AGENCY_ID_RE = /^[a-z0-9][a-z0-9-]{1,63}$/i;

const VALID_QUEUES = new Set<PicQueueFilter>([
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

const keywordItemSchema = z
  .string()
  .trim()
  .min(1, "Kata kunci tidak boleh kosong.")
  .max(40, "Setiap kata kunci maksimal 40 karakter.");

function hasUniqueKeywords(keywords: readonly string[]): boolean {
  const seen = new Set<string>();
  for (const kw of keywords) {
    const norm = kw.trim().toLowerCase();
    if (seen.has(norm)) return false;
    seen.add(norm);
  }
  return true;
}

const createAgencySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Nama instansi wajib diisi.")
      .max(60, "Nama instansi maksimal 60 karakter."),
    role: z
      .string()
      .trim()
      .min(1, "Mandat/peran utama instansi wajib diisi.")
      .max(120, "Mandat/peran utama maksimal 120 karakter."),
    division: z
      .string()
      .trim()
      .max(80, "Bidang maksimal 80 karakter.")
      .nullable()
      .optional(),
    region_focus: z
      .string()
      .trim()
      .max(80, "Wilayah kerja maksimal 80 karakter.")
      .nullable()
      .optional(),
    keywords: z
      .array(keywordItemSchema)
      .min(1, "Minimal 1 kata kunci wajib diisi.")
      .max(20, "Kata kunci maksimal 20 item.")
      .refine(hasUniqueKeywords, {
        message: "Kata kunci tidak boleh duplikat.",
      }),
    max_capacity: z
      .number()
      .int("Kapasitas maksimal harus bilangan bulat.")
      .min(1, "Kapasitas maksimal minimal 1.")
      .max(100, "Kapasitas maksimal 100."),
  })
  .strict();

const patchAgencySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Nama instansi tidak boleh kosong.")
      .max(60, "Nama instansi maksimal 60 karakter.")
      .optional(),
    role: z
      .string()
      .trim()
      .min(1, "Mandat/peran utama tidak boleh kosong.")
      .max(120, "Mandat/peran utama maksimal 120 karakter.")
      .optional(),
    division: z
      .string()
      .trim()
      .max(80, "Bidang maksimal 80 karakter.")
      .nullable()
      .optional(),
    region_focus: z
      .string()
      .trim()
      .max(80, "Wilayah kerja maksimal 80 karakter.")
      .nullable()
      .optional(),
    keywords: z
      .array(keywordItemSchema)
      .min(1, "Minimal 1 kata kunci wajib diisi.")
      .max(20, "Kata kunci maksimal 20 item.")
      .refine(hasUniqueKeywords, {
        message: "Kata kunci tidak boleh duplikat.",
      })
      .optional(),
    max_capacity: z
      .number()
      .int("Kapasitas maksimal harus bilangan bulat.")
      .min(1, "Kapasitas maksimal minimal 1.")
      .max(100, "Kapasitas maksimal 100.")
      .optional(),
    active: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.role !== undefined ||
      data.division !== undefined ||
      data.region_focus !== undefined ||
      data.keywords !== undefined ||
      data.max_capacity !== undefined ||
      data.active !== undefined,
    { message: "Minimal satu field perubahan wajib diisi." },
  );

export interface OperatorPicOpsRoutesOptions extends OperatorRoutesOptions {
  picOpsStore?: OperatorPicOpsStore;
  operatorRateLimit?: number;
  adminRateLimit?: number;
}

type PicOpsRouterEnv = {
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

function createOperatorGuards(
  options: OperatorPicOpsRoutesOptions,
  limit: number,
  keyPrefix: string,
): MiddlewareHandler<PicOpsRouterEnv>[] {
  const isProd = options.isProd ?? isProductionCookieMode();
  const now = options.now ?? (() => Date.now());
  return [
    createOperatorSessionMiddleware({ ...options, isProd, now }),
    requireOperator(),
    createRateLimiter({
      limit,
      windowMs: 60_000,
      trustProxy: options.trustProxy,
      getDirectIp: options.getDirectIp,
      now,
      keyGenerator: (c) => {
        const op = c.get("operator");
        return op ? `${keyPrefix}:${op.id}` : `${keyPrefix}:anon`;
      },
    }),
  ];
}

function normalizeOptionalText(val: string | null | undefined): string | null | undefined {
  if (val === undefined) return undefined;
  if (val === null) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseExportQuery(
  raw: Record<string, string | undefined>,
): { ok: true; params: ExportQueryParams } | { ok: false; message: string } {
  const queueRaw = (raw.queue ?? "all").trim();
  if (!VALID_QUEUES.has(queueRaw as PicQueueFilter)) {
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

  const includeProposedRaw = (raw.include_proposed ?? "0").trim().toLowerCase();
  if (!["0", "1", "true", "false"].includes(includeProposedRaw)) {
    return {
      ok: false,
      message: "Parameter 'include_proposed' harus 0 atau 1.",
    };
  }
  const includeProposed =
    includeProposedRaw === "1" || includeProposedRaw === "true";

  let ids: string[] | undefined;
  if (raw.ids !== undefined && raw.ids.trim().length > 0) {
    const list = raw.ids
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (list.length > MAX_EXPORT_IDS) {
      return {
        ok: false,
        message: `Maksimal ${MAX_EXPORT_IDS} ID rekomendasi per ekspor.`,
      };
    }
    for (const id of list) {
      if (!PIC_RECOMMENDATION_ID_RE.test(id)) {
        return {
          ok: false,
          message: `Format ID rekomendasi '${id}' tidak valid.`,
        };
      }
    }
    ids = Array.from(new Set(list));
  }

  return {
    ok: true,
    params: {
      queue: queueRaw as PicQueueFilter,
      categories,
      priorities,
      agency,
      q,
      archived,
      ids,
      includeProposed,
    },
  };
}

export function createOperatorWorkloadRoutes(
  options: OperatorPicOpsRoutesOptions = {},
) {
  const store = options.picOpsStore ?? createPrismaOperatorPicOpsStore();
  const router = new Hono<PicOpsRouterEnv>();
  const guards = createOperatorGuards(
    options,
    options.operatorRateLimit ?? 120,
    "op-workload",
  );

  router.use("*", ...guards);

  router.get("/", async (c) => {
    const [items, usesAgencyTasks] = await Promise.all([
      store.getWorkload(), store.usesAgencyTasks?.(),
    ]);
    return c.json({ items, uses_agency_tasks: usesAgencyTasks });
  });

  return router;
}

export function createOperatorAgenciesRoutes(
  options: OperatorPicOpsRoutesOptions = {},
) {
  const store = options.picOpsStore ?? createPrismaOperatorPicOpsStore();
  const isProd = options.isProd ?? isProductionCookieMode();
  const now = options.now ?? (() => Date.now());
  const router = new Hono<PicOpsRouterEnv>();

  const operatorRateLimiter = createRateLimiter({
    limit: options.operatorRateLimit ?? 120,
    windowMs: 60_000,
    trustProxy: options.trustProxy,
    getDirectIp: options.getDirectIp,
    now,
    keyGenerator: (c) => {
      const op = c.get("operator");
      return op ? `op-agencies:${op.id}` : "op-agencies:anon";
    },
  });

  const adminRateLimiter = createRateLimiter({
    limit: options.adminRateLimit ?? 30,
    windowMs: 60_000,
    trustProxy: options.trustProxy,
    getDirectIp: options.getDirectIp,
    now,
    keyGenerator: (c) => {
      const op = c.get("operator");
      return op ? `admin-agencies:${op.id}` : "admin-agencies:anon";
    },
  });

  router.use(
    "*",
    createOperatorSessionMiddleware({ ...options, isProd, now }),
  );
  router.use("*", requireOperator());

  router.get("/", operatorRateLimiter, async (c) => {
    const agencies = await store.listAgencies();
    return c.json({ agencies });
  });

  router.post(
    "/",
    requireAdmin(),
    adminRateLimiter,
    createJsonBodyLimitMiddleware(),
    zValidator("json", createAgencySchema, (result, c) => {
      if (!result.success) {
        const msg =
          result.error.issues[0]?.message ?? "Data instansi tidak valid.";
        return c.json({ error: "VALIDATION_ERROR", message: msg }, 400);
      }
    }),
    async (c) => {
      const actor = c.get("operator")!;
      const body = c.req.valid("json");
      const res = await store.createAgency(
        {
          name: body.name,
          role: body.role,
          division: normalizeOptionalText(body.division) ?? null,
          region_focus: normalizeOptionalText(body.region_focus) ?? null,
          keywords: body.keywords,
          max_capacity: body.max_capacity,
        },
        actor.id,
        new Date(now()),
      );

      if (!res.ok) {
        return c.json(
          { error: res.error, message: res.message },
          res.status,
        );
      }

      return c.json({ agency: res.agency }, 201);
    },
  );

  router.patch(
    "/:id",
    requireAdmin(),
    adminRateLimiter,
    createJsonBodyLimitMiddleware(),
    zValidator("json", patchAgencySchema, (result, c) => {
      if (!result.success) {
        const msg =
          result.error.issues[0]?.message ??
          "Data pembaruan instansi tidak valid.";
        return c.json({ error: "VALIDATION_ERROR", message: msg }, 400);
      }
    }),
    async (c) => {
      const id = c.req.param("id");
      if (!AGENCY_ID_RE.test(id)) {
        return c.json(
          {
            error: "VALIDATION_ERROR",
            message: "Format ID instansi tidak valid.",
          },
          400,
        );
      }

      const actor = c.get("operator")!;
      const body = c.req.valid("json");
      const res = await store.updateAgency(
        id,
        {
          name: body.name,
          role: body.role,
          division: normalizeOptionalText(body.division),
          region_focus: normalizeOptionalText(body.region_focus),
          keywords: body.keywords,
          max_capacity: body.max_capacity,
          active: body.active,
        },
        actor.id,
        new Date(now()),
      );

      if (!res.ok) {
        return c.json(
          { error: res.error, message: res.message },
          res.status,
        );
      }

      return c.json({ agency: res.agency });
    },
  );

  router.delete("/:id", requireAdmin(), adminRateLimiter, async (c) => {
    const id = c.req.param("id");
    if (!AGENCY_ID_RE.test(id)) {
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message: "Format ID instansi tidak valid.",
        },
        400,
      );
    }

    const actor = c.get("operator")!;
    const res = await store.deleteAgency(id, actor.id, new Date(now()));
    if (!res.ok) {
      return c.json({ error: res.error, message: res.message }, res.status);
    }

    return c.json({ deleted: res.deleted, agency: res.agency });
  });

  return router;
}

export function createOperatorSystemStatusRoutes(
  options: OperatorPicOpsRoutesOptions = {},
) {
  const store = options.picOpsStore ?? createPrismaOperatorPicOpsStore();
  const now = options.now ?? (() => Date.now());
  const router = new Hono<PicOpsRouterEnv>();
  const guards = createOperatorGuards(
    options,
    options.operatorRateLimit ?? 120,
    "op-system-status",
  );

  router.use("*", ...guards);

  router.get("/", async (c) => {
    const status = await store.getSystemStatus(new Date(now()));
    return c.json(status);
  });

  return router;
}

export function createOperatorExportRoutes(
  options: OperatorPicOpsRoutesOptions = {},
) {
  const store = options.picOpsStore ?? createPrismaOperatorPicOpsStore();
  const now = options.now ?? (() => Date.now());
  const router = new Hono<PicOpsRouterEnv>();
  const guards = createOperatorGuards(
    options,
    options.operatorRateLimit ?? 120,
    "op-export",
  );

  for (const path of ["/export.csv", "/export.json", "/share-text"]) {
    router.use(path, ...guards);
  }

  router.get("/export.csv", async (c) => {
    const parsed = parseExportQuery(c.req.query());
    if (!parsed.ok) {
      return c.json(
        { error: "VALIDATION_ERROR", message: parsed.message },
        400,
      );
    }

    const dataset = await store.queryExportDataset(
      parsed.params,
      new Date(now()),
    );
    const csv = buildExportCsv(dataset.items, dataset.sources);
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="vulkas-disposisi-pic.csv"',
      },
    });
  });

  router.get("/export.json", async (c) => {
    const parsed = parseExportQuery(c.req.query());
    if (!parsed.ok) {
      return c.json(
        { error: "VALIDATION_ERROR", message: parsed.message },
        400,
      );
    }

    const nowDate = new Date(now());
    const dataset = await store.queryExportDataset(parsed.params, nowDate);
    return c.json({
      exported_at: nowDate.toISOString(),
      attribution: {
        provider: dataset.sources.provider,
        disclaimer: dataset.sources.disclaimer,
        pic_disclaimer: dataset.sources.pic_disclaimer,
      },
      total: dataset.items.length,
      items: dataset.items,
      sources: dataset.sources,
    });
  });

  router.get("/share-text", async (c) => {
    const parsed = parseExportQuery(c.req.query());
    if (!parsed.ok) {
      return c.json(
        { error: "VALIDATION_ERROR", message: parsed.message },
        400,
      );
    }

    const nowDate = new Date(now());
    const dataset = await store.queryExportDataset(parsed.params, nowDate);
    const result = buildShareText(dataset.items, dataset.sources, nowDate);
    return c.json({
      ...result,
      sources: dataset.sources,
    });
  });

  return router;
}
