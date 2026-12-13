import { liveRecommendations } from "../../pic/live-recommendations";
import type {
  AssignmentOrigin,
  AssignmentStatus,
  OperatorRole,
  PrismaClient,
  RecommendationCategory,
  WorkPriority,
} from "@prisma/client";
import { Prisma } from "@prisma/client";
import type { SourcesMetadata } from "@vulkas/shared";
import { prisma } from "../../db";
import { buildSources } from "../../magma/sources";
import { AGENCY_SEEDS } from "../../seed/agencies";
import { SYNC_INTERVALS_MS } from "../../worker/sync-worker";

export const PIC_PAGE_SIZE = 50;
export const PIC_DISCLAIMER =
  "Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut.";

const RELEVANT_SYNC_JOBS = [
  "var",
  "ven",
  "ground_movement",
  "earthquake",
] as const;

const QUEUE_SORT_RANK: Readonly<Record<string, number>> = {
  needs_review: 0,
  proposed: 1,
  pending_proposal: 2,
  approved: 3,
};

const PRIORITY_SORT_RANK: Readonly<Record<WorkPriority, number>> = {
  Kritis: 0,
  Tinggi: 1,
  Sedang: 2,
  Rendah: 3,
};

export type RecommendationQueueFilter =
  | "proposed"
  | "needs_review"
  | "approved"
  | "pending_proposal"
  | "all";

export interface PicOperatorActor {
  id: string;
  username: string;
  displayName: string;
  role: OperatorRole;
}

export interface PicAgencyRow {
  id: string;
  name: string;
  role: string;
  division: string | null;
  keywords: string[];
  regionFocus: string | null;
  maxCapacity: number;
  active: boolean;
}

export interface ExtraActionEntry {
  agency_id: string;
  text: string;
  added_by?: string | null;
}

export interface PicRecommendationRow {
  id: string;
  category: RecommendationCategory;
  sourceRef: string;
  title: string;
  location: string;
  province: string | null;
  lat: number | null;
  lng: number | null;
  officialStatus: string;
  officialStatusSince: string | null;
  volcanoCode: string | null;
  magnitude: number | null;
  depthKm: number | null;
  tsunamiPotential: boolean | null;
  publishedAt: Date;
  publishedTz: string | null;
  reporter: string | null;
  recommendationText: string;
  recommendationPts: string[];
  sourceUrl: string | null;
  priority: WorkPriority;
  contentHash: string;
  isCurrent: boolean;
  fetchedAt: Date;
}

export interface PicAssignmentRow {
  recommendationId: string;
  status: AssignmentStatus;
  origin: AssignmentOrigin;
  model: string | null;
  basedOnHash: string;
  primaryAgencyId: string;
  supportAgencyIds: string[];
  priority: WorkPriority;
  slaTarget: string;
  pointOwners: (string | null)[];
  extraActions: ExtraActionEntry[];
  reason: string | null;
  note: string | null;
  approvedSnapshot: Record<string, unknown> | null;
  version: number;
  approvedBy: string | null;
  approvedAt: Date | null;
  updatedBy: string | null;
  updatedAt: Date;
}

export interface PicAuditRow {
  id: string;
  at: Date;
  operatorId: string | null;
  operatorName: string;
  action: string;
  target: string | null;
  detail: Record<string, unknown> | null;
}

export interface RecommendationListParams {
  queue: RecommendationQueueFilter;
  categories: RecommendationCategory[];
  priorities: WorkPriority[];
  agency?: string;
  q?: string;
  archived: boolean;
  page: number;
}

export interface RecommendationListItem {
  id: string;
  category: RecommendationCategory;
  source_ref: string;
  title: string;
  location: string;
  province: string | null;
  official_status: string;
  official_status_since: string | null;
  volcano_code: string | null;
  magnitude: number | null;
  depth_km: number | null;
  tsunami_potential: boolean | null;
  published_at: string;
  published_tz: string | null;
  recommendation_snippet: string;
  priority: WorkPriority;
  is_current: boolean;
  fetched_at: string;
  pending_in_queue: boolean;
  assignment: {
    status: AssignmentStatus;
    origin: AssignmentOrigin;
    model: string | null;
    primary_agency_id: string;
    primary_agency_name: string;
    support_agency_ids: string[];
    support_agency_names: string[];
    priority: WorkPriority;
    sla_target: string;
    point_count: number;
    assigned_point_count: number;
    extra_action_count: number;
    version: number;
    approved_by_name: string | null;
    approved_at: string | null;
    updated_at: string;
  } | null;
}

export interface RecommendationListResult {
  items: RecommendationListItem[];
  counts: {
    by_queue: Record<RecommendationQueueFilter, number>;
    by_category: Record<RecommendationCategory, number>;
    proposed_critical_high: number;
  };
  page: number;
  page_size: number;
  total: number;
  sources: SourcesMetadata & { pic_disclaimer: string };
}

export interface RecommendationDetailResult {
  recommendation: {
    id: string;
    category: RecommendationCategory;
    source_ref: string;
    title: string;
    location: string;
    province: string | null;
    lat: number | null;
    lng: number | null;
    official_status: string;
    official_status_since: string | null;
    volcano_code: string | null;
    magnitude: number | null;
    depth_km: number | null;
    tsunami_potential: boolean | null;
    published_at: string;
    published_tz: string | null;
    reporter: string | null;
    recommendation_text: string;
    recommendation_points: string[];
    source_url: string | null;
    priority: WorkPriority;
    content_hash: string;
    is_current: boolean;
    fetched_at: string;
    pending_in_queue: boolean;
  };
  assignment: {
    recommendation_id: string;
    status: AssignmentStatus;
    origin: AssignmentOrigin;
    model: string | null;
    based_on_hash: string;
    primary_agency_id: string;
    primary_agency: {
      id: string;
      name: string;
      role: string;
      max_capacity: number;
      active: boolean;
    } | null;
    support_agency_ids: string[];
    support_agencies: Array<{
      id: string;
      name: string;
      role: string;
      active: boolean;
    }>;
    priority: WorkPriority;
    sla_target: string;
    point_owners: (string | null)[];
    point_owners_resolved: Array<{
      index: number;
      text: string;
      agency_id: string | null;
      agency_name: string | null;
    }>;
    extra_actions: Array<{
      agency_id: string;
      agency_name: string | null;
      text: string;
      added_by: string | null;
    }>;
    reason: string | null;
    note: string | null;
    approved_snapshot: Record<string, unknown> | null;
    version: number;
    approved_by: string | null;
    approved_by_name: string | null;
    approved_at: string | null;
    updated_by: string | null;
    updated_by_name: string | null;
    updated_at: string;
  } | null;
  primary_workload: {
    agency_id: string;
    name: string;
    max_capacity: number;
    active_count: number;
    over_capacity: boolean;
  } | null;
  history: Array<{
    id: string;
    at: string;
    operator_id: string | null;
    operator_name: string;
    action: string;
    target: string | null;
    detail: Record<string, unknown> | null;
  }>;
  sources: SourcesMetadata & { pic_disclaimer: string };
}

export type AssignmentMutationError =
  | {
      ok: false;
      status: 404;
      error: "NOT_FOUND";
      message: string;
    }
  | {
      ok: false;
      status: 409;
      error: "ARCHIVED";
      message: string;
    }
  | {
      ok: false;
      status: 409;
      error: "VERSION_CONFLICT";
      message: string;
      current_version: number;
      updated_by: string | null;
      updated_by_name: string | null;
      updated_at: string;
    }
  | {
      ok: false;
      status: 400;
      error: "VALIDATION_ERROR" | "INVALID_AGENCY" | "INACTIVE_AGENCY";
      message: string;
    };

