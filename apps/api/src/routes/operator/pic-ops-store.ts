import { liveRecommendations } from "../../pic/live-recommendations";
import { randomBytes } from "node:crypto";
import type {
  AssignmentOrigin,
  AssignmentStatus,
  Prisma,
  PrismaClient,
  RecommendationCategory,
  WorkPriority,
} from "@prisma/client";
import type { SourcesMetadata } from "@vulkas/shared";
import { prisma } from "../../db";
import { DEFAULT_LLM_DAILY_LIMIT, wibDateKey } from "../../llm";
import { buildSources, resolveMagmaDataMode } from "../../magma/sources";
import type { SyncJobName } from "../../worker/storage";
import { SYNC_INTERVALS_MS } from "../../worker/sync-worker";

export const PIC_OPS_DISCLAIMER =
  "Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut.";

export const PUBLIC_RECOMMENDATIONS_PAGE_SIZE = 30;
export const MAX_EXPORT_IDS = 200;
export const MAX_SHARE_TEXT_ITEMS = 20;

export const PIC_RECOMMENDATION_ID_RE =
  /^(VAR|VEN|GT|GEMPA)-[A-Za-z0-9-]{1,80}$/;

const RELEVANT_SYNC_JOBS: readonly SyncJobName[] = [
  "var",
  "ven",
  "ground_movement",
  "earthquake",
];

const ALL_SYNC_JOBS: readonly SyncJobName[] = [
  "volcano_list",
  "var",
  "ven",
  "vona",
  "ground_movement",
  "earthquake",
];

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

const MONTH_SHORT_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

const TZ_OFFSET_HOURS: Readonly<Record<string, number>> = {
  WIB: 7,
  WITA: 8,
  WIT: 9,
};

export type PicQueueFilter =
  | "proposed"
  | "needs_review"
  | "approved"
  | "pending_proposal"
  | "all";

export interface PicOpsAgencyRecord {
  id: string;
  name: string;
  role: string;
  division: string | null;
  keywords: string[];
  regionFocus: string | null;
  maxCapacity: number;
  active: boolean;
  updatedAt: Date;
}

export interface PicOpsExtraAction {
  agency_id: string;
  text: string;
  added_by?: string | null;
}

