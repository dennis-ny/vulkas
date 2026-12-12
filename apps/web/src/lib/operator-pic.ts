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

export function formatAssignmentStatusText(
  item: Pick<PicRecommendationListItem, "pending_in_queue" | "assignment">,
): string {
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
  if (assignment.origin === "llm") {
    return assignment.model ? `Usulan AI (${assignment.model})` : "Usulan AI";
  }
  return "Usulan aturan lokal";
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
  PicApiResult<{ items: PicWorkloadItem[] }>
> {
  return requestPicJson<{ items: PicWorkloadItem[] }>(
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
