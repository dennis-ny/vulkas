import type { Assignment, Prisma, WorkPriority } from "@prisma/client";

export const transitions: Record<string, readonly string[]> = {
  pending: ["accepted", "returned"],
  accepted: ["in_progress", "completed"],
  in_progress: ["in_progress", "completed"],
  returned: [],
  completed: [],
};

export function participants(
  a: Pick<
    Assignment,
    "primaryAgencyId" | "supportAgencyIds" | "pointOwners" | "extraActions"
  >,
) {
  const strings = (v: Prisma.JsonValue) =>
    Array.isArray(v)
      ? v.filter((id): id is string => typeof id === "string")
      : [];
  const extras = Array.isArray(a.extraActions)
    ? a.extraActions.flatMap((item) =>
        item &&
        typeof item === "object" &&
        !Array.isArray(item) &&
        typeof item.agency_id === "string" &&
        typeof item.text === "string"
          ? [{ id: item.agency_id, text: item.text }]
          : [],
      )
    : [];
  const ids = new Set([
    a.primaryAgencyId,
    ...strings(a.supportAgencyIds),
    ...strings(a.pointOwners),
    ...extras.map((e) => e.id),
  ]);
  return { ids, extras };
}

// Keep the existing workload available on development databases until migration.
export async function tasksInstalled(db: Prisma.TransactionClient) {
  const [row] = await db.$queryRaw<
    { ready: boolean }[]
  >`SELECT to_regclass('agency_tasks') IS NOT NULL AS ready`;
  return row?.ready === true;
}

export async function activeLoads(
  db: Prisma.TransactionClient,
  agencyId?: string,
) {
  if (!(await tasksInstalled(db))) {
    return db.assignment.findMany({
      where: { primaryAgencyId: agencyId, recommendation: { isCurrent: true } },
      select: { primaryAgencyId: true, priority: true },
    });
  }
  return db.$queryRaw<
    Array<{ primaryAgencyId: string; priority: WorkPriority }>
  >`
    SELECT t.agency_id AS "primaryAgencyId", a.priority::text AS priority
    FROM agency_tasks t JOIN assignments a ON a.recommendation_id=t.recommendation_id AND a.version=t.version
    JOIN recommendations r ON r.id=a.recommendation_id
    WHERE t.status IN ('accepted','in_progress') AND a.status='approved'
      AND r.is_current AND a.based_on_hash=r.content_hash
      AND (${agencyId ?? null}::text IS NULL OR t.agency_id=${agencyId ?? null})`;
}

export async function progressFor(db: Prisma.TransactionClient, a: Assignment) {
  if (!(await tasksInstalled(db))) return [];
  const { ids } = participants(a);
  const agencies = await db.agency.findMany({
    where: { id: { in: [...ids] } },
    select: {
      id: true,
      name: true,
      active: true,
      tasks: {
        where: { recommendationId: a.recommendationId, version: a.version },
      },
    },
  });
  return agencies.map(({ id, name, active, tasks }) => ({
    id,
    name,
    active,
    status: tasks[0]?.status ?? "pending",
    note: tasks[0]?.note ?? "",
    updated_at: tasks[0]?.updatedAt.toISOString() ?? null,
  }));
}