export interface PicOpsRecommendationRecord {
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

export interface PicOpsAssignmentRecord {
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
  extraActions: PicOpsExtraAction[];
  reason: string | null;
  note: string | null;
  approvedSnapshot: Record<string, unknown> | null;
  version: number;
  approvedBy: string | null;
  approvedAt: Date | null;
  updatedBy: string | null;
  updatedAt: Date;
}

export interface PicOpsSyncStateRecord {
  job: string;
  lastSuccessAt: Date | null;
  lastAttemptAt: Date | null;
  consecutiveFails: number;
  lastError: string | null;
  notBefore: Date | null;
}

export interface AgencyWorkloadItem {
  agency_id: string;
  name: string;
  role: string;
  active: boolean;
  max_capacity: number;
  active_count: number;
  critical_or_high_count: number;
  over_capacity: boolean;
}

export interface AgencyApiItem {
  id: string;
  name: string;
  role: string;
  division: string | null;
  keywords: string[];
  region_focus: string | null;
  max_capacity: number;
  active: boolean;
  active_count: number;
  updated_at: string;
}

export interface CreateAgencyInput {
  name: string;
  role: string;
  division?: string | null;
  region_focus?: string | null;
  keywords: string[];
  max_capacity: number;
}

export interface UpdateAgencyInput {
  name?: string;
  role?: string;
  division?: string | null;
  region_focus?: string | null;
  keywords?: string[];
  max_capacity?: number;
  active?: boolean;
}

export type AgencyMutationResult =
  | { ok: true; agency: AgencyApiItem }
  | {
      ok: false;
      status: 404 | 409;
      error: "NOT_FOUND" | "AGENCY_NAME_TAKEN" | "LAST_ACTIVE_AGENCY";
      message: string;
    };

export interface SystemStatusResult {
  mode: "LIVE API" | "SNAPSHOT LOKAL";
  sync_state: Array<{
    job: string;
    last_success_at: string | null;
    last_attempt_at: string | null;
    consecutive_fails: number;
    stale: boolean;
    last_error: string | null;
    not_before: string | null;
  }>;
  llm: {
    provider: string;
    model: string | null;
    today_requests: number;
    daily_limit: number;
    available: boolean;
  };
  queue_length: number;
  sources: SourcesMetadata & { pic_disclaimer: string };
}

export interface ExportQueryParams {
  queue: PicQueueFilter;
  categories: RecommendationCategory[];
  priorities: WorkPriority[];
  agency?: string;
  q?: string;
  archived: boolean;
  ids?: string[];
  includeProposed: boolean;
}

export interface ExportDatasetItem {
  id: string;
  title: string;
  category: RecommendationCategory;
  location: string;
  province: string | null;
  official_status: string;
  official_status_since: string | null;
  volcano_code: string | null;
  magnitude: number | null;
  tsunami_potential: boolean | null;
  published_at: string;
  published_tz: string | null;
  assignment_status: AssignmentStatus | null;
  priority: WorkPriority;
  sla_target: string;
  primary_agency_id: string | null;
  primary_agency_name: string | null;
  support_agency_ids: string[];
  support_agency_names: string[];
  actions: string[];
  approved_by_name: string | null;
  approved_at: string | null;
}

export interface ExportDatasetResult {
  items: ExportDatasetItem[];
  sources: SourcesMetadata & { pic_disclaimer: string };
}

export interface PublicRecommendationAssignment {
  primary_agency: {
    name: string;
    role: string;
  };
  support_agencies: string[];
  actions: string[];
  approved_on: string | null;
  under_review: boolean;
  verified: boolean;
}

export interface PublicRecommendationItem {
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
  fetched_at: string;
  assignment: PublicRecommendationAssignment | null;
}

export interface PublicRecommendationListParams {
  categories: RecommendationCategory[];
  q?: string;
  page: number;
}

export interface PublicRecommendationListResult {
  items: PublicRecommendationItem[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  sources: SourcesMetadata & { pic_disclaimer: string };
}

export interface PublicRecommendationDetailResult {
  recommendation: PublicRecommendationItem;
  sources: SourcesMetadata & { pic_disclaimer: string };
}

export interface OperatorPicOpsStore {
  getWorkload(): Promise<AgencyWorkloadItem[]>;
  listAgencies(): Promise<AgencyApiItem[]>;
  createAgency(
    input: CreateAgencyInput,
    actorId: string,
    nowDate?: Date,
  ): Promise<AgencyMutationResult>;
  updateAgency(
    id: string,
    input: UpdateAgencyInput,
    actorId: string,
    nowDate?: Date,
  ): Promise<AgencyMutationResult>;
  deleteAgency(
    id: string,
    actorId: string,
    nowDate?: Date,
  ): Promise<
    | { ok: true; deleted: boolean; agency: AgencyApiItem }
    | { ok: false; status: 404 | 409; error: string; message: string }
  >;
  getSystemStatus(nowDate?: Date): Promise<SystemStatusResult>;
  queryExportDataset(
    params: ExportQueryParams,
    nowDate?: Date,
  ): Promise<ExportDatasetResult>;
}

export interface PublicRecommendationsStore {
  listPublicRecommendations(
    params: PublicRecommendationListParams,
    nowDate?: Date,
  ): Promise<PublicRecommendationListResult>;
  getPublicRecommendationById(
    id: string,
    nowDate?: Date,
  ): Promise<PublicRecommendationDetailResult | null>;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function asNullableStringArray(value: unknown): (string | null)[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => (typeof item === "string" ? item : null));
}

function asExtraActions(value: unknown): PicOpsExtraAction[] {
  if (!Array.isArray(value)) return [];
  const out: PicOpsExtraAction[] = [];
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

function getEffectiveQueueKey(
  assignment: { status: AssignmentStatus } | null,
  inQueue: boolean,
): PicQueueFilter {
  if (!assignment || inQueue) return "pending_proposal";
  return assignment.status;
}

export function slugifyAgencyId(name: string, randomSuffix?: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32)
    .replace(/-+$/g, "");
  const slug = base || "instansi";
  const suffix =
    randomSuffix ??
    randomBytes(3)
      .toString("hex")
      .slice(0, 4);
  return `pic-${slug}-${suffix}`;
}

export function sanitizeSystemError(raw: string | null | undefined): string | null {
  if (!raw || raw.trim().length === 0) return null;
  let cleaned = raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [disembunyikan]")
    .replace(/(secret_key|app_id|api_key|token|password)=[^&\s]+/gi, "$1=[disembunyikan]")
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "database://[disembunyikan]")
    .replace(/https?:\/\/[^\s?]+\?[^\s]+/gi, (match) => {
      const idx = match.indexOf("?");
      return idx >= 0 ? `${match.slice(0, idx)}?[query-disembunyikan]` : match;
    })
    .trim();
  if (cleaned.length > 240) {
    cleaned = `${cleaned.slice(0, 237)}...`;
  }
  return cleaned;
}

export function isSyncJobStale(
  state: Pick<PicOpsSyncStateRecord, "job" | "lastSuccessAt" | "consecutiveFails">,
  nowDate: Date,
): boolean {
  if (state.consecutiveFails >= 2) return true;
  const intervalMs =
    SYNC_INTERVALS_MS[state.job as SyncJobName] ?? 30 * 60_000;
  if (state.lastSuccessAt !== null) {
    return nowDate.getTime() - state.lastSuccessAt.getTime() > 2 * intervalMs;
  }
  return false;
}

export function computePicOpsSources(
  syncStates: ReadonlyArray<
    Pick<PicOpsSyncStateRecord, "job" | "lastSuccessAt" | "consecutiveFails">
  >,
  nowDate: Date,
): SourcesMetadata & { pic_disclaimer: string } {
  const staleSources: string[] = [];
  let oldestSuccessMs: number | null = null;
  const byJob = new Map(syncStates.map((s) => [s.job, s]));

  for (const job of RELEVANT_SYNC_JOBS) {
    const state = byJob.get(job);
    if (!state) continue;
    if (isSyncJobStale(state, nowDate)) {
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
    pic_disclaimer: PIC_OPS_DISCLAIMER,
  };
}

function formatDateTimeId(date: Date, tzLabel?: string | null): string {
  const tzKey = (tzLabel ?? "WIB").toUpperCase();
  const offsetHours = TZ_OFFSET_HOURS[tzKey] ?? 7;
  const displayTz = TZ_OFFSET_HOURS[tzKey] !== undefined ? tzKey : "WIB";
  const shifted = new Date(date.getTime() + offsetHours * 60 * 60 * 1000);
  const day = shifted.getUTCDate();
  const month = MONTH_SHORT_ID[shifted.getUTCMonth()] ?? "Jan";
  const year = shifted.getUTCFullYear();
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${day} ${month} ${year}, ${hh}.${mm} ${displayTz}`;
}

function formatTimeId(date: Date, tzLabel?: string | null): string {
  const tzKey = (tzLabel ?? "WIB").toUpperCase();
  const offsetHours = TZ_OFFSET_HOURS[tzKey] ?? 7;
  const shifted = new Date(date.getTime() + offsetHours * 60 * 60 * 1000);
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${hh}.${mm}`;
}

/**
 * R-CSV: Sel yang diawali `=`, `+`, `-`, `@`, tab (`\t`), atau CR (`\r`)
 * diberi awalan `'` untuk mencegah formula injection di Excel/Calc/Sheets.
 */
export function sanitizeCsvCell(
  raw: string | number | boolean | null | undefined,
): string {
  if (raw === null || raw === undefined) return "";
  let str = String(raw);
  if (/^[=+\-@\t\r]/.test(str) || /^\s+[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatAssignmentStatusLabel(status: AssignmentStatus | null): string {
  switch (status) {
    case "approved":
      return "Disetujui";
    case "needs_review":
      return "Perlu ditinjau ulang";
    case "proposed":
      return "Usulan (belum disetujui)";
    default:
      return "Belum ada penugasan";
  }
}

export const CSV_HEADERS = [
  "ID",
  "Judul",
  "Kategori",
  "Lokasi",
  "Status Resmi",
  "Terbit",
  "Status Penugasan",
  "Prioritas",
  "SLA",
  "PIC Utama",
  "Pendukung",
  "Tindak Lanjut",
  "Disetujui Oleh",
  "Disetujui Pada",
] as const;

export function buildExportCsv(
  items: readonly ExportDatasetItem[],
  sources: SourcesMetadata & { pic_disclaimer: string },
): string {
  const lines: string[] = [];
  lines.push(CSV_HEADERS.map((h) => sanitizeCsvCell(h)).join(","));

  const updatedLabel = formatDateTimeId(new Date(sources.updated_at), "WIB");
  const attributionText = `Sumber: ${sources.provider} · Diperbarui ${updatedLabel} · ${sources.pic_disclaimer} ${sources.disclaimer}`;
  const attributionRow = [
    sanitizeCsvCell(attributionText),
    ...Array.from({ length: CSV_HEADERS.length - 1 }, () => ""),
  ];
  lines.push(attributionRow.join(","));

  for (const item of items) {
    const publishedFormatted = formatDateTimeId(
      new Date(item.published_at),
      item.published_tz,
    );
    const approvedFormatted = item.approved_at
      ? formatDateTimeId(new Date(item.approved_at), "WIB")
      : "";
    const row = [
      item.id,
      item.title,
      item.category,
      item.location,
      item.official_status,
      publishedFormatted,
      formatAssignmentStatusLabel(item.assignment_status),
      item.priority,
      item.sla_target,
      item.primary_agency_name ?? "",
      item.support_agency_names.join(", "),
      item.actions.join(" | "),
      item.approved_by_name ?? "",
      approvedFormatted,
    ].map((cell) => sanitizeCsvCell(cell));
    lines.push(row.join(","));
  }

  return `${lines.join("\n")}\n`;
}

function formatShareItemHeader(item: ExportDatasetItem): string {
  if (
    item.category === "GEMPA_BUMI" &&
    typeof item.magnitude === "number" &&
    Number.isFinite(item.magnitude)
  ) {
    const magId = item.magnitude.toFixed(1).replace(".", ",");
    const tsunamiText =
      item.tsunami_potential === true
        ? "Berpotensi tsunami"
        : "Tidak berpotensi tsunami";
    return `[${item.priority}] ${item.title} — M ${magId} · ${tsunamiText}`;
  }
  return `[${item.priority}] ${item.title} — ${item.location} · ${item.official_status}`;
}

export function buildShareText(
  items: readonly ExportDatasetItem[],
  sources: SourcesMetadata & { pic_disclaimer: string },
  nowDate: Date = new Date(),
): { text: string; included: number; total: number; truncated: boolean } {
  const lines: string[] = [];
  lines.push(`*Pembagian PIC — VULKAS* (per ${formatDateTimeId(nowDate, "WIB")})`);

  const slice = items.slice(0, MAX_SHARE_TEXT_ITEMS);
  slice.forEach((item, idx) => {
    lines.push(`${idx + 1}. ${formatShareItemHeader(item)}`);

    const picName = item.primary_agency_name ?? "Belum ditetapkan";
    const statusSuffix =
      item.assignment_status === "proposed"
        ? " (usulan, belum disetujui)"
        : item.assignment_status === "needs_review"
          ? " (perlu ditinjau ulang)"
          : item.assignment_status === null
            ? " (belum disetujui)"
            : "";
    lines.push(`   • PIC utama: ${picName}${statusSuffix}`);

    const metaParts: string[] = [];
    if (item.support_agency_names.length > 0) {
      metaParts.push(`Pendukung: ${item.support_agency_names.join(", ")}`);
    }
    if (item.sla_target) {
      metaParts.push(`SLA: ${item.sla_target}`);
    }
    if (metaParts.length > 0) {
      lines.push(`   • ${metaParts.join(" · ")}`);
    }

    if (
      item.assignment_status === "approved" &&
      item.approved_by_name &&
      item.approved_at
    ) {
      lines.push(
        `   • Disetujui — ${item.approved_by_name}, ${formatTimeId(new Date(item.approved_at), "WIB")}`,
      );
    }
  });

  const remaining = items.length - slice.length;
  if (remaining > 0) {
    lines.push(
      `…dan ${remaining} lainnya. Lihat dasbor untuk daftar lengkap.`,
    );
  }

  const updatedLabel = formatDateTimeId(new Date(sources.updated_at), "WIB");
  lines.push(`Sumber: ${sources.provider} · Diperbarui ${updatedLabel}.`);
  lines.push(`${sources.pic_disclaimer} ${sources.disclaimer}`);

  return {
    text: lines.join("\n"),
    included: slice.length,
    total: items.length,
    truncated: remaining > 0,
  };
}

function buildPublicActions(
  recPts: readonly string[],
  assignment: PicOpsAssignmentRecord,
  agencyMap: ReadonlyMap<string, PicOpsAgencyRecord>,
): string[] {
  const snapshotPts = asStringArray(assignment.approvedSnapshot?.recommendation_points);
  const points =
    assignment.status === "needs_review" && snapshotPts.length > 0
      ? snapshotPts
      : recPts;

  const actions: string[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    if (!pt) continue;
    const ownerId = assignment.pointOwners[i] ?? null;
    if (ownerId) {
      const agencyName = agencyMap.get(ownerId)?.name ?? ownerId;
      actions.push(`[${agencyName}] ${pt}`);
    } else {
      actions.push(`[Belum ada instansi] ${pt}`);
    }
  }

  for (const ea of assignment.extraActions) {
    const agencyName = agencyMap.get(ea.agency_id)?.name ?? ea.agency_id;
    actions.push(`[${agencyName}] ${ea.text}`);
  }

  return actions;
}

/**
 * Allowlist ketat untuk respons publik (Bagian 7.11 & AC-12).
 * Tidak pernah menyertakan priority, sla, reason, note, origin, model, nama operator.
 * Penugasan `proposed` (usulan AI) ikut tampil dengan verified: false.
 */
export function toPublicRecommendationItem(
  rec: PicOpsRecommendationRecord,
  assignment: PicOpsAssignmentRecord | null,
  agencyMap: ReadonlyMap<string, PicOpsAgencyRecord>,
): PublicRecommendationItem {
  let publicAssignment: PublicRecommendationAssignment | null = null;

  if (assignment && (assignment.status === "approved" || assignment.status === "needs_review" || assignment.status === "proposed")
  ) {
    const primary = agencyMap.get(assignment.primaryAgencyId);
    publicAssignment = {
      primary_agency: {
        name: primary?.name ?? assignment.primaryAgencyId,
        role: primary?.role ?? "",
      },
      support_agencies: assignment.supportAgencyIds.map(
        (id) => agencyMap.get(id)?.name ?? id,
      ),
      actions: buildPublicActions(rec.recommendationPts, assignment, agencyMap),
      approved_on: assignment.approvedAt
        ? wibDateKey(assignment.approvedAt.getTime())
        : null,
            under_review: assignment.status === "needs_review",
      verified: assignment.status !== "proposed",
    };
  }

  return {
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
    recommendation_points: [...rec.recommendationPts],
    source_url: rec.sourceUrl,
    fetched_at: rec.fetchedAt.toISOString(),
    assignment: publicAssignment,
  };
}

function buildOperatorActions(
  recPts: readonly string[],
  assignment: PicOpsAssignmentRecord | null,
  agencyMap: ReadonlyMap<string, PicOpsAgencyRecord>,
): string[] {
  if (!assignment) return [];
  const actions: string[] = [];
  for (let i = 0; i < recPts.length; i += 1) {
    const pt = recPts[i];
    if (!pt) continue;
    const ownerId = assignment.pointOwners[i] ?? null;
    const label = ownerId
      ? (agencyMap.get(ownerId)?.name ?? ownerId)
      : "Belum ada instansi";
    actions.push(`[${label}] ${pt}`);
  }
  for (const ea of assignment.extraActions) {
    const agencyName = agencyMap.get(ea.agency_id)?.name ?? ea.agency_id;
    actions.push(`[${agencyName}] ${ea.text}`);
  }
  return actions;
}

function sortExportRows(
  a: {
    rec: PicOpsRecommendationRecord;
    assignment: PicOpsAssignmentRecord | null;
    inQueue: boolean;
  },
  b: {
    rec: PicOpsRecommendationRecord;
    assignment: PicOpsAssignmentRecord | null;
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

function matchesExportFilters(
  row: {
    rec: PicOpsRecommendationRecord;
    assignment: PicOpsAssignmentRecord | null;
    inQueue: boolean;
  },
  params: ExportQueryParams,
): boolean {
  if (!params.includeProposed) {
    if (
      !row.assignment ||
      (row.assignment.status !== "approved" &&
        row.assignment.status !== "needs_review")
    ) {
      return false;
    }
  }

  if (params.ids && params.ids.length > 0) {
    if (!params.ids.includes(row.rec.id)) return false;
  }

  if (params.queue !== "all") {
    const eff = getEffectiveQueueKey(row.assignment, row.inQueue);
    if (eff !== params.queue) return false;
  }

  if (
    params.categories.length > 0 &&
    !params.categories.includes(row.rec.category)
  ) {
    return false;
  }

  const effPriority = row.assignment?.priority ?? row.rec.priority;
  if (
    params.priorities.length > 0 &&
    !params.priorities.includes(effPriority)
  ) {
    return false;
  }

  if (params.agency) {
    if (!row.assignment) return false;
    const matchesAgency =
      row.assignment.primaryAgencyId === params.agency ||
      row.assignment.supportAgencyIds.includes(params.agency) ||
      row.assignment.pointOwners.includes(params.agency);
    if (!matchesAgency) return false;
  }

  if (params.q) {
    const needle = params.q.toLowerCase();
    const haystack = [
      row.rec.id,
      row.rec.title,
      row.rec.location,
      row.rec.province ?? "",
      row.rec.recommendationText,
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(needle)) return false;
  }

  return true;
}

function resolveLlmStatusInfo(
  todayRequests: number,
  env: Record<string, string | undefined> = process.env,
): SystemStatusResult["llm"] {
  const provider = (env.LLM_PROVIDER ?? "none").trim().toLowerCase() || "none";
  const modelRaw = (env.LLM_MODEL ?? "").trim();
  const model = provider === "none" ? null : modelRaw || null;
  const parsedLimit = Number(env.LLM_DAILY_REQUEST_LIMIT ?? DEFAULT_LLM_DAILY_LIMIT);
  const dailyLimit =
    Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.floor(parsedLimit)
      : DEFAULT_LLM_DAILY_LIMIT;

  let configured = false;
  if (provider === "ollama") {
    configured = Boolean((env.LLM_BASE_URL ?? "").trim());
  } else if (provider === "gemini") {
    configured = Boolean((env.LLM_API_KEY ?? "").trim() && model);
  } else if (provider !== "none") {
    configured = Boolean((env.LLM_BASE_URL ?? "").trim() && model);
  }

  return {
    provider,
    model,
    today_requests: todayRequests,
    daily_limit: dailyLimit,
    available: configured && todayRequests < dailyLimit,
  };
}

function buildWorkloadList(
  agencies: readonly PicOpsAgencyRecord[],
  activeAssignments: ReadonlyArray<{
    primaryAgencyId: string;
    priority: WorkPriority;
  }>,
): AgencyWorkloadItem[] {
  const counts = new Map<string, { total: number; critHigh: number }>();
  for (const a of activeAssignments) {
    const entry = counts.get(a.primaryAgencyId) ?? { total: 0, critHigh: 0 };
    entry.total += 1;
    if (a.priority === "Kritis" || a.priority === "Tinggi") {
      entry.critHigh += 1;
    }
    counts.set(a.primaryAgencyId, entry);
  }

  return [...agencies]
    .sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      return a.name.localeCompare(b.name, "id");
    })
    .map((ag) => {
      const c = counts.get(ag.id) ?? { total: 0, critHigh: 0 };
      return {
        agency_id: ag.id,
        name: ag.name,
        role: ag.role,
        active: ag.active,
        max_capacity: ag.maxCapacity,
        active_count: c.total,
        critical_or_high_count: c.critHigh,
        over_capacity: c.total > ag.maxCapacity,
      };
    });
}

function toAgencyApiItem(
  ag: PicOpsAgencyRecord,
  activeCount: number,
): AgencyApiItem {
  return {
    id: ag.id,
    name: ag.name,
    role: ag.role,
    division: ag.division,
    keywords: [...ag.keywords],
    region_focus: ag.regionFocus,
    max_capacity: ag.maxCapacity,
    active: ag.active,
    active_count: activeCount,
    updated_at: ag.updatedAt.toISOString(),
  };
}

type PrismaAgencyModel = Awaited<ReturnType<PrismaClient["agency"]["findMany"]>>[number];
type PrismaRecommendationModel = Awaited<
  ReturnType<PrismaClient["recommendation"]["findMany"]>
>[number];
type PrismaAssignmentModel = NonNullable<
  Awaited<ReturnType<PrismaClient["assignment"]["findUnique"]>>
>;

function mapPrismaAgency(ag: PrismaAgencyModel): PicOpsAgencyRecord {
  return {
    id: ag.id,
    name: ag.name,
    role: ag.role,
    division: ag.division,
    keywords: asStringArray(ag.keywords),
    regionFocus: ag.regionFocus,
    maxCapacity: ag.maxCapacity,
    active: ag.active,
    updatedAt: ag.updatedAt,
  };
}

function mapPrismaAgencyMap(
  agencies: readonly PrismaAgencyModel[],
): Map<string, PicOpsAgencyRecord> {
  return new Map(agencies.map((ag) => [ag.id, mapPrismaAgency(ag)]));
}

function mapPrismaRecommendation(
  r: PrismaRecommendationModel,
): PicOpsRecommendationRecord {
  return {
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
}

function mapPrismaAssignment(row: PrismaAssignmentModel): PicOpsAssignmentRecord {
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

export function createPrismaOperatorPicOpsStore(
  db: PrismaClient = prisma,
  env: Record<string, string | undefined> = process.env,
): OperatorPicOpsStore {
  return {
    async getWorkload() {
      const [agencies, assignments] = await Promise.all([
        db.agency.findMany(),
        db.assignment.findMany({
          where: { recommendation: { ...liveRecommendations.where(), isCurrent: true } },
          select: { primaryAgencyId: true, priority: true },
        }),
      ]);

      return buildWorkloadList(agencies.map(mapPrismaAgency), assignments);
    },

    async listAgencies() {
      const [agencies, groupedCounts] = await Promise.all([
        db.agency.findMany({
          orderBy: [{ active: "desc" }, { name: "asc" }],
        }),
        db.assignment.groupBy({
          by: ["primaryAgencyId"],
          where: { recommendation: { ...liveRecommendations.where(), isCurrent: true } },
          _count: { _all: true },
        }),
      ]);

      const countMap = new Map(
        groupedCounts.map((g) => [g.primaryAgencyId, g._count._all]),
      );

      return agencies.map((ag) =>
        toAgencyApiItem(mapPrismaAgency(ag), countMap.get(ag.id) ?? 0),
      );
    },

    async createAgency(input, actorId, nowDate = new Date()) {
      return db.$transaction(async (tx) => {
        const all = await tx.agency.findMany({ select: { id: true, name: true } });
        const normTarget = input.name.trim().toLowerCase();
        if (all.some((a) => a.name.trim().toLowerCase() === normTarget)) {
          return {
            ok: false,
            status: 409,
            error: "AGENCY_NAME_TAKEN",
            message: `Nama instansi '${input.name}' sudah ada.`,
          };
        }

        const existingIds = new Set(all.map((a) => a.id));
        let newId = slugifyAgencyId(input.name);
        while (existingIds.has(newId)) {
          newId = slugifyAgencyId(input.name);
        }

        const created = await tx.agency.create({
          data: {
            id: newId,
            name: input.name,
            role: input.role,
            division: input.division ?? null,
            regionFocus: input.region_focus ?? null,
            keywords: input.keywords as Prisma.InputJsonValue,
            maxCapacity: input.max_capacity,
            active: true,
          },
        });

        await tx.auditLog.create({
          data: {
            at: nowDate,
            operatorId: actorId,
            action: "agency_create",
            target: created.id,
            detail: {
              name: created.name,
              max_capacity: created.maxCapacity,
            },
          },
        });

        return {
          ok: true,
          agency: toAgencyApiItem(mapPrismaAgency(created), 0),
        };
      });
    },

    async updateAgency(id, input, actorId, nowDate = new Date()) {
      return db.$transaction(async (tx) => {
        const existing = await tx.agency.findUnique({ where: { id } });
        if (!existing) {
          return {
            ok: false,
            status: 404,
            error: "NOT_FOUND",
            message: "Instansi tidak ditemukan.",
          };
        }

        if (input.name !== undefined) {
          const all = await tx.agency.findMany({ select: { id: true, name: true } });
          const normTarget = input.name.trim().toLowerCase();
          if (
            all.some(
              (a) => a.id !== id && a.name.trim().toLowerCase() === normTarget,
            )
          ) {
            return {
              ok: false,
              status: 409,
              error: "AGENCY_NAME_TAKEN",
              message: `Nama instansi '${input.name}' sudah ada.`,
            };
          }
        }

        if (input.active === false && existing.active) {
          const activeCount = await tx.agency.count({
            where: { active: true },
          });
          if (activeCount <= 1) {
            return {
              ok: false,
              status: 409,
              error: "LAST_ACTIVE_AGENCY",
              message: "Minimal harus ada 1 instansi aktif.",
            };
          }
        }

        const updated = await tx.agency.update({
          where: { id },
          data: {
            name: input.name !== undefined ? input.name : undefined,
            role: input.role !== undefined ? input.role : undefined,
            division: input.division !== undefined ? input.division : undefined,
            regionFocus:
              input.region_focus !== undefined ? input.region_focus : undefined,
            keywords:
              input.keywords !== undefined
                ? (input.keywords as Prisma.InputJsonValue)
                : undefined,
            maxCapacity:
              input.max_capacity !== undefined ? input.max_capacity : undefined,
            active: input.active !== undefined ? input.active : undefined,
          },
        });

        await tx.auditLog.create({
          data: {
            at: nowDate,
            operatorId: actorId,
            action: "agency_update",
            target: id,
            detail: {
              name: updated.name,
              active: updated.active,
              max_capacity: updated.maxCapacity,
            },
          },
        });

        const activeAssignmentsCount = await tx.assignment.count({
          where: {
            primaryAgencyId: id,
            recommendation: { ...liveRecommendations.where(), isCurrent: true },
          },
        });

        return {
          ok: true,
          agency: toAgencyApiItem(
            mapPrismaAgency(updated),
            activeAssignmentsCount,
          ),
        };
      });
    },

    async deleteAgency(id, actorId, nowDate = new Date()) {
      return db.$transaction(async (tx) => {
        const existing = await tx.agency.findUnique({ where: { id } });
        if (!existing) {
          return {
            ok: false,
            status: 404,
            error: "NOT_FOUND",
            message: "Instansi tidak ditemukan.",
          };
        }

        if (existing.active) {
          const activeCount = await tx.agency.count({
            where: { active: true },
          });
          if (activeCount <= 1) {
            return {
              ok: false,
              status: 409,
              error: "LAST_ACTIVE_AGENCY",
              message: "Minimal harus ada 1 instansi aktif.",
            };
          }
        }

        const refCount = await tx.assignment.count({
          where: {
            OR: [
              { primaryAgencyId: id },
              { supportAgencyIds: { array_contains: [id] } },
            ],
          },
        });

        if (refCount > 0) {
          const updated = await tx.agency.update({
            where: { id },
            data: { active: false },
          });
          await tx.auditLog.create({
            data: {
              at: nowDate,
              operatorId: actorId,
              action: "agency_deactivate",
              target: id,
              detail: { name: updated.name, reason: "referenced_by_assignments" },
            },
          });
          return {
            ok: true,
            deleted: false,
            agency: toAgencyApiItem(mapPrismaAgency(updated), refCount),
          };
        }

        await tx.agency.delete({ where: { id } });
        await tx.auditLog.create({
          data: {
            at: nowDate,
            operatorId: actorId,
            action: "agency_delete",
            target: id,
            detail: { name: existing.name },
          },
        });
        return {
          ok: true,
          deleted: true,
          agency: toAgencyApiItem(mapPrismaAgency(existing), 0),
        };
      });
    },

    async getSystemStatus(nowDate = new Date()) {
      const provider =
        (env.LLM_PROVIDER ?? "none").trim().toLowerCase() || "none";
      const dayKey = wibDateKey(nowDate.getTime());

      const [syncRows, llmRow, queueLength] = await Promise.all([
        db.syncState.findMany(),
        db.llmUsage.findUnique({
          where: { day_provider: { day: dayKey, provider } },
        }),
        db.proposalQueue.count({ where: { recommendation: liveRecommendations.where() } }),
      ]);

      const byJob = new Map(syncRows.map((s) => [s.job, s]));
      const syncStateList = ALL_SYNC_JOBS.map((job) => {
        const row = byJob.get(job);
        if (!row) {
          return {
            job,
            last_success_at: null,
            last_attempt_at: null,
            consecutive_fails: 0,
            stale: false,
            last_error: null,
            not_before: null,
          };
        }
        return {
          job,
          last_success_at: row.lastSuccessAt
            ? row.lastSuccessAt.toISOString()
            : null,
          last_attempt_at: row.lastAttemptAt
            ? row.lastAttemptAt.toISOString()
            : null,
          consecutive_fails: row.consecutiveFails,
          stale: isSyncJobStale(row, nowDate),
          last_error: sanitizeSystemError(row.lastError),
          not_before: row.notBefore ? row.notBefore.toISOString() : null,
        };
      });

      return {
        mode: liveRecommendations.usingSnapshot ? "SNAPSHOT LOKAL" : resolveMagmaDataMode(env),
        sync_state: syncStateList,
        llm: resolveLlmStatusInfo(llmRow?.requests ?? 0, env),
        queue_length: queueLength,
        sources: computePicOpsSources(syncRows, nowDate),
      };
    },

    async queryExportDataset(params, nowDate = new Date()) {
      const [recs, agencies, syncStates] = await Promise.all([
        db.recommendation.findMany({
          where: { ...liveRecommendations.where(), isCurrent: !params.archived },
          include: {
            assignment: {
              include: {
                approver: { select: { displayName: true } },
              },
            },
            proposalQueue: { select: { recommendationId: true } },
          },
        }),
        db.agency.findMany(),
        db.syncState.findMany({
          select: { job: true, lastSuccessAt: true, consecutiveFails: true },
        }),
      ]);

      const agencyMap = mapPrismaAgencyMap(agencies);

      const parsed = recs
        .map((r) => ({
          rec: mapPrismaRecommendation(r),
          assignment: r.assignment ? mapPrismaAssignment(r.assignment) : null,
          approvedByName: r.assignment?.approver?.displayName ?? null,
          inQueue: Boolean(r.proposalQueue),
        }))
        .filter((row) => matchesExportFilters(row, params))
        .sort(sortExportRows);

      const items: ExportDatasetItem[] = parsed.map(
        ({ rec, assignment, approvedByName }) => {
          const primary = assignment
            ? agencyMap.get(assignment.primaryAgencyId)
            : undefined;
          return {
            id: rec.id,
            title: rec.title,
            category: rec.category,
            location: rec.location,
            province: rec.province,
            official_status: rec.officialStatus,
            official_status_since: rec.officialStatusSince,
            volcano_code: rec.volcanoCode,
            magnitude: rec.magnitude,
            tsunami_potential: rec.tsunamiPotential,
            published_at: rec.publishedAt.toISOString(),
            published_tz: rec.publishedTz,
            assignment_status: assignment?.status ?? null,
            priority: assignment?.priority ?? rec.priority,
            sla_target: assignment?.slaTarget ?? "",
            primary_agency_id: assignment?.primaryAgencyId ?? null,
            primary_agency_name: assignment
              ? (primary?.name ?? assignment.primaryAgencyId)
              : null,
            support_agency_ids: assignment ? [...assignment.supportAgencyIds] : [],
            support_agency_names: assignment
              ? assignment.supportAgencyIds.map(
                  (id) => agencyMap.get(id)?.name ?? id,
                )
              : [],
            actions: buildOperatorActions(
              rec.recommendationPts,
              assignment,
              agencyMap,
            ),
            approved_by_name: approvedByName,
            approved_at: assignment?.approvedAt
              ? assignment.approvedAt.toISOString()
              : null,
          };
        },
      );

      return {
        items,
        sources: computePicOpsSources(syncStates, nowDate),
      };
    },
  };
}

export function createPrismaPublicRecommendationsStore(
  db: PrismaClient = prisma,
): PublicRecommendationsStore {
  return {
    async listPublicRecommendations(params, nowDate = new Date()) {
      const where: Prisma.RecommendationWhereInput = {
        ...liveRecommendations.where(),
        isCurrent: true,
      };
      if (params.categories.length > 0) {
        where.category = { in: params.categories };
      }
      if (params.q) {
        where.OR = [
          { title: { contains: params.q, mode: "insensitive" } },
          { location: { contains: params.q, mode: "insensitive" } },
          { province: { contains: params.q, mode: "insensitive" } },
          { recommendationText: { contains: params.q, mode: "insensitive" } },
        ];
      }

      const skip = (params.page - 1) * PUBLIC_RECOMMENDATIONS_PAGE_SIZE;

      const [total, rows, agencies, syncStates] = await Promise.all([
        db.recommendation.count({ where }),
        db.recommendation.findMany({
          where,
          orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
          skip,
          take: PUBLIC_RECOMMENDATIONS_PAGE_SIZE,
          include: { assignment: true },
        }),
        db.agency.findMany(),
        db.syncState.findMany({
          select: { job: true, lastSuccessAt: true, consecutiveFails: true },
        }),
      ]);

      const agencyMap = mapPrismaAgencyMap(agencies);

      const items = rows.map((r) =>
        toPublicRecommendationItem(
          mapPrismaRecommendation(r),
          r.assignment ? mapPrismaAssignment(r.assignment) : null,
          agencyMap,
        ),
      );

      const totalPages = Math.max(
        1,
        Math.ceil(total / PUBLIC_RECOMMENDATIONS_PAGE_SIZE),
      );

      return {
        items,
        page: params.page,
        page_size: PUBLIC_RECOMMENDATIONS_PAGE_SIZE,
        total,
        total_pages: totalPages,
        sources: computePicOpsSources(syncStates, nowDate),
      };
    },

    async getPublicRecommendationById(id, nowDate = new Date()) {
      const [r, agencies, syncStates] = await Promise.all([
        db.recommendation.findUnique({
          where: { ...liveRecommendations.where(), id },
          include: { assignment: true },
        }),
        db.agency.findMany(),
        db.syncState.findMany({
          select: { job: true, lastSuccessAt: true, consecutiveFails: true },
        }),
      ]);

      if (!r) return null;

      const agencyMap = mapPrismaAgencyMap(agencies);

      return {
        recommendation: toPublicRecommendationItem(
          mapPrismaRecommendation(r),
          r.assignment ? mapPrismaAssignment(r.assignment) : null,
          agencyMap,
        ),
        sources: computePicOpsSources(syncStates, nowDate),
      };
    },
  };
}

export interface MemoryPicOpsStore
  extends OperatorPicOpsStore,
    PublicRecommendationsStore {
  seedAgencies(list: readonly PicOpsAgencyRecord[]): void;
  seedRecommendation(
    rec: PicOpsRecommendationRecord,
    assignment?: PicOpsAssignmentRecord | null,
    inQueue?: boolean,
  ): void;
  seedSyncStates(list: readonly PicOpsSyncStateRecord[]): void;
  seedOperatorName(id: string, displayName: string): void;
  setLlmTodayRequests(day: string, provider: string, count: number): void;
  setEnv(env: Record<string, string | undefined>): void;
  getAuditLogs(): Array<{
    at: Date;
    operatorId: string | null;
    action: string;
    target: string | null;
    detail: Record<string, unknown>;
  }>;
}

export function createMemoryPicOpsStore(
  initialEnv: Record<string, string | undefined> = {},
): MemoryPicOpsStore {
  const agencies = new Map<string, PicOpsAgencyRecord>();
  const recommendations = new Map<string, PicOpsRecommendationRecord>();
  const assignments = new Map<string, PicOpsAssignmentRecord>();
  const proposalQueue = new Set<string>();
  const syncStates = new Map<string, PicOpsSyncStateRecord>();
  const operatorNames = new Map<string, string>();
  const llmUsage = new Map<string, number>();
  const auditLogs: Array<{
    at: Date;
    operatorId: string | null;
    action: string;
    target: string | null;
    detail: Record<string, unknown>;
  }> = [];
  let env: Record<string, string | undefined> = { ...initialEnv };

  function countActiveAssignmentsFor(agencyId: string): number {
    let total = 0;
    for (const a of assignments.values()) {
      const rec = recommendations.get(a.recommendationId);
      if (rec?.isCurrent && a.primaryAgencyId === agencyId) {
        total += 1;
      }
    }
    return total;
  }

  return {
    seedAgencies(list) {
      agencies.clear();
      for (const ag of list) {
        agencies.set(ag.id, { ...ag, keywords: [...ag.keywords] });
      }
    },

    seedRecommendation(rec, assignment = null, inQueue = false) {
      recommendations.set(rec.id, {
        ...rec,
        recommendationPts: [...rec.recommendationPts],
      });
      if (assignment) {
        assignments.set(rec.id, {
          ...assignment,
          supportAgencyIds: [...assignment.supportAgencyIds],
          pointOwners: [...assignment.pointOwners],
          extraActions: assignment.extraActions.map((ea) => ({ ...ea })),
          approvedSnapshot: assignment.approvedSnapshot
            ? { ...assignment.approvedSnapshot }
            : null,
        });
      } else {
        assignments.delete(rec.id);
      }
      if (inQueue) proposalQueue.add(rec.id);
      else proposalQueue.delete(rec.id);
    },

    seedSyncStates(list) {
      syncStates.clear();
      for (const s of list) {
        syncStates.set(s.job, { ...s });
      }
    },

    seedOperatorName(id, displayName) {
      operatorNames.set(id, displayName);
    },

    setLlmTodayRequests(day, provider, count) {
      llmUsage.set(`${day}::${provider}`, count);
    },

    setEnv(nextEnv) {
      env = { ...nextEnv };
    },

    getAuditLogs() {
      return [...auditLogs];
    },

    async getWorkload() {
      const activeAssigns: Array<{
        primaryAgencyId: string;
        priority: WorkPriority;
      }> = [];
      for (const a of assignments.values()) {
        const rec = recommendations.get(a.recommendationId);
        if (rec?.isCurrent) {
          activeAssigns.push({
            primaryAgencyId: a.primaryAgencyId,
            priority: a.priority,
          });
        }
      }
      return buildWorkloadList(Array.from(agencies.values()), activeAssigns);
    },

    async listAgencies() {
      return Array.from(agencies.values())
        .sort((a, b) => {
          if (a.active !== b.active) return a.active ? -1 : 1;
          return a.name.localeCompare(b.name, "id");
        })
        .map((ag) => toAgencyApiItem(ag, countActiveAssignmentsFor(ag.id)));
    },

    async createAgency(input, actorId, nowDate = new Date()) {
      const normTarget = input.name.trim().toLowerCase();
      for (const ag of agencies.values()) {
        if (ag.name.trim().toLowerCase() === normTarget) {
          return {
            ok: false,
            status: 409,
            error: "AGENCY_NAME_TAKEN",
            message: `Nama instansi '${input.name}' sudah ada.`,
          };
        }
      }

      let id = slugifyAgencyId(input.name);
      while (agencies.has(id)) {
        id = slugifyAgencyId(input.name);
      }

      const created: PicOpsAgencyRecord = {
        id,
        name: input.name,
        role: input.role,
        division: input.division ?? null,
        regionFocus: input.region_focus ?? null,
        keywords: [...input.keywords],
        maxCapacity: input.max_capacity,
        active: true,
        updatedAt: nowDate,
      };
      agencies.set(id, created);
      auditLogs.push({
        at: nowDate,
        operatorId: actorId,
        action: "agency_create",
        target: id,
        detail: { name: created.name, max_capacity: created.maxCapacity },
      });
      return { ok: true, agency: toAgencyApiItem(created, 0) };
    },

    async updateAgency(id, input, actorId, nowDate = new Date()) {
      const existing = agencies.get(id);
      if (!existing) {
        return {
          ok: false,
          status: 404,
          error: "NOT_FOUND",
          message: "Instansi tidak ditemukan.",
        };
      }

      if (input.name !== undefined) {
        const normTarget = input.name.trim().toLowerCase();
        for (const ag of agencies.values()) {
          if (ag.id !== id && ag.name.trim().toLowerCase() === normTarget) {
            return {
              ok: false,
              status: 409,
              error: "AGENCY_NAME_TAKEN",
              message: `Nama instansi '${input.name}' sudah ada.`,
            };
          }
        }
      }

      if (input.active === false && existing.active) {
        let activeCount = 0;
        for (const ag of agencies.values()) {
          if (ag.active) activeCount += 1;
        }
        if (activeCount <= 1) {
          return {
            ok: false,
            status: 409,
            error: "LAST_ACTIVE_AGENCY",
            message: "Minimal harus ada 1 instansi aktif.",
          };
        }
      }

      const updated: PicOpsAgencyRecord = {
        ...existing,
        name: input.name !== undefined ? input.name : existing.name,
        role: input.role !== undefined ? input.role : existing.role,
        division: input.division !== undefined ? input.division : existing.division,
        regionFocus:
          input.region_focus !== undefined
            ? input.region_focus
            : existing.regionFocus,
        keywords:
          input.keywords !== undefined ? [...input.keywords] : existing.keywords,
        maxCapacity:
          input.max_capacity !== undefined
            ? input.max_capacity
            : existing.maxCapacity,
        active: input.active !== undefined ? input.active : existing.active,
        updatedAt: nowDate,
      };
      agencies.set(id, updated);
      auditLogs.push({
        at: nowDate,
        operatorId: actorId,
        action: "agency_update",
        target: id,
        detail: {
          name: updated.name,
          active: updated.active,
          max_capacity: updated.maxCapacity,
        },
      });
      return {
        ok: true,
        agency: toAgencyApiItem(updated, countActiveAssignmentsFor(id)),
      };
    },

    async deleteAgency(id, actorId, nowDate = new Date()) {
      const existing = agencies.get(id);
      if (!existing) {
        return {
          ok: false,
          status: 404,
          error: "NOT_FOUND",
          message: "Instansi tidak ditemukan.",
        };
      }

      if (existing.active) {
        let activeCount = 0;
        for (const ag of agencies.values()) {
          if (ag.active) activeCount += 1;
        }
        if (activeCount <= 1) {
          return {
            ok: false,
            status: 409,
            error: "LAST_ACTIVE_AGENCY",
            message: "Minimal harus ada 1 instansi aktif.",
          };
        }
      }

      let refCount = 0;
      for (const a of assignments.values()) {
        if (a.primaryAgencyId === id || a.supportAgencyIds.includes(id)) {
          refCount += 1;
        }
      }

      if (refCount > 0) {
        const updated: PicOpsAgencyRecord = {
          ...existing,
          active: false,
          updatedAt: nowDate,
        };
        agencies.set(id, updated);
        auditLogs.push({
          at: nowDate,
          operatorId: actorId,
          action: "agency_deactivate",
          target: id,
          detail: { name: updated.name, reason: "referenced_by_assignments" },
        });
        return {
          ok: true,
          deleted: false,
          agency: toAgencyApiItem(updated, refCount),
        };
      }

      agencies.delete(id);
      auditLogs.push({
        at: nowDate,
        operatorId: actorId,
        action: "agency_delete",
        target: id,
        detail: { name: existing.name },
      });
      return {
        ok: true,
        deleted: true,
        agency: toAgencyApiItem(existing, 0),
      };
    },

    async getSystemStatus(nowDate = new Date()) {
      const provider =
        (env.LLM_PROVIDER ?? "none").trim().toLowerCase() || "none";
      const dayKey = wibDateKey(nowDate.getTime());
      const todayRequests = llmUsage.get(`${dayKey}::${provider}`) ?? 0;

      const syncStateList = ALL_SYNC_JOBS.map((job) => {
        const row = syncStates.get(job);
        if (!row) {
          return {
            job,
            last_success_at: null,
            last_attempt_at: null,
            consecutive_fails: 0,
            stale: false,
            last_error: null,
            not_before: null,
          };
        }
        return {
          job,
          last_success_at: row.lastSuccessAt
            ? row.lastSuccessAt.toISOString()
            : null,
          last_attempt_at: row.lastAttemptAt
            ? row.lastAttemptAt.toISOString()
            : null,
          consecutive_fails: row.consecutiveFails,
          stale: isSyncJobStale(row, nowDate),
          last_error: sanitizeSystemError(row.lastError),
          not_before: row.notBefore ? row.notBefore.toISOString() : null,
        };
      });

      return {
        mode: resolveMagmaDataMode(env),
        sync_state: syncStateList,
        llm: resolveLlmStatusInfo(todayRequests, env),
        queue_length: proposalQueue.size,
        sources: computePicOpsSources(Array.from(syncStates.values()), nowDate),
      };
    },

    async queryExportDataset(params, nowDate = new Date()) {
      const rows = Array.from(recommendations.values())
        .filter((rec) => rec.isCurrent === !params.archived)
        .map((rec) => ({
          rec,
          assignment: assignments.get(rec.id) ?? null,
          inQueue: proposalQueue.has(rec.id),
        }))
        .filter((row) => matchesExportFilters(row, params))
        .sort(sortExportRows);

      const items: ExportDatasetItem[] = rows.map(({ rec, assignment }) => {
        const primary = assignment
          ? agencies.get(assignment.primaryAgencyId)
          : undefined;
        return {
          id: rec.id,
          title: rec.title,
          category: rec.category,
          location: rec.location,
          province: rec.province,
          official_status: rec.officialStatus,
          official_status_since: rec.officialStatusSince,
          volcano_code: rec.volcanoCode,
          magnitude: rec.magnitude,
          tsunami_potential: rec.tsunamiPotential,
          published_at: rec.publishedAt.toISOString(),
          published_tz: rec.publishedTz,
          assignment_status: assignment?.status ?? null,
          priority: assignment?.priority ?? rec.priority,
          sla_target: assignment?.slaTarget ?? "",
          primary_agency_id: assignment?.primaryAgencyId ?? null,
          primary_agency_name: assignment
            ? (primary?.name ?? assignment.primaryAgencyId)
            : null,
          support_agency_ids: assignment ? [...assignment.supportAgencyIds] : [],
          support_agency_names: assignment
            ? assignment.supportAgencyIds.map(
                (id) => agencies.get(id)?.name ?? id,
              )
            : [],
          actions: buildOperatorActions(
            rec.recommendationPts,
            assignment,
            agencies,
          ),
          approved_by_name: assignment?.approvedBy
            ? (operatorNames.get(assignment.approvedBy) ?? null)
            : null,
          approved_at: assignment?.approvedAt
            ? assignment.approvedAt.toISOString()
            : null,
        };
      });

      return {
        items,
        sources: computePicOpsSources(Array.from(syncStates.values()), nowDate),
      };
    },

    async listPublicRecommendations(params, nowDate = new Date()) {
      const filtered = Array.from(recommendations.values())
        .filter((rec) => {
          if (!rec.isCurrent) return false;
          if (
            params.categories.length > 0 &&
            !params.categories.includes(rec.category)
          ) {
            return false;
          }
          if (params.q) {
            const needle = params.q.toLowerCase();
            const haystack = [
              rec.title,
              rec.location,
              rec.province ?? "",
              rec.recommendationText,
            ]
              .join(" ")
              .toLowerCase();
            if (!haystack.includes(needle)) return false;
          }
          return true;
        })
        .sort((a, b) => {
          const diff = b.publishedAt.getTime() - a.publishedAt.getTime();
          return diff !== 0 ? diff : a.id.localeCompare(b.id);
        });

      const total = filtered.length;
      const start = (params.page - 1) * PUBLIC_RECOMMENDATIONS_PAGE_SIZE;
      const slice = filtered.slice(
        start,
        start + PUBLIC_RECOMMENDATIONS_PAGE_SIZE,
      );

      return {
        items: slice.map((rec) =>
          toPublicRecommendationItem(
            rec,
            assignments.get(rec.id) ?? null,
            agencies,
          ),
        ),
        page: params.page,
        page_size: PUBLIC_RECOMMENDATIONS_PAGE_SIZE,
        total,
        total_pages: Math.max(
          1,
          Math.ceil(total / PUBLIC_RECOMMENDATIONS_PAGE_SIZE),
        ),
        sources: computePicOpsSources(Array.from(syncStates.values()), nowDate),
      };
    },

    async getPublicRecommendationById(id, nowDate = new Date()) {
      const rec = recommendations.get(id);
      if (!rec) return null;
      return {
        recommendation: toPublicRecommendationItem(
          rec,
          assignments.get(rec.id) ?? null,
          agencies,
        ),
        sources: computePicOpsSources(Array.from(syncStates.values()), nowDate),
      };
    },
  };
}
