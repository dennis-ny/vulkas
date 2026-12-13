import type { SourcesMetadata } from "@vulkas/shared";

export type RecommendationCategory =
  | "VAR"
  | "VEN"
  | "GERAKAN_TANAH"
  | "GEMPA_BUMI";

export type WorkPriority = "Kritis" | "Tinggi" | "Sedang" | "Rendah";

export type AssignmentStatus = "proposed" | "approved" | "needs_review";

export type AssignmentOrigin = "llm" | "rules" | "operator";

export type RecommendationQueueFilter =
  | "proposed"
  | "needs_review"
  | "approved"
  | "pending_proposal"
  | "all";

export interface PicRecommendationAssignmentSummary {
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
}

export interface PicRecommendationListItem {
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
  assignment: PicRecommendationAssignmentSummary | null;
}

export interface PicRecommendationCounts {
  by_queue: Record<RecommendationQueueFilter, number>;
  by_category: Record<RecommendationCategory, number>;
  proposed_critical_high: number;
}

export interface PicRecommendationListResponse {
  items: PicRecommendationListItem[];
  counts: PicRecommendationCounts;
  page: number;
  page_size: number;
  total: number;
  sources: SourcesMetadata & { pic_disclaimer: string };
}

export interface PicAgencyItem {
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

export interface PicWorkloadItem {
  agency_id: string;
  name: string;
  role: string;
  active: boolean;
  max_capacity: number;
  active_count: number;
  critical_or_high_count: number;
  over_capacity: boolean;
}

export interface PicSystemStatusResponse {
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

export interface PicQueueFilters {
  queue: RecommendationQueueFilter;
  category: "all" | RecommendationCategory;
  priority: "all" | "Kritis,Tinggi" | WorkPriority;
  agency: "all" | string;
  q: string;
  archived: boolean;
}

export const DEFAULT_PIC_FILTERS: PicQueueFilters = {
  queue: "all",
  category: "all",
  priority: "all",
  agency: "all",
  q: "",
  archived: false,
};

export function hasActivePicFilters(filters: PicQueueFilters): boolean {
  return (
    filters.queue !== DEFAULT_PIC_FILTERS.queue ||
    filters.category !== DEFAULT_PIC_FILTERS.category ||
    filters.priority !== DEFAULT_PIC_FILTERS.priority ||
    filters.agency !== DEFAULT_PIC_FILTERS.agency ||
    filters.q.trim().length > 0 ||
    filters.archived !== DEFAULT_PIC_FILTERS.archived
  );
}

export function buildRecommendationsQueryString(
  filters: PicQueueFilters,
  page = 1,
): string {
  const params = new URLSearchParams();
  params.set("queue", filters.queue);
  if (filters.category !== "all") {
    params.set("category", filters.category);
  }
  if (filters.priority !== "all") {
    params.set("priority", filters.priority);
  }
  if (filters.agency !== "all") {
    params.set("agency", filters.agency);
  }
  if (filters.q.trim().length > 0) {
    params.set("q", filters.q.trim());
  }
  params.set("archived", filters.archived ? "1" : "0");
  params.set("page", String(Math.max(1, page)));
  return params.toString();
}

// ---------- Banner Prioritas (Bagian 6 pic-dispatch-alur-aplikasi.md) ----------

export type PicBannerSeverity = "danger" | "warning" | "primary" | "alert" | "info";

export type PicBannerActionType =
  | "open_system_status"
  | "filter_needs_review"
  | "filter_critical_proposed"
  | "open_workload"
  | "none";

export interface PicDashboardBanner {
  id: string;
  priority: 1 | 2 | 3 | 4 | 5;
  severity: PicBannerSeverity;
  text: string;
  actionLabel: string | null;
  actionType: PicBannerActionType;
}

const SYNC_JOB_LABELS: Readonly<Record<string, string>> = {
  var: "Laporan aktivitas (VAR)",
  ven: "Informasi letusan (VEN)",
  ground_movement: "Gerakan tanah",
  earthquake: "Gempa bumi",
  volcano_list: "Status gunung api",
};

const RELEVANT_PIC_SYNC_JOBS = new Set([
  "var",
  "ven",
  "ground_movement",
  "earthquake",
]);

/**
 * Menyusun daftar banner prioritas 1..5 sesuai Bagian 6 `pic-dispatch-alur-aplikasi.md`.
 */
export function buildPicDashboardBanners(input: {
  counts: PicRecommendationCounts | null;
  sources: (SourcesMetadata & { pic_disclaimer?: string }) | null;
  workload: readonly PicWorkloadItem[];
  systemStatus: PicSystemStatusResponse | null;
}): PicDashboardBanner[] {
  const banners: PicDashboardBanner[] = [];

  // Prioritas 1: Sinkronisasi sumber data gagal >= 2 siklus berturut-turut / stale
  const staleEntries = (input.systemStatus?.sync_state ?? []).filter(
    (s) =>
      RELEVANT_PIC_SYNC_JOBS.has(s.job) &&
      (s.stale || s.consecutive_fails >= 2),
  );
  if (staleEntries.length > 0) {
    const first = staleEntries[0]!;
    const sourceLabel =
      staleEntries.length === 1
        ? (SYNC_JOB_LABELS[first.job] ?? first.job)
        : staleEntries.map((s) => SYNC_JOB_LABELS[s.job] ?? s.job).join(", ");
    const timeLabel = first.last_success_at
      ? formatDateTimeWibId(first.last_success_at, "WIB")
      : "sinkronisasi awal";
    banners.push({
      id: "stale-data",
      priority: 1,
      severity: "danger",
      text: `Data ${sourceLabel} belum diperbarui sejak ${timeLabel}. Informasi bisa sudah tidak terkini.`,
      actionLabel: "Status Sistem",
      actionType: "open_system_status",
    });
  } else if (input.sources && input.sources.stale_sources.length > 0) {
    const labels = input.sources.stale_sources
      .map((job) => SYNC_JOB_LABELS[job] ?? job)
      .join(", ");
    const timeLabel = formatDateTimeWibId(input.sources.updated_at, "WIB");
    banners.push({
      id: "stale-data",
      priority: 1,
      severity: "danger",
      text: `Data ${labels} belum diperbarui sejak ${timeLabel}. Informasi bisa sudah tidak terkini.`,
      actionLabel: "Status Sistem",
      actionType: "open_system_status",
    });
  }

  // Prioritas 2: Ada penugasan Perlu ditinjau ulang
  const needsReviewCount = input.counts?.by_queue.needs_review ?? 0;
  if (needsReviewCount > 0) {
    banners.push({
      id: "needs-review",
      priority: 2,
      severity: "warning",
      text: `${needsReviewCount} penugasan perlu ditinjau ulang karena rekomendasi resmi berubah.`,
      actionLabel: "Saring antrean",
      actionType: "filter_needs_review",
    });
  }

  // Prioritas 3: Ada usulan Kritis/Tinggi yang belum disetujui
  const criticalProposed = input.counts?.proposed_critical_high ?? 0;
  if (criticalProposed > 0) {
    banners.push({
      id: "critical-proposed",
      priority: 3,
      severity: "primary",
      text: `${criticalProposed} usulan prioritas Kritis/Tinggi menunggu persetujuan.`,
      actionLabel: "Saring antrean",
      actionType: "filter_critical_proposed",
    });
  }

  // Prioritas 4: Instansi melebihi kapasitas
  const overloaded = input.workload
    .filter((w) => w.active && w.over_capacity)
    .sort((a, b) => b.active_count - b.max_capacity - (a.active_count - a.max_capacity));
  if (overloaded.length > 0) {
    const top = overloaded[0]!;
    const extraSuffix =
      overloaded.length > 1
        ? ` (+${overloaded.length - 1} instansi lainnya)`
        : "";
    banners.push({
      id: "over-capacity",
      priority: 4,
      severity: "alert",
      text: `${top.name} menangani ${top.active_count} dari ${top.max_capacity} tugas aktif.${extraSuffix}`,
      actionLabel: "Beban Kerja",
      actionType: "open_workload",
    });
  }

  // Prioritas 5: AI tidak aktif atau kuota habis
  const llm = input.systemStatus?.llm;
  if (llm && !llm.available) {
    const reason =
      llm.today_requests >= llm.daily_limit
        ? "kuota harian habis"
        : llm.provider === "none"
          ? "AI belum diaktifkan"
          : "layanan AI tidak aktif";
    banners.push({
      id: "llm-unavailable",
      priority: 5,
      severity: "info",
      text: `Usulan AI tidak tersedia (${reason}). Usulan dibuat dengan aturan lokal.`,
      actionLabel: null,
      actionType: "none",
    });
  }

  return banners;
}

// ---------- Rekonsiliasi Polling 60 Detik ----------

/**
 * Menggabungkan hasil pembaruan daftar dari server tanpa menggeser posisi
 * ataupun menghilangkan kartu yang sedang dicentang oleh operator.
 */
export function reconcileRecommendationsWithPinnedSelection(
  currentItems: readonly PicRecommendationListItem[],
  incomingItems: readonly PicRecommendationListItem[],
  selectedIds: ReadonlySet<string>,
): PicRecommendationListItem[] {
  if (selectedIds.size === 0 || currentItems.length === 0) {
    return [...incomingItems];
  }

  const incomingById = new Map(incomingItems.map((item) => [item.id, item]));
  const pinnedEntries: Array<{ index: number; item: PicRecommendationListItem }> = [];
  const pinnedIdSet = new Set<string>();

  currentItems.forEach((item, index) => {
    if (selectedIds.has(item.id)) {
      pinnedIdSet.add(item.id);
      pinnedEntries.push({
        index,
        item: incomingById.get(item.id) ?? item,
      });
    }
  });

  if (pinnedEntries.length === 0) {
    return [...incomingItems];
  }

  const unpinnedIncoming = incomingItems.filter(
    (item) => !pinnedIdSet.has(item.id),
  );
  const total = pinnedEntries.length + unpinnedIncoming.length;
  const slots: Array<PicRecommendationListItem | undefined> = new Array(total);

  for (const entry of pinnedEntries) {
    let targetIdx = Math.min(entry.index, total - 1);
    while (targetIdx < total && slots[targetIdx] !== undefined) {
      targetIdx += 1;
    }
    if (targetIdx >= total) {
      targetIdx = total - 1;
      while (targetIdx >= 0 && slots[targetIdx] !== undefined) {
        targetIdx -= 1;
      }
    }
    if (targetIdx >= 0) {
      slots[targetIdx] = entry.item;
    }
  }

  let unpinnedCursor = 0;
  for (let i = 0; i < total; i += 1) {
    if (slots[i] === undefined) {
      slots[i] = unpinnedIncoming[unpinnedCursor++];
    }
  }

  return slots.filter((item): item is PicRecommendationListItem =>
    Boolean(item),
  );
}

// ---------- Pemformat Teks & Label Baku Indonesia ----------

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

export function formatDateTimeWibId(
  iso: string | null | undefined,
  tzLabel?: string | null,
): string {
  if (!iso) return "waktu tidak tersedia";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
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

export function formatTimeOnlyId(
  iso: string | null | undefined,
  tzLabel?: string | null,
): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const tzKey = (tzLabel ?? "WIB").toUpperCase();
  const offsetHours = TZ_OFFSET_HOURS[tzKey] ?? 7;
  const shifted = new Date(date.getTime() + offsetHours * 60 * 60 * 1000);
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${hh}.${mm}`;
}

export function formatCategoryLabel(category: RecommendationCategory): string {
  switch (category) {
    case "VAR":
      return "Gunung Api (VAR)";
    case "VEN":
      return "Letusan (VEN)";
    case "GERAKAN_TANAH":
      return "Gerakan Tanah";
    case "GEMPA_BUMI":
      return "Gempa Bumi";
  }
}

export function extractVolcanoLevelFromStatus(
  officialStatus: string,
): 1 | 2 | 3 | 4 | null {
  const upper = officialStatus.toUpperCase();
  if (upper.includes("LEVEL IV") || upper.includes("AWAS")) return 4;
  if (upper.includes("LEVEL III") || upper.includes("SIAGA")) return 3;
  if (upper.includes("LEVEL II") || upper.includes("WASPADA")) return 2;
  if (upper.includes("LEVEL I") || upper.includes("NORMAL")) return 1;
  return null;
}

export function formatEarthquakeStatusText(
  item: Pick<
    PicRecommendationListItem,
    "magnitude" | "depth_km" | "tsunami_potential" | "official_status"
  >,
): string {
  if (typeof item.magnitude === "number" && Number.isFinite(item.magnitude)) {
    const magId = item.magnitude.toFixed(1).replace(".", ",");
    const depthPart =
      typeof item.depth_km === "number" && Number.isFinite(item.depth_km)
        ? ` · kedalaman ${Math.round(item.depth_km)} km`
        : "";
    const tsunamiPart =
      item.tsunami_potential === true
        ? " · Berpotensi tsunami"
        : item.tsunami_potential === false
          ? " · Tidak berpotensi tsunami"
          : "";
    return `M ${magId}${depthPart}${tsunamiPart}`;
  }
  return item.official_status;
}

export function formatAssignmentStatusText(item: {
  pending_in_queue: boolean;
  assignment: Pick<
    PicRecommendationAssignmentSummary,
    "status" | "origin" | "model" | "approved_by_name" | "approved_at" | "updated_at"
  > | null;
}): string {
  if (item.pending_in_queue || !item.assignment) {
    return "Usulan sedang disiapkan…";
  }
  const { assignment } = item;
  if (assignment.status === "needs_review") {
    return "Perlu ditinjau ulang";
  }
  if (assignment.status === "approved") {
    const jam = formatTimeOnlyId(assignment.approved_at ?? assignment.updated_at, "WIB");
    const who = assignment.approved_by_name;
    if (who && jam) return `Disetujui — ${who}, ${jam}`;
    if (who) return `Disetujui — ${who}`;
    if (jam) return `Disetujui — ${jam}`;
    return "Disetujui";
  }
  return "Menunggu persetujuan";
}

export const PRIORITY_TAG_META: Readonly<
  Record<WorkPriority, { dotClass: string; label: string }>
> = {
  Kritis: { dotClass: "bg-destructive", label: "Prioritas Kritis" },
  Tinggi: { dotClass: "bg-alert", label: "Prioritas Tinggi" },
  Sedang: { dotClass: "bg-warning", label: "Prioritas Sedang" },
  Rendah: { dotClass: "bg-safe", label: "Prioritas Rendah" },
};

// ---------- API Client Helpers (100% same-origin /api/operator/*) ----------

export type PicApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error?: string; message: string };

async function requestPicJson<T>(
  url: string,
  init?: RequestInit,
  fallbackError = "Gagal berkomunikasi dengan server Pusdalops.",
): Promise<PicApiResult<T>> {
  try {
    const res = await fetch(url, {
      credentials: "include",
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.headers ?? {}),
      },
    });
    const body = (await res.json().catch(() => null)) as
      | (T & { error?: string; message?: string })
      | null;
    if (!res.ok || !body) {
      return {
        ok: false,
        status: res.status,
        error: body?.error,
        message: body?.message ?? fallbackError,
      };
    }
    return { ok: true, data: body };
  } catch {
    return {
      ok: false,
      status: 0,
      message: "Koneksi ke server Pusdalops terganggu. Periksa jaringan lalu coba lagi.",
    };
  }
}

export function fetchOperatorRecommendations(
  filters: PicQueueFilters,
  page = 1,
): Promise<PicApiResult<PicRecommendationListResponse>> {
  const qs = buildRecommendationsQueryString(filters, page);
  return requestPicJson<PicRecommendationListResponse>(
    `/api/operator/recommendations?${qs}`,
    undefined,
    "Gagal memuat daftar rekomendasi.",
  );
}

export function fetchOperatorAgencies(): Promise<
  PicApiResult<{ agencies: PicAgencyItem[] }>
> {
  return requestPicJson<{ agencies: PicAgencyItem[] }>(
    "/api/operator/agencies",
    undefined,
    "Gagal memuat daftar instansi PIC.",
  );
}

export function fetchOperatorWorkload(): Promise<
  PicApiResult<{ items: PicWorkloadItem[]; uses_agency_tasks?: boolean }>
> {
  return requestPicJson<{ items: PicWorkloadItem[]; uses_agency_tasks?: boolean }>(
    "/api/operator/workload",
    undefined,
    "Gagal memuat data beban kerja instansi.",
  );
}

export function fetchOperatorSystemStatus(): Promise<
  PicApiResult<PicSystemStatusResponse>
> {
  return requestPicJson<PicSystemStatusResponse>(
    "/api/operator/system-status",
    undefined,
    "Gagal memuat status sistem.",
  );
}

export interface ApproveBulkResponse {
  approved: string[];
  skipped: Array<{ id: string; error: string; message: string }>;
}

export function approveOperatorAssignmentsBulk(
  items: ReadonlyArray<{ id: string; version: number }>,
): Promise<PicApiResult<ApproveBulkResponse>> {
  return requestPicJson<ApproveBulkResponse>(
    "/api/operator/assignments/approve-bulk",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    },
    "Gagal menyetujui usulan secara massal.",
  );
}

export interface RequestProposalsResponse {
  queued: number;
  skipped: number;
}

export function requestOperatorProposals(
  recommendationIds: readonly string[],
  includeApproved = false,
): Promise<PicApiResult<RequestProposalsResponse>> {
  return requestPicJson<RequestProposalsResponse>(
    "/api/operator/proposals",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recommendation_ids: recommendationIds,
        include_approved: includeApproved,
      }),
    },
    "Gagal meminta usulan ulang.",
  );
}

// ---------------------------------------------------------------------------
// S-03: Detail Rekomendasi & Penugasan (PIC-05)
// ---------------------------------------------------------------------------

export interface PicRecommendationDetailItem {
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
}

export interface PicPointOwnerResolved {
  index: number;
  text: string;
  agency_id: string | null;
  agency_name: string | null;
}

export interface PicExtraAction {
  agency_id: string;
  agency_name: string | null;
  text: string;
  added_by: string | null;
}

export interface PicAssignmentDetail {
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
  point_owners_resolved: PicPointOwnerResolved[];
  extra_actions: PicExtraAction[];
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
}

export interface PicPrimaryWorkload {
  agency_id: string;
  name: string;
  max_capacity: number;
  active_count: number;
  over_capacity: boolean;
}

export interface PicAuditHistoryItem {
  id: string;
  at: string;
  operator_id: string | null;
  operator_name: string;
  action: string;
  target: string | null;
  detail: Record<string, unknown> | null;
}

export const taskLabels = {
  pending: "Menunggu konfirmasi",
  accepted: "Diterima",
  returned: "Dikembalikan",
  in_progress: "Sedang diproses",
  completed: "Selesai",
};
export type TaskState = keyof typeof taskLabels;

export interface PicRecommendationDetailResponse {
  agency_progress?: Array<{
    id: string; name: string; active: boolean; status: TaskState; note: string; updated_at: string | null;
  }>;
  recommendation: PicRecommendationDetailItem;
  assignment: PicAssignmentDetail | null;
  primary_workload: PicPrimaryWorkload | null;
  history: PicAuditHistoryItem[];
  sources: SourcesMetadata & { pic_disclaimer: string };
}

export function fetchOperatorRecommendationDetail(
  recommendationId: string,
): Promise<PicApiResult<PicRecommendationDetailResponse>> {
  return requestPicJson<PicRecommendationDetailResponse>(
    `/api/operator/recommendations/${encodeURIComponent(recommendationId)}`,
    undefined,
    "Gagal memuat detail rekomendasi.",
  );
}

export function approveOperatorAssignment(
  recommendationId: string,
  version: number,
): Promise<
  PicApiResult<{
    assignment: PicAssignmentDetail;
    sources: SourcesMetadata & { pic_disclaimer?: string };
  }>
> {
  return requestPicJson(
    `/api/operator/assignments/${encodeURIComponent(recommendationId)}/approve`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version }),
    },
    "Gagal menyetujui penugasan.",
  );
}

export function sanitizeExternalHttpUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatAssignmentOriginText(
  origin: AssignmentOrigin,
  model: string | null,
  updatedAt: string | null,
): string {
  const jam = updatedAt ? formatTimeOnlyId(updatedAt, "WIB") : null;
  let base: string;
  if (origin === "llm") {
    base = "Usulan AI";
  } else if (origin === "rules") {
    base = "Usulan otomatis (aturan lokal)";
  } else {
    base = "Diubah operator";
  }
  return jam ? `${base} · ${jam}` : base;
}

export function formatAuditActionLabel(item: PicAuditHistoryItem): string {
  const jam = formatTimeOnlyId(item.at, "WIB");
  const actor = item.operator_name || "Sistem";
  switch (item.action) {
    case "agency_task": {
      const state = item.detail?.status as TaskState;
      const agency = String(item.detail?.agency_name ?? "Instansi");
      return `${agency} · ${taskLabels[state] ?? "Diperbarui"} oleh ${actor} · ${jam}`;
    }
    case "propose":
      if (item.detail?.origin === "llm") return `Diusulkan AI ${jam}`;
      if (item.detail?.origin === "rules") return `Diusulkan aturan lokal ${jam}`;
      return `Usulan dibuat ${jam}`;
    case "auto_restored_approved":
      return `Persetujuan dipulihkan otomatis ${jam}`;
    case "propose_ai":
      return `Diusulkan AI ${jam}`;
    case "propose_local":
      return `Diusulkan aturan lokal ${jam}`;
    case "approve":
      return item.detail?.bulk === true
        ? `Disetujui massal ${actor} ${jam}`
        : `Disetujui ${actor} ${jam}`;
    case "approve_bulk":
      return `Disetujui massal ${actor} ${jam}`;
    case "edit":
      return `Diubah ${actor} ${jam}`;
    case "request_proposal":
      return `Usulan ulang diminta ${actor} ${jam}`;
    case "needs_review":
      return `Perlu ditinjau ulang ${jam}`;
    default:
      return `${item.action} · ${actor} ${jam}`;
  }
}

export interface SnapshotComparisonData {
  approvedAtText: string | null;
  oldStatus: string | null;
  oldPoints: string[];
  oldText: string | null;
}

export function extractSnapshotComparison(
  assignment: PicAssignmentDetail | null,
): SnapshotComparisonData | null {
  if (!assignment || !assignment.approved_snapshot) return null;
  const snap = assignment.approved_snapshot;
  const rawPoints = Array.isArray(snap.recommendation_points)
    ? snap.recommendation_points.filter(
        (p): p is string => typeof p === "string" && p.trim().length > 0,
      )
    : [];
  const oldText =
    typeof snap.recommendation_text === "string" &&
    snap.recommendation_text.trim().length > 0
      ? snap.recommendation_text.trim()
      : null;
  const oldStatus =
    typeof snap.official_status === "string" &&
    snap.official_status.trim().length > 0
      ? snap.official_status.trim()
      : null;

  if (rawPoints.length === 0 && !oldText && !oldStatus) {
    return null;
  }

  return {
    approvedAtText: assignment.approved_at
      ? formatDateTimeWibId(assignment.approved_at)
      : null,
    oldStatus,
    oldPoints: rawPoints,
    oldText,
  };
}

export function buildSingleItemShareText(
  detail: PicRecommendationDetailResponse,
): string {
  const { recommendation: rec, assignment, sources } = detail;
  const lines: string[] = [];
  lines.push(`*${rec.title}* (${formatCategoryLabel(rec.category)})`);
  const loc = rec.province ? `${rec.location}, ${rec.province}` : rec.location;
  lines.push(`Wilayah: ${loc}`);
  lines.push(`Status Resmi: ${rec.official_status}`);
  lines.push(`Terbit: ${formatDateTimeWibId(rec.published_at)}`);
  lines.push("");

  if (!assignment) {
    lines.push("Penugasan PIC: Belum ada usulan penugasan.");
  } else {
    const statusSuffix =
      assignment.status === "approved"
        ? `Disetujui${assignment.approved_by_name ? ` — ${assignment.approved_by_name}` : ""}`
        : `${assignment.status === "needs_review" ? "Perlu ditinjau ulang" : "Perlu disetujui"} (usulan, belum disetujui)`;
    lines.push(`Status Penugasan: ${statusSuffix}`);
    lines.push(
      `PIC Utama: ${assignment.primary_agency?.name ?? "Belum ditetapkan"}`,
    );
    if (assignment.support_agencies.length > 0) {
      lines.push(
        `Pendukung: ${assignment.support_agencies.map((a) => a.name).join(", ")}`,
      );
    }
    lines.push(`SLA: ${assignment.sla_target}`);

    if (assignment.point_owners_resolved.length > 0) {
      lines.push("");
      lines.push("Tindak Lanjut per Poin:");
      for (const pt of assignment.point_owners_resolved) {
        const owner = pt.agency_name ?? "Belum ada instansi";
        lines.push(`${pt.index}. [${owner}] ${pt.text}`);
      }
    }

    if (assignment.extra_actions.length > 0) {
      lines.push("");
      lines.push("Tindak Lanjut Tambahan:");
      for (const ex of assignment.extra_actions) {
        lines.push(`- [${ex.agency_name ?? "Instansi"}] ${ex.text}`);
      }
    }
  }

  lines.push("");
  lines.push(
    `Sumber: ${sources.provider} · diperbarui ${formatDateTimeWibId(sources.updated_at)}`,
  );
  lines.push(
    "Catatan: Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut.",
  );
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// S-05 Ubah Penugasan & S-09 Ekspor/Bagikan (PIC-06)
// ---------------------------------------------------------------------------

export const SLA_PRESET_OPTIONS = [
  "Segera (< 1 jam)",
  "Cepat (< 4 jam)",
  "Terjadwal (< 24 jam)",
  "Pemantauan rutin",
] as const;

export interface UpdateAssignmentExtraActionInput {
  agency_id: string;
  text: string;
}

export interface UpdateAssignmentPayload {
  version: number;
  primary_agency_id: string;
  support_agency_ids: string[];
  priority: WorkPriority;
  sla_target: string;
  point_owners: (string | null)[];
  extra_actions: UpdateAssignmentExtraActionInput[];
  note: string | null;
}

export function validateEditAssignmentDraft(
  draft: Omit<UpdateAssignmentPayload, "version">,
): string | null {
  if (!draft.primary_agency_id.trim()) {
    return "PIC utama wajib dipilih.";
  }
  if (draft.support_agency_ids.length > 3) {
    return "Instansi pendukung maksimal 3.";
  }
  if (draft.support_agency_ids.includes(draft.primary_agency_id)) {
    return "Instansi pendukung tidak boleh sama dengan PIC utama.";
  }
  const sla = draft.sla_target.trim();
  if (!sla) {
    return "Target SLA wajib diisi.";
  }
  if (sla.length > 40) {
    return "Target SLA maksimal 40 karakter.";
  }
  if (draft.extra_actions.length > 5) {
    return "Tindak lanjut tambahan maksimal 5.";
  }
  for (let i = 0; i < draft.extra_actions.length; i++) {
    const ex = draft.extra_actions[i]!;
    if (!ex.agency_id.trim()) {
      return `Instansi pada tindak lanjut tambahan #${i + 1} wajib dipilih.`;
    }
    const text = ex.text.trim();
    if (!text) {
      return `Teks tindak lanjut tambahan #${i + 1} wajib diisi.`;
    }
    if (text.length > 200) {
      return `Teks tindak lanjut tambahan #${i + 1} maksimal 200 karakter.`;
    }
    if (/<[^>]*>/.test(text)) {
      return "Teks tindak lanjut tidak boleh mengandung tag HTML.";
    }
  }
  if (draft.note && draft.note.trim().length > 500) {
    return "Catatan maksimal 500 karakter.";
  }
  return null;
}