export type AssignmentMutationResult =
  | {
      ok: true;
      assignment: NonNullable<RecommendationDetailResult["assignment"]>;
    }
  | AssignmentMutationError;

export interface ApproveBulkItemInput {
  id: string;
  version: number;
}

export interface ApproveBulkResult {
  approved: string[];
  skipped: Array<{
    id: string;
    error: string;
    message: string;
  }>;
}

export interface UpdateAssignmentInput {
  version: number;
  primary_agency_id: string;
  support_agency_ids: string[];
  priority: WorkPriority;
  sla_target: string;
  point_owners: (string | null)[];
  extra_actions: Array<{ agency_id: string; text: string }>;
  note: string | null;
}

export interface RequestProposalsResult {
  queued: number;
  skipped: number;
}

export interface OperatorPicStore {
  listRecommendations(
    params: RecommendationListParams,
    nowDate?: Date,
  ): Promise<RecommendationListResult>;
  getRecommendationDetail(
    id: string,
    nowDate?: Date,
  ): Promise<RecommendationDetailResult | null>;
  approveAssignment(
    id: string,
    version: number,
    actor: PicOperatorActor,
    nowDate?: Date,
  ): Promise<AssignmentMutationResult>;
  approveAssignmentsBulk(
    items: readonly ApproveBulkItemInput[],
    actor: PicOperatorActor,
    nowDate?: Date,
  ): Promise<ApproveBulkResult>;
  updateAssignment(
    id: string,
    input: UpdateAssignmentInput,
    actor: PicOperatorActor,
    nowDate?: Date,
  ): Promise<AssignmentMutationResult>;
  requestProposals(
    recommendationIds: readonly string[],
    includeApproved: boolean,
    actor: PicOperatorActor,
    nowDate?: Date,
  ): Promise<RequestProposalsResult>;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function asNullableStringArray(value: unknown): (string | null)[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => (typeof item === "string" ? item : null));
}

function asExtraActions(value: unknown): ExtraActionEntry[] {
  if (!Array.isArray(value)) return [];
  const out: ExtraActionEntry[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.agency_id === "string" && typeof rec.text === "string") {
      out.push({
        agency_id: rec.agency_id,
        text: rec.text,
        added_by: typeof rec.added_by === "string" ? rec.added_by : null,
      });
    }
  }
  return out;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function computePicSources(
  syncStates: Array<{
    job: string;
    lastSuccessAt: Date | null;
    consecutiveFails: number;
  }>,
  nowDate: Date,
): SourcesMetadata & { pic_disclaimer: string } {
  const staleSources: string[] = [];
  let oldestSuccessMs: number | null = null;
  const byJob = new Map(syncStates.map((s) => [s.job, s]));

  for (const job of RELEVANT_SYNC_JOBS) {
    const state = byJob.get(job);
    if (!state) continue;

    const intervalMs = SYNC_INTERVALS_MS[job];
    const isOld =
      state.lastSuccessAt !== null &&
      nowDate.getTime() - state.lastSuccessAt.getTime() > 2 * intervalMs;

    if (state.consecutiveFails >= 2 || isOld) {
      staleSources.push(job);
    }

    if (state.lastSuccessAt) {
      const ms = state.lastSuccessAt.getTime();
      if (oldestSuccessMs === null || ms < oldestSuccessMs) {
        oldestSuccessMs = ms;
      }
    }
  }

  return {
    ...buildSources({
      ...(liveRecommendations.usingSnapshot ? { mode: "SNAPSHOT LOKAL", stale: true } : {}),
      updatedAt: oldestSuccessMs ? new Date(oldestSuccessMs) : nowDate,
      staleSources,
    }),
    pic_disclaimer: PIC_DISCLAIMER,
  };
}

