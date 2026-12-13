import { agencyLocation } from "../../pic/agency-location";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { prisma } from "../../db";
import { requireOperator, type VulkasSessionVariables } from "../../middleware";
import { participants, transitions } from "../../pic/agency-tasks";
import { createOperatorSessionMiddleware } from "./auth";
import { createPrismaOperatorAuthStore } from "./store";

const update = z
  .object({
    version: z.number().int().positive(),
    status: z.enum(["accepted", "returned", "in_progress", "completed"]),
    note: z.string().trim().max(500).default(""),
  })
  .strict()
  .refine((x) => x.status === "accepted" || x.note.length > 0);

export function createAgencyRoutes(db: PrismaClient = prisma) {
  const router = new Hono<{
    Variables: Partial<VulkasSessionVariables> & {
      agency: { id: string; name: string; maxCapacity: number };
    };
  }>();
  router.use(
    "*",
    createOperatorSessionMiddleware({
      store: createPrismaOperatorAuthStore(db),
    }),
    requireOperator(true),
  );
  router.use("*", async (c, next) => {
    const op = c.get("operator")!;
    if (op.role !== "instansi")
      return c.json({ message: "Khusus akun instansi." }, 403);
    const link = await db.agencyAccount.findUnique({
      where: { operatorId: op.id },
      include: { agency: true },
    });
    if (!link?.agency.active)
      return c.json({ message: "Instansi tidak aktif. Hubungi admin." }, 403);
    c.set("agency", link.agency);
    c.header("Cache-Control", "no-store");
    await next();
  });
  router.get("/", async (c) => {
    const { id, name, maxCapacity } = c.get("agency");
    const rows = await db.assignment.findMany({
      where: {
        status: "approved",
        recommendation: { isCurrent: true },
        OR: [
          { primaryAgencyId: id },
          { supportAgencyIds: { array_contains: [id] } },
          { pointOwners: { array_contains: [id] } },
          { extraActions: { array_contains: [{ agency_id: id }] } },
        ],
      },
      include: { recommendation: true, tasks: { where: { agencyId: id } } },
      orderBy: { updatedAt: "desc" },
    });
    const codes = [
      ...new Set(
        rows.flatMap(({ recommendation: r }) =>
          r.volcanoCode ? [r.volcanoCode] : [],
        ),
      ),
    ];
    const volcanoes = codes.length
      ? await db.volcano.findMany({
          where: { code: { in: codes } },
          select: {
            code: true,
            lat: true,
            lng: true,
            recommendations: {
              select: {
                source: true,
                sourceRef: true,
                extracted: true,
                recommendation: true,
                extractionStatus: true,
              },
            },
          },
        })
      : [];
    const catalog = new Map(volcanoes.map((v) => [v.code, v]));
    const history = await db.auditLog.findMany({
      where: {
        action: "agency_task",
        target: { in: rows.map((a) => a.recommendationId) },
        detail: { path: ["agency_id"], equals: id },
      },
      select: {
        target: true,
        at: true,
        detail: true,
        operator: { select: { displayName: true } },
      },
      orderBy: { at: "desc" },
    });
    const byVersion = new Map<
      string,
      Array<{ at: Date; actor: string; status: string; note: string }>
    >();
    for (const entry of history) {
      const d = entry.detail;
      if (
        !d ||
        typeof d !== "object" ||
        Array.isArray(d) ||
        typeof d.status !== "string" ||
        typeof d.note !== "string"
      )
        continue;
      const key = entry.target + "@" + String(d.version);
      const events = byVersion.get(key) ?? [];
      events.push({
        at: entry.at,
        actor: entry.operator?.displayName ?? "Petugas",
        status: d.status,
        note: d.note,
      });
      byVersion.set(key, events);
    }
    const items = rows.flatMap((a) => {
      const r = a.recommendation;
      const { ids, extras } = participants(a);
      if (!ids.has(id) || a.basedOnHash !== r.contentHash) return [];
      const task = a.tasks.find((t) => t.version === a.version);
      const owners = Array.isArray(a.pointOwners) ? a.pointOwners : [];
      const points = Array.isArray(r.recommendationPts)
        ? r.recommendationPts.filter((_, i) => owners[i] === id)
        : [];
      return [
        {
          id: r.id,
          history: byVersion.get(r.id + "@" + a.version) ?? [],
          title: r.title,
          location: r.location,
          point: agencyLocation(r, catalog.get(r.volcanoCode ?? "")),
          official_status: r.officialStatus,
          fetched_at: r.fetchedAt,
          version: a.version,
          priority: a.priority,
          sla: a.slaTarget,
          primary: a.primaryAgencyId === id,
          recommendation: r.recommendationText,
          actions: [
            ...points,
            ...extras.filter((e) => e.id === id).map((e) => e.text),
          ],
          status: task?.status ?? "pending",
          note: task?.note ?? "",
          updated_at: task?.updatedAt ?? null,
        },
      ];
    });
    return c.json({ agency: { name, capacity: maxCapacity }, items });
  });
  router.post("/:id", bodyLimit({ maxSize: 8192 }), async (c) => {
    const parsed = update.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json(
        { message: "Periksa status dan catatan (maksimal 500 karakter)." },
        400,
      );
    const { version, status, note } = parsed.data;
    const agency = c.get("agency");
    const recommendationId = c.req.param("id");
    const key = { recommendationId, version, agencyId: agency.id };
    const result = await db.$transaction(async (tx) => {
      // Serialize responses from multiple accounts and operator edits on the same version.
      await tx.$queryRaw`SELECT recommendation_id FROM assignments WHERE recommendation_id=${recommendationId} FOR UPDATE`;
      const a = await tx.assignment.findUnique({
        where: { recommendationId },
        include: { recommendation: true },
      });
      if (
        !a ||
        !participants(a).ids.has(agency.id) ||
        !a.recommendation.isCurrent ||
        a.status !== "approved"
      )
        return 404;
      if (
        a.version !== version ||
        a.basedOnHash !== a.recommendation.contentHash
      )
        return 409;
      const where = { recommendationId_version_agencyId: key };
      const task = await tx.agencyTask.findUnique({ where });
      if (!transitions[task?.status ?? "pending"]?.includes(status)) return 409;
      await tx.agencyTask.upsert({
        where,
        create: { ...key, status, note },
        update: { status, note },
      });
      await tx.auditLog.create({
        data: {
          operatorId: c.get("operator")!.id,
          action: "agency_task",
          target: recommendationId,
          detail: {
            agency_id: agency.id,
            agency_name: agency.name,
            version,
            status,
            note,
          },
        },
      });
      return 200;
    });
    if (result === 404)
      return c.json({ message: "Tugas tidak tersedia." }, 404);
    if (result === 409)
      return c.json(
        { message: "Tugas telah berubah. Periksa versi terbaru." },
        409,
      );
    return c.json({ status });
  });
  return router;
}