export function updateOperatorAssignment(
  recommendationId: string,
  payload: UpdateAssignmentPayload,
): Promise<PicApiResult<{ assignment: PicAssignmentDetail }>> {
  return requestPicJson<{ assignment: PicAssignmentDetail }>(
    `/api/operator/assignments/${encodeURIComponent(recommendationId)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    "Gagal menyimpan perubahan penugasan.",
  );
}

export type ExportScope = "filtered" | "selected";

export interface OperatorExportOptions {
  scope: ExportScope;
  selectedIds: readonly string[];
  filters: PicQueueFilters;
  includeProposed: boolean;
}

export function buildExportQueryString(options: OperatorExportOptions): string {
  const params = new URLSearchParams();
  if (options.scope === "selected" && options.selectedIds.length > 0) {
    params.set("ids", options.selectedIds.slice(0, 50).join(","));
  } else {
    params.set("queue", options.filters.queue);
    if (options.filters.category && options.filters.category !== "all") {
      params.set("category", options.filters.category);
    }
    if (options.filters.priority && options.filters.priority !== "all") {
      params.set("priority", options.filters.priority);
    }
    if (options.filters.agency && options.filters.agency !== "all") {
      params.set("agency", options.filters.agency);
    }
    if (options.filters.q.trim()) params.set("q", options.filters.q.trim());
    params.set("archived", options.filters.archived ? "1" : "0");
  }
  params.set("include_proposed", options.includeProposed ? "1" : "0");
  return params.toString();
}

export interface OperatorShareTextResponse {
  text: string;
  count: number;
  truncated: boolean;
  sources: SourcesMetadata & { pic_disclaimer?: string };
}

export function fetchOperatorShareText(
  options: OperatorExportOptions,
): Promise<PicApiResult<OperatorShareTextResponse>> {
  const qs = buildExportQueryString(options);
  return requestPicJson<OperatorShareTextResponse>(
    `/api/operator/share-text?${qs}`,
    undefined,
    "Gagal memuat pratinjau ringkasan WhatsApp.",
  );
}

export function buildOperatorExportDownloadUrl(
  format: "csv" | "json",
  options: OperatorExportOptions,
): string {
  const qs = buildExportQueryString(options);
  return `/api/operator/export.${format}?${qs}`;
}

// ---------------------------------------------------------------------------
// S-06, S-07, S-08, S-10, S-11: Beban Kerja, Instansi, Status Sistem, Operator (PIC-07)
// ---------------------------------------------------------------------------

export type OperatorAccountRole = "admin" | "operator" | "instansi";

export interface OperatorAccountItem {
  id: string;
  username: string;
  display_name: string;
  role: OperatorAccountRole;
  agency_id?: string;
  disabled_at: string | null;
  last_seen_at: string | null;
  created_at: string;
}

export interface CreateAgencyPayload {
  name: string;
  role: string;
  division?: string | null;
  region_focus?: string | null;
  keywords: string[];
  max_capacity: number;
}

export interface UpdateAgencyPayload {
  name?: string;
  role?: string;
  division?: string | null;
  region_focus?: string | null;
  keywords?: string[];
  max_capacity?: number;
  active?: boolean;
}

export interface CreateOperatorUserPayload {
  username: string;
  display_name: string;
  role: OperatorAccountRole;
  agency_id?: string;
  password: string;
}

export interface UpdateOperatorUserPayload {
  display_name?: string;
  role?: OperatorAccountRole;
  disabled?: boolean;
  password?: string;
}

export const SYNC_JOB_DISPLAY_LABELS: Readonly<Record<string, string>> = {
  volcano_list: "Daftar & Status Gunung Api",
  volcanoes: "Daftar & Status Gunung Api",
  var: "Laporan Aktivitas Gunung Api (VAR)",
  ven: "Informasi Letusan (VEN)",
  vona: "Peringatan Penerbangan (VONA)",
  ground_movement: "Gerakan Tanah",
  earthquake: "Gempa Bumi & Tsunami",
};

export function formatSyncJobLabel(job: string): string {
  return SYNC_JOB_DISPLAY_LABELS[job] ?? job.replace(/_/g, " ");
}

export function getWorkloadRatioPercent(
  activeCount: number,
  maxCapacity: number,
): number {
  if (!Number.isFinite(maxCapacity) || maxCapacity <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((activeCount / maxCapacity) * 100)));
}

export function addKeywordChip(
  existing: readonly string[],
  rawInput: string,
): { ok: true; keywords: string[] } | { ok: false; message: string } {
  const cleaned = rawInput.trim().replace(/\s+/g, " ");
  if (!cleaned) {
    return { ok: false, message: "Kata kunci tidak boleh kosong." };
  }
  if (cleaned.length > 40) {
    return { ok: false, message: "Setiap kata kunci maksimal 40 karakter." };
  }
  if (existing.length >= 20) {
    return { ok: false, message: "Kata kunci maksimal 20 item." };
  }
  const normalized = cleaned.toLowerCase();
  if (existing.some((k) => k.trim().toLowerCase() === normalized)) {
    return { ok: false, message: `Kata kunci "${cleaned}" sudah ada.` };
  }
  return { ok: true, keywords: [...existing, cleaned] };
}

export function validateAgencyFormInput(input: {
  name: string;
  role: string;
  division: string;
  region_focus: string;
  keywords: readonly string[];
  max_capacity: number;
}): { ok: true; payload: CreateAgencyPayload } | { ok: false; message: string } {
  const name = input.name.trim();
  const role = input.role.trim();
  const division = input.division.trim();
  const region_focus = input.region_focus.trim();

  if (!name) return { ok: false, message: "Nama instansi wajib diisi." };
  if (name.length > 60) {
    return { ok: false, message: "Nama instansi maksimal 60 karakter." };
  }
  if (!role) {
    return { ok: false, message: "Mandat atau peran utama wajib diisi." };
  }
  if (role.length > 120) {
    return {
      ok: false,
      message: "Mandat atau peran utama maksimal 120 karakter.",
    };
  }
  if (division.length > 80) {
    return { ok: false, message: "Bidang maksimal 80 karakter." };
  }
  if (region_focus.length > 80) {
    return { ok: false, message: "Wilayah kerja maksimal 80 karakter." };
  }
  if (input.keywords.length < 1 || input.keywords.length > 20) {
    return {
      ok: false,
      message: "Kata kunci mandat wajib berisi 1–20 item.",
    };
  }
  if (
    !Number.isInteger(input.max_capacity) ||
    input.max_capacity < 1 ||
    input.max_capacity > 100
  ) {
    return {
      ok: false,
      message: "Kapasitas maksimal harus bilangan bulat antara 1 dan 100.",
    };
  }

  return {
    ok: true,
    payload: {
      name,
      role,
      division: division.length > 0 ? division : null,
      region_focus: region_focus.length > 0 ? region_focus : null,
      keywords: [...input.keywords],
      max_capacity: input.max_capacity,
    },
  };
}

export function createOperatorAgency(
  payload: CreateAgencyPayload,
): Promise<PicApiResult<{ agency: PicAgencyItem }>> {
  return requestPicJson<{ agency: PicAgencyItem }>(
    "/api/operator/agencies",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    "Gagal menambahkan instansi PIC.",
  );
}

export function updateOperatorAgency(
  agencyId: string,
  payload: UpdateAgencyPayload,
): Promise<PicApiResult<{ agency: PicAgencyItem }>> {
  return requestPicJson<{ agency: PicAgencyItem }>(
    `/api/operator/agencies/${encodeURIComponent(agencyId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    "Gagal memperbarui instansi PIC.",
  );
}

export function deleteOperatorAgency(
  agencyId: string,
): Promise<PicApiResult<{ deleted: boolean; agency: PicAgencyItem }>> {
  return requestPicJson<{ deleted: boolean; agency: PicAgencyItem }>(
    `/api/operator/agencies/${encodeURIComponent(agencyId)}`,
    {
      method: "DELETE",
    },
    "Gagal menghapus instansi PIC.",
  );
}

export function fetchOperatorUsers(): Promise<
  PicApiResult<{ users: OperatorAccountItem[] }>
> {
  return requestPicJson<{ users: OperatorAccountItem[] }>(
    "/api/operator/users",
    undefined,
    "Gagal memuat daftar akun operator.",
  );
}

export function createOperatorUser(
  payload: CreateOperatorUserPayload,
): Promise<PicApiResult<{ user: OperatorAccountItem }>> {
  return requestPicJson<{ user: OperatorAccountItem }>(
    "/api/operator/users",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    "Gagal menambahkan akun operator.",
  );
}

export function updateOperatorUser(
  userId: string,
  payload: UpdateOperatorUserPayload,
): Promise<PicApiResult<{ user: OperatorAccountItem }>> {
  return requestPicJson<{ user: OperatorAccountItem }>(
    `/api/operator/users/${encodeURIComponent(userId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    "Gagal memperbarui akun operator.",
  );
}