function buildRecommendationSnippet(text: string, maxLen = 280): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen - 1).trimEnd()}…`;
}

function getEffectiveQueueKey(
  assignment: { status: AssignmentStatus } | null,
  inQueue: boolean,
): Exclude<RecommendationQueueFilter, "all"> {
  if (!assignment || inQueue) return "pending_proposal";
  return assignment.status;
}

function serializeAssignmentDetail(
  assignment: PicAssignmentRow,
  points: readonly string[],
  agencyMap: ReadonlyMap<string, PicAgencyRow>,
  operatorNameMap: ReadonlyMap<string, string>,
): NonNullable<RecommendationDetailResult["assignment"]> {
  const primary = agencyMap.get(assignment.primaryAgencyId) ?? null;
  const supportAgencies = assignment.supportAgencyIds
    .map((id) => agencyMap.get(id))
    .filter((a): a is PicAgencyRow => Boolean(a))
    .map((a) => ({
      id: a.id,
      name: a.name,
      role: a.role,
      active: a.active,
    }));

  return {
    recommendation_id: assignment.recommendationId,
    status: assignment.status,
    origin: assignment.origin,
    model: assignment.model,
    based_on_hash: assignment.basedOnHash,
    primary_agency_id: assignment.primaryAgencyId,
    primary_agency: primary
      ? {
          id: primary.id,
          name: primary.name,
          role: primary.role,
          max_capacity: primary.maxCapacity,
          active: primary.active,
        }
      : null,
    support_agency_ids: assignment.supportAgencyIds,
    support_agencies: supportAgencies,
    priority: assignment.priority,
    sla_target: assignment.slaTarget,
    point_owners: assignment.pointOwners,
    point_owners_resolved: points.map((text, index) => {
      const agencyId = assignment.pointOwners[index] ?? null;
      const agency = agencyId ? agencyMap.get(agencyId) : undefined;
      return {
        index,
        text,
        agency_id: agencyId,
        agency_name: agency?.name ?? null,
      };
    }),
    extra_actions: assignment.extraActions.map((ea) => ({
      agency_id: ea.agency_id,
      agency_name: agencyMap.get(ea.agency_id)?.name ?? null,
      text: ea.text,
      added_by: ea.added_by ?? null,
    })),
    reason: assignment.reason,
    note: assignment.note,
    approved_snapshot: assignment.approvedSnapshot,
    version: assignment.version,
    approved_by: assignment.approvedBy,
    approved_by_name: assignment.approvedBy
      ? (operatorNameMap.get(assignment.approvedBy) ?? null)
      : null,
    approved_at: assignment.approvedAt ? assignment.approvedAt.toISOString() : null,
    updated_by: assignment.updatedBy,
    updated_by_name: assignment.updatedBy
      ? (operatorNameMap.get(assignment.updatedBy) ?? null)
      : null,
    updated_at: assignment.updatedAt.toISOString(),
  };
}

function validateUpdateAgainstAgencies(
  input: UpdateAssignmentInput,
  pointsLength: number,
  existing: PicAssignmentRow,
  agencyMap: ReadonlyMap<string, PicAgencyRow>,
): AssignmentMutationError | null {
  if (input.point_owners.length !== pointsLength) {
    return {
      ok: false,
      status: 400,
      error: "VALIDATION_ERROR",
      message: `Jumlah pemetaan poin (${input.point_owners.length}) harus sama dengan jumlah poin rekomendasi (${pointsLength}).`,
    };
  }

  const primary = agencyMap.get(input.primary_agency_id);
  if (!primary) {
    return {
      ok: false,
      status: 400,
      error: "INVALID_AGENCY",
      message: `Instansi PIC utama "${input.primary_agency_id}" tidak ditemukan.`,
    };
  }
  if (!primary.active && input.primary_agency_id !== existing.primaryAgencyId) {
    return {
      ok: false,
      status: 400,
      error: "INACTIVE_AGENCY",
      message: `Instansi "${primary.name}" berstatus nonaktif dan tidak dapat dipilih sebagai PIC utama baru.`,
    };
  }

  const existingSupportSet = new Set(existing.supportAgencyIds);
  for (const sid of input.support_agency_ids) {
    const agency = agencyMap.get(sid);
    if (!agency) {
      return {
        ok: false,
        status: 400,
        error: "INVALID_AGENCY",
        message: `Instansi pendukung "${sid}" tidak ditemukan.`,
      };
    }
    if (!agency.active && !existingSupportSet.has(sid)) {
      return {
        ok: false,
        status: 400,
        error: "INACTIVE_AGENCY",
        message: `Instansi "${agency.name}" berstatus nonaktif dan tidak dapat ditambahkan sebagai pendukung baru.`,
      };
    }
  }

  const existingPointOwnerSet = new Set(
    existing.pointOwners.filter((x): x is string => typeof x === "string"),
  );
  for (const ownerId of input.point_owners) {
    if (!ownerId) continue;
    const agency = agencyMap.get(ownerId);
    if (!agency) {
      return {
        ok: false,
        status: 400,
        error: "INVALID_AGENCY",
        message: `Instansi pada pemetaan poin "${ownerId}" tidak ditemukan.`,
      };
    }
    if (!agency.active && !existingPointOwnerSet.has(ownerId)) {
      return {
        ok: false,
        status: 400,
        error: "INACTIVE_AGENCY",
        message: `Instansi "${agency.name}" berstatus nonaktif dan tidak dapat ditetapkan ke poin baru.`,
      };
    }
  }

  const existingExtraAgencySet = new Set(
    existing.extraActions.map((ea) => ea.agency_id),
  );
  for (const ea of input.extra_actions) {
    const agency = agencyMap.get(ea.agency_id);
    if (!agency) {
      return {
        ok: false,
        status: 400,
        error: "INVALID_AGENCY",
        message: `Instansi pada tindak lanjut tambahan "${ea.agency_id}" tidak ditemukan.`,
      };
    }
    if (!agency.active && !existingExtraAgencySet.has(ea.agency_id)) {
      return {
        ok: false,
        status: 400,
        error: "INACTIVE_AGENCY",
        message: `Instansi "${agency.name}" berstatus nonaktif dan tidak dapat ditambahkan pada tindak lanjut baru.`,
      };
    }
  }

  return null;
}

function mergeExtraActions(
  incoming: ReadonlyArray<{ agency_id: string; text: string }>,
  existing: readonly ExtraActionEntry[],
  actorId: string,
): ExtraActionEntry[] {
  const existingByPair = new Map<string, string | null>();
  for (const ea of existing) {
    existingByPair.set(`${ea.agency_id}::${ea.text}`, ea.added_by ?? null);
  }
  return incoming.map((item) => {
    const key = `${item.agency_id}::${item.text}`;
    const prevAddedBy = existingByPair.get(key);
    return {
      agency_id: item.agency_id,
      text: item.text,
      added_by: prevAddedBy !== undefined ? prevAddedBy : actorId,
    };
  });
}

function sortRecommendationsForQueue(
  a: {
    rec: PicRecommendationRow;
    assignment: PicAssignmentRow | null;
    inQueue: boolean;
  },
  b: {
    rec: PicRecommendationRow;
    assignment: PicAssignmentRow | null;
    inQueue: boolean;
  },
): number {
  const qa = QUEUE_SORT_RANK[getEffectiveQueueKey(a.assignment, a.inQueue)] ?? 9;
  const qb = QUEUE_SORT_RANK[getEffectiveQueueKey(b.assignment, b.inQueue)] ?? 9;
  if (qa !== qb) return qa - qb;

  const pa = PRIORITY_SORT_RANK[a.assignment?.priority ?? a.rec.priority] ?? 9;
  const pb = PRIORITY_SORT_RANK[b.assignment?.priority ?? b.rec.priority] ?? 9;
  if (pa !== pb) return pa - pb;

  return b.rec.publishedAt.getTime() - a.rec.publishedAt.getTime();
}

export function createPrismaOperatorPicStore(
  db: PrismaClient = prisma,
): OperatorPicStore {
  async function loadAgencyMap(
    tx: Pick<PrismaClient, "agency"> = db,
  ): Promise<Map<string, PicAgencyRow>> {
    const rows = await tx.agency.findMany();
    return new Map(
      rows.map((r) => [
        r.id,
        {
          id: r.id,
          name: r.name,
          role: r.role,
          division: r.division,
          keywords: asStringArray(r.keywords),
          regionFocus: r.regionFocus,
          maxCapacity: r.maxCapacity,
          active: r.active,
        },
      ]),
    );
  }

  async function loadOperatorNames(
    ids: readonly (string | null | undefined)[],
    tx: Pick<PrismaClient, "operator"> = db,
  ): Promise<Map<string, string>> {
    const unique = Array.from(
      new Set(ids.filter((id): id is string => Boolean(id))),
    );
    if (unique.length === 0) return new Map();
    const ops = await tx.operator.findMany({
      where: { id: { in: unique } },
      select: { id: true, displayName: true },
    });
    return new Map(ops.map((o) => [o.id, o.displayName]));
  }

  function mapPrismaAssignment(
    row: NonNullable<
      Awaited<ReturnType<typeof db.assignment.findUnique>>
    >,
  ): PicAssignmentRow {
    return {
      recommendationId: row.recommendationId,
      status: row.status,
      origin: row.origin,
      model: row.model,
      basedOnHash: row.basedOnHash,
      primaryAgencyId: row.primaryAgencyId,
      supportAgencyIds: asStringArray(row.supportAgencyIds),
      priority: row.priority,
      slaTarget: row.slaTarget,
      pointOwners: asNullableStringArray(row.pointOwners),
      extraActions: asExtraActions(row.extraActions),
      reason: row.reason,
      note: row.note,
      approvedSnapshot: asRecord(row.approvedSnapshot),
      version: row.version,
      approvedBy: row.approvedBy,
      approvedAt: row.approvedAt,
      updatedBy: row.updatedBy,
      updatedAt: row.updatedAt,
    };
  }

  return {
    async listRecommendations(params, nowDate = new Date()) {
      const [rows, agencies, syncStates] = await Promise.all([
        db.recommendation.findMany({
          where: { ...liveRecommendations.where(), isCurrent: !params.archived },
          include: {
            assignment: true,
            proposalQueue: { select: { recommendationId: true } },
          },
        }),
        loadAgencyMap(),
        db.syncState.findMany({
          select: { job: true, lastSuccessAt: true, consecutiveFails: true },
        }),
      ]);

      const countsByQueue: Record<RecommendationQueueFilter, number> = {
        proposed: 0,
        needs_review: 0,
        approved: 0,
        pending_proposal: 0,
        all: rows.length,
      };
      const countsByCategory: Record<RecommendationCategory, number> = {
        VAR: 0,
        VEN: 0,
        GERAKAN_TANAH: 0,
        GEMPA_BUMI: 0,
      };
      let proposedCriticalHigh = 0;

      const normalizedEntries = rows.map((r) => {
        const rec: PicRecommendationRow = {
          id: r.id,
          category: r.category,
          sourceRef: r.sourceRef,
          title: r.title,
          location: r.location,
          province: r.province,
          lat: r.lat,
          lng: r.lng,
          officialStatus: r.officialStatus,
          officialStatusSince: r.officialStatusSince,
          volcanoCode: r.volcanoCode,
          magnitude: r.magnitude,
          depthKm: r.depthKm,
          tsunamiPotential: r.tsunamiPotential,
          publishedAt: r.publishedAt,
          publishedTz: r.publishedTz,
          reporter: r.reporter,
          recommendationText: r.recommendationText,
          recommendationPts: asStringArray(r.recommendationPts),
          sourceUrl: r.sourceUrl,
          priority: r.priority,
          contentHash: r.contentHash,
          isCurrent: r.isCurrent,
          fetchedAt: r.fetchedAt,
        };
        const assignment = r.assignment ? mapPrismaAssignment(r.assignment) : null;
        const inQueue = Boolean(r.proposalQueue);
        const queueKey = getEffectiveQueueKey(assignment, inQueue);
        const effPriority = assignment?.priority ?? rec.priority;

        countsByQueue[queueKey] += 1;
        countsByCategory[rec.category] += 1;
        if (
          queueKey === "proposed" &&
          (effPriority === "Kritis" || effPriority === "Tinggi")
        ) {
          proposedCriticalHigh += 1;
        }

        return { rec, assignment, inQueue, queueKey };
      });

      const qLower = params.q?.trim().toLowerCase() ?? "";
      const filtered = normalizedEntries.filter((entry) => {
        if (params.queue !== "all" && entry.queueKey !== params.queue) {
          return false;
        }
        if (
          params.categories.length > 0 &&
          !params.categories.includes(entry.rec.category)
        ) {
          return false;
        }
        const effectivePriority =
          entry.assignment?.priority ?? entry.rec.priority;
        if (
          params.priorities.length > 0 &&
          !params.priorities.includes(effectivePriority)
        ) {
          return false;
        }
        if (
          params.agency &&
          entry.assignment?.primaryAgencyId !== params.agency
        ) {
          return false;
        }
        if (qLower) {
          const hay = [
            entry.rec.id,
            entry.rec.title,
            entry.rec.location,
            entry.rec.province ?? "",
            entry.rec.volcanoCode ?? "",
            entry.rec.officialStatus,
            entry.rec.recommendationText,
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(qLower)) return false;
        }
        return true;
      });

      filtered.sort(sortRecommendationsForQueue);

      const total = filtered.length;
      const start = (params.page - 1) * PIC_PAGE_SIZE;
      const paged = filtered.slice(start, start + PIC_PAGE_SIZE);
      const approvedByNames = await loadOperatorNames(
        paged.map((entry) => entry.assignment?.approvedBy),
      );

      const items: RecommendationListItem[] = paged.map(
        ({ rec, assignment, inQueue }) => ({
          id: rec.id,
          category: rec.category,
          source_ref: rec.sourceRef,
          title: rec.title,
          location: rec.location,
          province: rec.province,
          official_status: rec.officialStatus,
          official_status_since: rec.officialStatusSince,
          volcano_code: rec.volcanoCode,
          magnitude: rec.magnitude,
          depth_km: rec.depthKm,
          tsunami_potential: rec.tsunamiPotential,
          published_at: rec.publishedAt.toISOString(),
          published_tz: rec.publishedTz,
          recommendation_snippet: buildRecommendationSnippet(
            rec.recommendationText,
          ),
          priority: assignment?.priority ?? rec.priority,
          is_current: rec.isCurrent,
          fetched_at: rec.fetchedAt.toISOString(),
          pending_in_queue: inQueue || !assignment,
          assignment: assignment
            ? {
                status: assignment.status,
                origin: assignment.origin,
                model: assignment.model,
                primary_agency_id: assignment.primaryAgencyId,
                primary_agency_name:
                  agencies.get(assignment.primaryAgencyId)?.name ??
                  assignment.primaryAgencyId,
                support_agency_ids: assignment.supportAgencyIds,
                support_agency_names: assignment.supportAgencyIds.map(
                  (id) => agencies.get(id)?.name ?? id,
                ),
                priority: assignment.priority,
                sla_target: assignment.slaTarget,
                point_count: rec.recommendationPts.length,
                assigned_point_count: assignment.pointOwners.filter(Boolean).length,
                extra_action_count: assignment.extraActions.length,
                version: assignment.version,
                approved_by_name: assignment.approvedBy
                  ? (approvedByNames.get(assignment.approvedBy) ?? null)
                  : null,
                approved_at: assignment.approvedAt
                  ? assignment.approvedAt.toISOString()
                  : null,
                updated_at: assignment.updatedAt.toISOString(),
              }
            : null,
        }),
      );

      return {
        items,
        counts: {
          by_queue: countsByQueue,
          by_category: countsByCategory,
          proposed_critical_high: proposedCriticalHigh,
        },
        page: params.page,
        page_size: PIC_PAGE_SIZE,
        total,
        sources: computePicSources(syncStates, nowDate),
      };
    },

    async getRecommendationDetail(id, nowDate = new Date()) {
      const [row, agencies, auditRows, syncStates] = await Promise.all([
        db.recommendation.findUnique({
          where: { ...liveRecommendations.where(), id },
          include: {
            assignment: true,
            proposalQueue: { select: { recommendationId: true } },
          },
        }),
        loadAgencyMap(),
        db.auditLog.findMany({
          where: { target: id },
          orderBy: { at: "desc" },
          take: 20,
          include: { operator: { select: { displayName: true } } },
        }),
        db.syncState.findMany({
          select: { job: true, lastSuccessAt: true, consecutiveFails: true },
        }),
      ]);

      if (!row) return null;

      const pts = asStringArray(row.recommendationPts);
      const assignment = row.assignment
        ? mapPrismaAssignment(row.assignment)
        : null;

      let primaryWorkload: RecommendationDetailResult["primary_workload"] = null;
      let operatorNames = new Map<string, string>();

      if (assignment) {
        const [activeCount, names] = await Promise.all([
          db.assignment.count({
            where: {
              primaryAgencyId: assignment.primaryAgencyId,
              recommendation: { ...liveRecommendations.where(), isCurrent: true },
            },
          }),
          loadOperatorNames([assignment.approvedBy, assignment.updatedBy]),
        ]);
        operatorNames = names;
        const primary = agencies.get(assignment.primaryAgencyId);
        if (primary) {
          primaryWorkload = {
            agency_id: primary.id,
            name: primary.name,
            max_capacity: primary.maxCapacity,
            active_count: activeCount,
            over_capacity: activeCount > primary.maxCapacity,
          };
        }
      }

      return {
        recommendation: {
          id: row.id,
          category: row.category,
          source_ref: row.sourceRef,
          title: row.title,
          location: row.location,
          province: row.province,
          lat: row.lat,
          lng: row.lng,
          official_status: row.officialStatus,
          official_status_since: row.officialStatusSince,
          volcano_code: row.volcanoCode,
          magnitude: row.magnitude,
          depth_km: row.depthKm,
          tsunami_potential: row.tsunamiPotential,
          published_at: row.publishedAt.toISOString(),
          published_tz: row.publishedTz,
          reporter: row.reporter,
          recommendation_text: row.recommendationText,
          recommendation_points: pts,
          source_url: row.sourceUrl,
          priority: row.priority,
          content_hash: row.contentHash,
          is_current: row.isCurrent,
          fetched_at: row.fetchedAt.toISOString(),
          pending_in_queue: Boolean(row.proposalQueue) || !assignment,
        },
        assignment: assignment
          ? serializeAssignmentDetail(assignment, pts, agencies, operatorNames)
          : null,
        primary_workload: primaryWorkload,
        history: auditRows.map((a) => ({
          id: String(a.id),
          at: a.at.toISOString(),
          operator_id: a.operatorId,
          operator_name: a.operator?.displayName ?? "Sistem",
          action: a.action,
          target: a.target,
          detail: asRecord(a.detail),
        })),
        sources: computePicSources(syncStates, nowDate),
      };
    },

    async approveAssignment(id, version, actor, nowDate = new Date()) {
      return db.$transaction(async (tx) => {
        const rec = await tx.recommendation.findUnique({
          where: { ...liveRecommendations.where(), id },
          include: { assignment: true },
        });
        if (!rec || !rec.assignment) {
          return {
            ok: false,
            status: 404,
            error: "NOT_FOUND",
            message: "Penugasan rekomendasi tidak ditemukan.",
          };
        }
        if (!rec.isCurrent) {
          return {
            ok: false,
            status: 409,
            error: "ARCHIVED",
            message: "Rekomendasi sudah masuk arsip dan tidak dapat disetujui.",
          };
        }

        const snapshot = {
          official_status: rec.officialStatus,
          recommendation_points: asStringArray(rec.recommendationPts),
        };

        const updated = await tx.assignment.updateMany({
          where: { recommendationId: id, version },
          data: {
            status: "approved",
            basedOnHash: rec.contentHash,
            approvedSnapshot: snapshot as Prisma.InputJsonValue,
            approvedBy: actor.id,
            approvedAt: nowDate,
            updatedBy: actor.id,
            updatedAt: nowDate,
            version: { increment: 1 },
          },
        });

        if (updated.count === 0) {
          const latest = await tx.assignment.findUnique({
            where: { recommendationId: id },
          });
          if (!latest) {
            return {
              ok: false,
              status: 404,
              error: "NOT_FOUND",
              message: "Penugasan rekomendasi tidak ditemukan.",
            };
          }
          const names = await loadOperatorNames([latest.updatedBy], tx);
          return {
            ok: false,
            status: 409,
            error: "VERSION_CONFLICT",
            message:
              "Penugasan telah diperbarui oleh operator lain. Muat ulang data terbaru sebelum menyetujui.",
            current_version: latest.version,
            updated_by: latest.updatedBy,
            updated_by_name: latest.updatedBy
              ? (names.get(latest.updatedBy) ?? null)
              : null,
            updated_at: latest.updatedAt.toISOString(),
          };
        }

        await tx.proposalQueue.deleteMany({
          where: { recommendationId: id },
        });

        await tx.auditLog.create({
          data: {
            at: nowDate,
            operatorId: actor.id,
            action: "approve",
            target: id,
            detail: {
              version: version + 1,
              previous_status: rec.assignment.status,
              primary_agency_id: rec.assignment.primaryAgencyId,
            },
          },
        });

        const [saved, agencies] = await Promise.all([
          tx.assignment.findUniqueOrThrow({ where: { recommendationId: id } }),
          loadAgencyMap(tx),
        ]);
        const mapped = mapPrismaAssignment(saved);
        const names = await loadOperatorNames(
          [mapped.approvedBy, mapped.updatedBy],
          tx,
        );
        return {
          ok: true,
          assignment: serializeAssignmentDetail(
            mapped,
            asStringArray(rec.recommendationPts),
            agencies,
            names,
          ),
        };
      });
    },

    async approveAssignmentsBulk(items, actor, nowDate = new Date()) {
      const approved: string[] = [];
      const skipped: ApproveBulkResult["skipped"] = [];

      for (const item of items) {
        const res = await db.$transaction(async (tx) => {
          const rec = await tx.recommendation.findUnique({
            where: { ...liveRecommendations.where(), id: item.id },
            include: { assignment: true },
          });
          if (!rec || !rec.assignment) {
            return {
              ok: false as const,
              error: "NOT_FOUND",
              message: "Penugasan rekomendasi tidak ditemukan.",
            };
          }
          if (!rec.isCurrent) {
            return {
              ok: false as const,
              error: "ARCHIVED",
              message: "Rekomendasi sudah masuk arsip.",
            };
          }
          if (rec.assignment.status !== "proposed") {
            return {
              ok: false as const,
              error: "INVALID_STATUS",
              message:
                "Hanya penugasan berstatus usulan (proposed) yang dapat disetujui massal.",
            };
          }

          const snapshot = {
            official_status: rec.officialStatus,
            recommendation_points: asStringArray(rec.recommendationPts),
          };
          const updated = await tx.assignment.updateMany({
            where: {
              recommendationId: item.id,
              version: item.version,
              status: "proposed",
            },
            data: {
              status: "approved",
              basedOnHash: rec.contentHash,
              approvedSnapshot: snapshot as Prisma.InputJsonValue,
              approvedBy: actor.id,
              approvedAt: nowDate,
              updatedBy: actor.id,
              updatedAt: nowDate,
              version: { increment: 1 },
            },
          });

          if (updated.count === 0) {
            return {
              ok: false as const,
              error: "VERSION_CONFLICT",
              message: "Versi atau status penugasan telah berubah.",
            };
          }

          await tx.proposalQueue.deleteMany({
            where: { recommendationId: item.id },
          });

          await tx.auditLog.create({
            data: {
              at: nowDate,
              operatorId: actor.id,
              action: "approve",
              target: item.id,
              detail: {
                bulk: true,
                version: item.version + 1,
                primary_agency_id: rec.assignment.primaryAgencyId,
              },
            },
          });

          return { ok: true as const };
        });

        if (res.ok) {
          approved.push(item.id);
        } else {
          skipped.push({ id: item.id, error: res.error, message: res.message });
        }
      }

      return { approved, skipped };
    },

    async updateAssignment(id, input, actor, nowDate = new Date()) {
      return db.$transaction(async (tx) => {
        const [rec, agencies] = await Promise.all([
          tx.recommendation.findUnique({
            where: { ...liveRecommendations.where(), id },
            include: { assignment: true },
          }),
          loadAgencyMap(tx),
        ]);

        if (!rec || !rec.assignment) {
          return {
            ok: false,
            status: 404,
            error: "NOT_FOUND",
            message: "Penugasan rekomendasi tidak ditemukan.",
          };
        }
        if (!rec.isCurrent) {
          return {
            ok: false,
            status: 409,
            error: "ARCHIVED",
            message: "Rekomendasi sudah masuk arsip dan tidak dapat diubah.",
          };
        }

        const existing = mapPrismaAssignment(rec.assignment);
        const pts = asStringArray(rec.recommendationPts);
        const validationErr = validateUpdateAgainstAgencies(
          input,
          pts.length,
          existing,
          agencies,
        );
        if (validationErr) return validationErr;

        const mergedExtras = mergeExtraActions(
          input.extra_actions,
          existing.extraActions,
          actor.id,
        );
        const snapshot = {
          official_status: rec.officialStatus,
          recommendation_points: pts,
        };

        const updated = await tx.assignment.updateMany({
          where: { recommendationId: id, version: input.version },
          data: {
            status: "approved",
            origin: "operator",
            basedOnHash: rec.contentHash,
            primaryAgencyId: input.primary_agency_id,
            supportAgencyIds:
              input.support_agency_ids as Prisma.InputJsonValue,
            priority: input.priority,
            slaTarget: input.sla_target,
            pointOwners: input.point_owners as Prisma.InputJsonValue,
            extraActions: mergedExtras as unknown as Prisma.InputJsonValue,
            note: input.note,
            approvedSnapshot: snapshot as Prisma.InputJsonValue,
            approvedBy: actor.id,
            approvedAt: nowDate,
            updatedBy: actor.id,
            updatedAt: nowDate,
            version: { increment: 1 },
          },
        });

        if (updated.count === 0) {
          const latest = await tx.assignment.findUnique({
            where: { recommendationId: id },
          });
          if (!latest) {
            return {
              ok: false,
              status: 404,
              error: "NOT_FOUND",
              message: "Penugasan rekomendasi tidak ditemukan.",
            };
          }
          const names = await loadOperatorNames([latest.updatedBy], tx);
          return {
            ok: false,
            status: 409,
            error: "VERSION_CONFLICT",
            message:
              "Penugasan baru saja diubah oleh operator lain. Muat ulang data sebelum menyimpan.",
            current_version: latest.version,
            updated_by: latest.updatedBy,
            updated_by_name: latest.updatedBy
              ? (names.get(latest.updatedBy) ?? null)
              : null,
            updated_at: latest.updatedAt.toISOString(),
          };
        }

        await tx.proposalQueue.deleteMany({
          where: { recommendationId: id },
        });

        await tx.auditLog.create({
          data: {
            at: nowDate,
            operatorId: actor.id,
            action: "edit",
            target: id,
            detail: {
              version: input.version + 1,
              primary_agency_id: input.primary_agency_id,
              support_agency_ids: input.support_agency_ids,
              priority: input.priority,
              sla_target: input.sla_target,
            },
          },
        });

        const saved = await tx.assignment.findUniqueOrThrow({
          where: { recommendationId: id },
        });
        const mapped = mapPrismaAssignment(saved);
        const names = await loadOperatorNames(
          [mapped.approvedBy, mapped.updatedBy],
          tx,
        );
        return {
          ok: true,
          assignment: serializeAssignmentDetail(mapped, pts, agencies, names),
        };
      });
    },

    async requestProposals(
      recommendationIds,
      includeApproved,
      actor,
      nowDate = new Date(),
    ) {
      const uniqueIds = Array.from(new Set(recommendationIds));
      const recs = await db.recommendation.findMany({
        where: { ...liveRecommendations.where(), id: { in: uniqueIds } },
        include: { assignment: { select: { status: true } } },
      });
      const byId = new Map(recs.map((r) => [r.id, r]));

      const toQueue: string[] = [];
      let skipped = 0;

      for (const id of uniqueIds) {
        const rec = byId.get(id);
        if (!rec || !rec.isCurrent) {
          skipped += 1;
          continue;
        }
        if (rec.assignment?.status === "approved" && !includeApproved) {
          skipped += 1;
          continue;
        }
        toQueue.push(id);
      }

      if (toQueue.length > 0) {
        await db.$transaction(async (tx) => {
          for (const id of toQueue) {
            await tx.proposalQueue.upsert({
              where: { recommendationId: id },
              create: {
                recommendationId: id,
                includeApproved,
                requestedBy: actor.id,
                requestedAt: nowDate,
              },
              update: {
                includeApproved,
                requestedBy: actor.id,
                requestedAt: nowDate,
              },
            });
          }

          await tx.auditLog.create({
            data: {
              at: nowDate,
              operatorId: actor.id,
              action: "request_proposal",
              target: toQueue[0] ?? null,
              detail: {
                queued: toQueue.length,
                skipped,
                include_approved: includeApproved,
                recommendation_ids: toQueue,
              },
            },
          });
        });
      }

      return { queued: toQueue.length, skipped };
    },
  };
}

export interface MemoryOperatorPicStore extends OperatorPicStore {
  readonly recommendations: Map<string, PicRecommendationRow>;
  readonly assignments: Map<string, PicAssignmentRow>;
  readonly agencies: Map<string, PicAgencyRow>;
  readonly proposalQueue: Map<
    string,
    {
      recommendationId: string;
      includeApproved: boolean;
      requestedBy: string | null;
      requestedAt: Date;
    }
  >;
  readonly operators: Map<string, PicOperatorActor>;
  readonly auditLogs: PicAuditRow[];
  readonly syncStates: Array<{
    job: string;
    lastSuccessAt: Date | null;
    consecutiveFails: number;
  }>;
}

function createSeededAgencyMap(): Map<string, PicAgencyRow> {
  const map = new Map<string, PicAgencyRow>();
  for (const seed of AGENCY_SEEDS) {
    map.set(seed.id, {
      id: seed.id,
      name: seed.name,
      role: seed.role,
      division: seed.division ?? null,
      keywords: asStringArray(seed.keywords),
      regionFocus: seed.regionFocus ?? null,
      maxCapacity: seed.maxCapacity,
      active: true,
    });
  }
  return map;
}

export function createMemoryOperatorPicStore(): MemoryOperatorPicStore {
  const recommendations = new Map<string, PicRecommendationRow>();
  const assignments = new Map<string, PicAssignmentRow>();
  const agencies = createSeededAgencyMap();
  const proposalQueue = new Map<
    string,
    {
      recommendationId: string;
      includeApproved: boolean;
      requestedBy: string | null;
      requestedAt: Date;
    }
  >();
  const operators = new Map<string, PicOperatorActor>();
  const auditLogs: PicAuditRow[] = [];
  const syncStates: Array<{
    job: string;
    lastSuccessAt: Date | null;
    consecutiveFails: number;
  }> = [];
  let nextAuditId = 1;

  function operatorNameMap(): Map<string, string> {
    return new Map(
      Array.from(operators.values()).map((o) => [o.id, o.displayName]),
    );
  }

  return {
    recommendations,
    assignments,
    agencies,
    proposalQueue,
    operators,
    auditLogs,
    syncStates,

    async listRecommendations(params, nowDate = new Date()) {
      const countsByQueue: Record<RecommendationQueueFilter, number> = {
        proposed: 0,
        needs_review: 0,
        approved: 0,
        pending_proposal: 0,
        all: 0,
      };
      const countsByCategory: Record<RecommendationCategory, number> = {
        VAR: 0,
        VEN: 0,
        GERAKAN_TANAH: 0,
        GEMPA_BUMI: 0,
      };
      let proposedCriticalHigh = 0;

      const entries: Array<{
        rec: PicRecommendationRow;
        assignment: PicAssignmentRow | null;
        inQueue: boolean;
        queueKey: Exclude<RecommendationQueueFilter, "all">;
      }> = [];

      for (const rec of recommendations.values()) {
        if (rec.isCurrent !== !params.archived) continue;
        const assignment = assignments.get(rec.id) ?? null;
        const inQueue = proposalQueue.has(rec.id);
        const queueKey = getEffectiveQueueKey(assignment, inQueue);
        const effPriority = assignment?.priority ?? rec.priority;

        countsByQueue[queueKey] += 1;
        countsByQueue.all += 1;
        countsByCategory[rec.category] += 1;
        if (
          queueKey === "proposed" &&
          (effPriority === "Kritis" || effPriority === "Tinggi")
        ) {
          proposedCriticalHigh += 1;
        }
        entries.push({ rec, assignment, inQueue, queueKey });
      }

      const qLower = params.q?.trim().toLowerCase() ?? "";
      const filtered = entries.filter((entry) => {
        if (params.queue !== "all" && entry.queueKey !== params.queue) {
          return false;
        }
        if (
          params.categories.length > 0 &&
          !params.categories.includes(entry.rec.category)
        ) {
          return false;
        }
        const effPriority = entry.assignment?.priority ?? entry.rec.priority;
        if (
          params.priorities.length > 0 &&
          !params.priorities.includes(effPriority)
        ) {
          return false;
        }
        if (
          params.agency &&
          entry.assignment?.primaryAgencyId !== params.agency
        ) {
          return false;
        }
        if (qLower) {
          const hay = [
            entry.rec.id,
            entry.rec.title,
            entry.rec.location,
            entry.rec.province ?? "",
            entry.rec.volcanoCode ?? "",
            entry.rec.officialStatus,
            entry.rec.recommendationText,
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(qLower)) return false;
        }
        return true;
      });

      filtered.sort(sortRecommendationsForQueue);

      const total = filtered.length;
      const start = (params.page - 1) * PIC_PAGE_SIZE;
      const paged = filtered.slice(start, start + PIC_PAGE_SIZE);
      const opNames = operatorNameMap();

      return {
        items: paged.map(({ rec, assignment, inQueue }) => ({
          id: rec.id,
          category: rec.category,
          source_ref: rec.sourceRef,
          title: rec.title,
          location: rec.location,
          province: rec.province,
          official_status: rec.officialStatus,
          official_status_since: rec.officialStatusSince,
          volcano_code: rec.volcanoCode,
          magnitude: rec.magnitude,
          depth_km: rec.depthKm,
          tsunami_potential: rec.tsunamiPotential,
          published_at: rec.publishedAt.toISOString(),
          published_tz: rec.publishedTz,
          recommendation_snippet: buildRecommendationSnippet(
            rec.recommendationText,
          ),
          priority: assignment?.priority ?? rec.priority,
          is_current: rec.isCurrent,
          fetched_at: rec.fetchedAt.toISOString(),
          pending_in_queue: inQueue || !assignment,
          assignment: assignment
            ? {
                status: assignment.status,
                origin: assignment.origin,
                model: assignment.model,
                primary_agency_id: assignment.primaryAgencyId,
                primary_agency_name:
                  agencies.get(assignment.primaryAgencyId)?.name ??
                  assignment.primaryAgencyId,
                support_agency_ids: assignment.supportAgencyIds,
                support_agency_names: assignment.supportAgencyIds.map(
                  (id) => agencies.get(id)?.name ?? id,
                ),
                priority: assignment.priority,
                sla_target: assignment.slaTarget,
                point_count: rec.recommendationPts.length,
                assigned_point_count: assignment.pointOwners.filter(Boolean).length,
                extra_action_count: assignment.extraActions.length,
                version: assignment.version,
                approved_by_name: assignment.approvedBy
                  ? (opNames.get(assignment.approvedBy) ?? null)
                  : null,
                approved_at: assignment.approvedAt
                  ? assignment.approvedAt.toISOString()
                  : null,
                updated_at: assignment.updatedAt.toISOString(),
              }
            : null,
        })),
        counts: {
          by_queue: countsByQueue,
          by_category: countsByCategory,
          proposed_critical_high: proposedCriticalHigh,
        },
        page: params.page,
        page_size: PIC_PAGE_SIZE,
        total,
        sources: computePicSources(syncStates, nowDate),
      };
    },

    async getRecommendationDetail(id, nowDate = new Date()) {
      const rec = recommendations.get(id);
      if (!rec) return null;

      const assignment = assignments.get(id) ?? null;
      const opNames = operatorNameMap();

      let primaryWorkload: RecommendationDetailResult["primary_workload"] = null;
      if (assignment) {
        let activeCount = 0;
        for (const a of assignments.values()) {
          const r = recommendations.get(a.recommendationId);
          if (r?.isCurrent && a.primaryAgencyId === assignment.primaryAgencyId) {
            activeCount += 1;
          }
        }
        const primary = agencies.get(assignment.primaryAgencyId);
        if (primary) {
          primaryWorkload = {
            agency_id: primary.id,
            name: primary.name,
            max_capacity: primary.maxCapacity,
            active_count: activeCount,
            over_capacity: activeCount > primary.maxCapacity,
          };
        }
      }

      const history = auditLogs
        .filter((a) => a.target === id)
        .sort((a, b) => b.at.getTime() - a.at.getTime())
        .slice(0, 20)
        .map((a) => ({
          id: a.id,
          at: a.at.toISOString(),
          operator_id: a.operatorId,
          operator_name: a.operatorId
            ? (opNames.get(a.operatorId) ?? a.operatorName)
            : "Sistem",
          action: a.action,
          target: a.target,
          detail: a.detail,
        }));

      return {
        recommendation: {
          id: rec.id,
          category: rec.category,
          source_ref: rec.sourceRef,
          title: rec.title,
          location: rec.location,
          province: rec.province,
          lat: rec.lat,
          lng: rec.lng,
          official_status: rec.officialStatus,
          official_status_since: rec.officialStatusSince,
          volcano_code: rec.volcanoCode,
          magnitude: rec.magnitude,
          depth_km: rec.depthKm,
          tsunami_potential: rec.tsunamiPotential,
          published_at: rec.publishedAt.toISOString(),
          published_tz: rec.publishedTz,
          reporter: rec.reporter,
          recommendation_text: rec.recommendationText,
          recommendation_points: rec.recommendationPts,
          source_url: rec.sourceUrl,
          priority: rec.priority,
          content_hash: rec.contentHash,
          is_current: rec.isCurrent,
          fetched_at: rec.fetchedAt.toISOString(),
          pending_in_queue: proposalQueue.has(id) || !assignment,
        },
        assignment: assignment
          ? serializeAssignmentDetail(
              assignment,
              rec.recommendationPts,
              agencies,
              opNames,
            )
          : null,
        primary_workload: primaryWorkload,
        history,
        sources: computePicSources(syncStates, nowDate),
      };
    },

    async approveAssignment(id, version, actor, nowDate = new Date()) {
      operators.set(actor.id, actor);
      const rec = recommendations.get(id);
      const existing = assignments.get(id);
      if (!rec || !existing) {
        return {
          ok: false,
          status: 404,
          error: "NOT_FOUND",
          message: "Penugasan rekomendasi tidak ditemukan.",
        };
      }
      if (!rec.isCurrent) {
        return {
          ok: false,
          status: 409,
          error: "ARCHIVED",
          message: "Rekomendasi sudah masuk arsip dan tidak dapat disetujui.",
        };
      }
      if (existing.version !== version) {
        const opNames = operatorNameMap();
        return {
          ok: false,
          status: 409,
          error: "VERSION_CONFLICT",
          message:
            "Penugasan telah diperbarui oleh operator lain. Muat ulang data terbaru sebelum menyetujui.",
          current_version: existing.version,
          updated_by: existing.updatedBy,
          updated_by_name: existing.updatedBy
            ? (opNames.get(existing.updatedBy) ?? null)
            : null,
          updated_at: existing.updatedAt.toISOString(),
        };
      }

      const prevStatus = existing.status;
      const next: PicAssignmentRow = {
        ...existing,
        status: "approved",
        basedOnHash: rec.contentHash,
        approvedSnapshot: {
          official_status: rec.officialStatus,
          recommendation_points: rec.recommendationPts,
        },
        approvedBy: actor.id,
        approvedAt: nowDate,
        updatedBy: actor.id,
        updatedAt: nowDate,
        version: existing.version + 1,
      };
      assignments.set(id, next);
      proposalQueue.delete(id);

      auditLogs.push({
        id: String(nextAuditId++),
        at: nowDate,
        operatorId: actor.id,
        operatorName: actor.displayName,
        action: "approve",
        target: id,
        detail: {
          version: next.version,
          previous_status: prevStatus,
          primary_agency_id: next.primaryAgencyId,
        },
      });

      return {
        ok: true,
        assignment: serializeAssignmentDetail(
          next,
          rec.recommendationPts,
          agencies,
          operatorNameMap(),
        ),
      };
    },

    async approveAssignmentsBulk(items, actor, nowDate = new Date()) {
      operators.set(actor.id, actor);
      const approved: string[] = [];
      const skipped: ApproveBulkResult["skipped"] = [];

      for (const item of items) {
        const rec = recommendations.get(item.id);
        const existing = assignments.get(item.id);
        if (!rec || !existing) {
          skipped.push({
            id: item.id,
            error: "NOT_FOUND",
            message: "Penugasan rekomendasi tidak ditemukan.",
          });
          continue;
        }
        if (!rec.isCurrent) {
          skipped.push({
            id: item.id,
            error: "ARCHIVED",
            message: "Rekomendasi sudah masuk arsip.",
          });
          continue;
        }
        if (existing.status !== "proposed") {
          skipped.push({
            id: item.id,
            error: "INVALID_STATUS",
            message:
              "Hanya penugasan berstatus usulan (proposed) yang dapat disetujui massal.",
          });
          continue;
        }
        if (existing.version !== item.version) {
          skipped.push({
            id: item.id,
            error: "VERSION_CONFLICT",
            message: "Versi atau status penugasan telah berubah.",
          });
          continue;
        }

        const next: PicAssignmentRow = {
          ...existing,
          status: "approved",
          basedOnHash: rec.contentHash,
          approvedSnapshot: {
            official_status: rec.officialStatus,
            recommendation_points: rec.recommendationPts,
          },
          approvedBy: actor.id,
          approvedAt: nowDate,
          updatedBy: actor.id,
          updatedAt: nowDate,
          version: existing.version + 1,
        };
        assignments.set(item.id, next);
        proposalQueue.delete(item.id);
        auditLogs.push({
          id: String(nextAuditId++),
          at: nowDate,
          operatorId: actor.id,
          operatorName: actor.displayName,
          action: "approve",
          target: item.id,
          detail: {
            bulk: true,
            version: next.version,
            primary_agency_id: next.primaryAgencyId,
          },
        });
        approved.push(item.id);
      }

      return { approved, skipped };
    },

    async updateAssignment(id, input, actor, nowDate = new Date()) {
      operators.set(actor.id, actor);
      const rec = recommendations.get(id);
      const existing = assignments.get(id);
      if (!rec || !existing) {
        return {
          ok: false,
          status: 404,
          error: "NOT_FOUND",
          message: "Penugasan rekomendasi tidak ditemukan.",
        };
      }
      if (!rec.isCurrent) {
        return {
          ok: false,
          status: 409,
          error: "ARCHIVED",
          message: "Rekomendasi sudah masuk arsip dan tidak dapat diubah.",
        };
      }

      const validationErr = validateUpdateAgainstAgencies(
        input,
        rec.recommendationPts.length,
        existing,
        agencies,
      );
      if (validationErr) return validationErr;

      if (existing.version !== input.version) {
        const opNames = operatorNameMap();
        return {
          ok: false,
          status: 409,
          error: "VERSION_CONFLICT",
          message:
            "Penugasan baru saja diubah oleh operator lain. Muat ulang data sebelum menyimpan.",
          current_version: existing.version,
          updated_by: existing.updatedBy,
          updated_by_name: existing.updatedBy
            ? (opNames.get(existing.updatedBy) ?? null)
            : null,
          updated_at: existing.updatedAt.toISOString(),
        };
      }

      const mergedExtras = mergeExtraActions(
        input.extra_actions,
        existing.extraActions,
        actor.id,
      );
      const next: PicAssignmentRow = {
        ...existing,
        status: "approved",
        origin: "operator",
        basedOnHash: rec.contentHash,
        primaryAgencyId: input.primary_agency_id,
        supportAgencyIds: [...input.support_agency_ids],
        priority: input.priority,
        slaTarget: input.sla_target,
        pointOwners: [...input.point_owners],
        extraActions: mergedExtras,
        note: input.note,
        approvedSnapshot: {
          official_status: rec.officialStatus,
          recommendation_points: rec.recommendationPts,
        },
        approvedBy: actor.id,
        approvedAt: nowDate,
        updatedBy: actor.id,
        updatedAt: nowDate,
        version: existing.version + 1,
      };
      assignments.set(id, next);
      proposalQueue.delete(id);

      auditLogs.push({
        id: String(nextAuditId++),
        at: nowDate,
        operatorId: actor.id,
        operatorName: actor.displayName,
        action: "edit",
        target: id,
        detail: {
          version: next.version,
          primary_agency_id: next.primaryAgencyId,
          support_agency_ids: next.supportAgencyIds,
          priority: next.priority,
          sla_target: next.slaTarget,
        },
      });

      return {
        ok: true,
        assignment: serializeAssignmentDetail(
          next,
          rec.recommendationPts,
          agencies,
          operatorNameMap(),
        ),
      };
    },

    async requestProposals(
      recommendationIds,
      includeApproved,
      actor,
      nowDate = new Date(),
    ) {
      operators.set(actor.id, actor);
      const uniqueIds = Array.from(new Set(recommendationIds));
      const queuedIds: string[] = [];
      let skipped = 0;

      for (const id of uniqueIds) {
        const rec = recommendations.get(id);
        if (!rec || !rec.isCurrent) {
          skipped += 1;
          continue;
        }
        const assignment = assignments.get(id);
        if (assignment?.status === "approved" && !includeApproved) {
          skipped += 1;
          continue;
        }
        proposalQueue.set(id, {
          recommendationId: id,
          includeApproved,
          requestedBy: actor.id,
          requestedAt: nowDate,
        });
        queuedIds.push(id);
      }

      if (queuedIds.length > 0) {
        auditLogs.push({
          id: String(nextAuditId++),
          at: nowDate,
          operatorId: actor.id,
          operatorName: actor.displayName,
          action: "request_proposal",
          target: queuedIds[0] ?? null,
          detail: {
            queued: queuedIds.length,
            skipped,
            include_approved: includeApproved,
            recommendation_ids: queuedIds,
          },
        });
      }

      return { queued: queuedIds.length, skipped };
    },
  };
}
