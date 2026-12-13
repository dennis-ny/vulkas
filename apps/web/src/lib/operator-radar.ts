import type {
  EmergencyMobilityState,
  EmergencyReportedStatus,
  SourcesMetadata,
  VulnerabilityCategory,
} from "@vulkas/shared";
import { fetchVolcano3dList, type Volcano3dItem } from "./volcano3d-api";

export type OperatorRole = "admin" | "operator" | "instansi";

export interface OperatorUserDto {
  id: string;
  username: string;
  display_name: string;
  role: OperatorRole;
}

export interface OperatorActiveDrillDto {
  id: string;
  incident_ref: string;
  is_drill: true;
  banner_text: string;
  started_at: string;
  expires_at: string;
  triggered_by: string;
  triggered_by_name: string | null;
}

export interface OperatorOverviewVolcanoDto {
  code: string;
  name: string;
  regency: string | null;
  province: string | null;
  lat: number;
  lng: number;
  official_status_level: number;
  official_status_label: string;
  status_since: string | null;
  has_ven_24h: boolean;
  privacy_locked: boolean;
  is_critical: boolean;
  active_drill: OperatorActiveDrillDto | null;
  total_devices_24h: number;
  vulnerable_count_24h: number;
}

export interface OperatorRadarOverviewResponse {
  volcanoes: OperatorOverviewVolcanoDto[];
  critical_volcanoes: OperatorOverviewVolcanoDto[];
  active_alerts_total: number;
  active_drills_count: number;
  total_devices_24h: number;
  sources: SourcesMetadata;
}

export type OperatorPriorityBucket =
  | "need_help_active"
  | "need_help_stale"
  | "moving_or_evacuating"
  | "safe_or_exited"
  | "unresponsive";

export interface OperatorRadarPinDto {
  public_tag: string;
  vulnerability: VulnerabilityCategory;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  distance_km: number | null;
  bearing_deg: number | null;
  sector_name: string | null;
  inside_primary_zone: boolean;
  in_sector_warning: boolean;
  krb_level: string | null;
  landslide_class: string | null;
  freshness: "live" | "stale";
  location_age_sec: number | null;
  location_updated_at: string | null;
  emergency: {
    reported_status: EmergencyReportedStatus | null;
    mobility_state: EmergencyMobilityState | null;
    displacement_m: number;
    effective_bucket: OperatorPriorityBucket;
    reported_at: string | null;
  };
}

export interface OperatorVolcanoRadarResponse {
  privacy_locked: boolean;
  volcano: {
    code: string;
    name: string;
    regency: string | null;
    province: string | null;
    lat: number;
    lng: number;
    official_status_level: number;
    official_status_label: string;
    status_since: string | null;
    has_ven_24h: boolean;
    primary_radius_km: number | null;
    zones: Array<Record<string, unknown>>;
    recommendation_text: string | null;
    recommendation_published_at: string | null;
  };
  active_incident_ref: string | null;
  active_drill: OperatorActiveDrillDto | null;
  summary: {
    total_devices_24h: number;
    vulnerable_count_24h: number;
  };
  stats: {
    by_bucket: Record<OperatorPriorityBucket, number>;
    by_vulnerability: Record<VulnerabilityCategory, number>;
    by_freshness: { live: number; stale: number };
    inside_primary_zone: number;
    in_sector_warning: number;
  } | null;
  pins: OperatorRadarPinDto[];
  sources: SourcesMetadata;
}

export interface VolcanoSelectorOption {
  code: string;
  name: string;
  regency: string | null;
  province: string | null;
  lat: number;
  lng: number;
  official_status_level: number;
  official_status_label: string;
  status_since: string | null;
  has_ven_24h: boolean;
  is_critical: boolean;
  active_drill: OperatorActiveDrillDto | null;
  total_devices_24h: number;
  vulnerable_count_24h: number;
}

/**
 * Standar warna kategori kerentanan warga di peta operator (Bagian 4.1 radar-evakuasi-technical-spec.md).
 */
export const VULNERABILITY_COLOR_MAP: Readonly<
  Record<
    VulnerabilityCategory,
    { label: string; color: string; badgeText: string }
  >
> = {
  elderly: { label: "Lansia", color: "#F65A4B", badgeText: "Lansia" },
  disability: {
    label: "Disabilitas",
    color: "#F2994A",
    badgeText: "Disabilitas",
  },
  pregnant: {
    label: "Ibu Hamil",
    color: "#8B5CF6",
    badgeText: "Ibu Hamil",
  },
  general: { label: "Umum", color: "#303CEC", badgeText: "Umum" },
};

export type OperatorStatusFilter =
  | "all"
  | "need_help_diam"
  | "moving_or_evacuating"
  | "unresponsive"
  | "safe_or_exited";

export interface OperatorPinFilterState {
  vulnerability: "all" | VulnerabilityCategory;
  status: OperatorStatusFilter;
  insideDangerOnly: boolean;
  freshness: "all" | "live" | "stale";
}

export const DEFAULT_OPERATOR_FILTERS: OperatorPinFilterState = {
  vulnerability: "all",
  status: "all",
  insideDangerOnly: false,
  freshness: "all",
};

const BUCKET_PRIORITY_ORDER: Readonly<Record<OperatorPriorityBucket, number>> = {
  need_help_active: 0,
  need_help_stale: 1,
  moving_or_evacuating: 2,
  unresponsive: 3,
  safe_or_exited: 4,
};

const VULNERABILITY_PRIORITY_ORDER: Readonly<
  Record<VulnerabilityCategory, number>
> = {
  elderly: 0,
  disability: 1,
  pregnant: 2,
  general: 3,
};

/**
 * Menggabungkan ringkasan radar operator dengan daftar 69 gunung resmi sehingga
 * seluruh gunung tetap dapat dipilih pada dropdown maupun modal Simulasi Drill.
 * Urutan: Drill aktif di paling atas -> Level IV ke Level I -> VEN 24 jam -> jumlah perangkat.
 */
export function mergeVolcanoSelectorList(
  overviewVolcanoes: readonly OperatorOverviewVolcanoDto[],
  catalog3d: readonly Volcano3dItem[],
): VolcanoSelectorOption[] {
  const byCode = new Map<string, VolcanoSelectorOption>();

  for (const item of overviewVolcanoes) {
    byCode.set(item.code, {
      code: item.code,
      name: item.name,
      regency: item.regency,
      province: item.province,
      lat: item.lat,
      lng: item.lng,
      official_status_level: item.official_status_level,
      official_status_label: item.official_status_label,
      status_since: item.status_since,
      has_ven_24h: item.has_ven_24h,
      is_critical: item.is_critical,
      active_drill: item.active_drill,
      total_devices_24h: item.total_devices_24h,
      vulnerable_count_24h: item.vulnerable_count_24h,
    });
  }

  for (const v of catalog3d) {
    if (byCode.has(v.code)) continue;
    byCode.set(v.code, {
      code: v.code,
      name: v.name,
      regency: v.regency || null,
      province: v.province || null,
      lat: v.lat,
      lng: v.lng,
      official_status_level: v.level,
      official_status_label: v.level_label,
      status_since: v.since_date,
      has_ven_24h: false,
      is_critical: v.level >= 3,
      active_drill: null,
      total_devices_24h: 0,
      vulnerable_count_24h: 0,
    });
  }

  return Array.from(byCode.values()).sort((a, b) => {
    const aDrill = a.active_drill ? 1 : 0;
    const bDrill = b.active_drill ? 1 : 0;
    if (aDrill !== bDrill) return bDrill - aDrill;
    if (a.official_status_level !== b.official_status_level) {
      return b.official_status_level - a.official_status_level;
    }
    if (a.has_ven_24h !== b.has_ven_24h) {
      return Number(b.has_ven_24h) - Number(a.has_ven_24h);
    }
    if (a.total_devices_24h !== b.total_devices_24h) {
      return b.total_devices_24h - a.total_devices_24h;
    }
    return a.name.localeCompare(b.name, "id");
  });
}

/**
 * Menyaring dan mengurutkan titik warga sesuai filter cepat Dashboard Operator.
 */
export function filterOperatorPins(
  pins: readonly OperatorRadarPinDto[],
  filters: OperatorPinFilterState,
): OperatorRadarPinDto[] {
  return pins
    .filter((pin) => {
      if (
        filters.vulnerability !== "all" &&
        pin.vulnerability !== filters.vulnerability
      ) {
        return false;
      }

      if (filters.status !== "all") {
        const bucket = pin.emergency.effective_bucket;
        if (filters.status === "need_help_diam") {
          if (bucket !== "need_help_active" && bucket !== "need_help_stale") {
            return false;
          }
        } else if (bucket !== filters.status) {
          return false;
        }
      }

      if (
        filters.insideDangerOnly &&
        !pin.inside_primary_zone &&
        !pin.in_sector_warning
      ) {
        return false;
      }

      if (filters.freshness !== "all" && pin.freshness !== filters.freshness) {
        return false;
      }

      return true;
    })
    .sort((a, b) => {
      const bucketDiff =
        BUCKET_PRIORITY_ORDER[a.emergency.effective_bucket] -
        BUCKET_PRIORITY_ORDER[b.emergency.effective_bucket];
      if (bucketDiff !== 0) return bucketDiff;

      const vulnDiff =
        VULNERABILITY_PRIORITY_ORDER[a.vulnerability] -
        VULNERABILITY_PRIORITY_ORDER[b.vulnerability];
      if (vulnDiff !== 0) return vulnDiff;

      return (a.distance_km ?? 999) - (b.distance_km ?? 999);
    });
}

export function formatRelativeTimeId(
  iso: string | null | undefined,
  nowMs = Date.now(),
): string {
  if (!iso) return "waktu tidak diketahui";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "waktu tidak diketahui";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 45) return `${diffSec} detik lalu`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} menit lalu`;
  const diffHour = Math.floor(diffMin / 60);
  return `${diffHour} jam lalu`;
}

export function formatDrillCountdown(
  expiresAtIso: string | null | undefined,
  nowMs = Date.now(),
): string {
  if (!expiresAtIso) return "00:00";
  const expMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expMs)) return "00:00";
  const remainingSec = Math.max(0, Math.floor((expMs - nowMs) / 1000));
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatPinBucketBadge(bucket: OperatorPriorityBucket): {
  label: string;
  variant: "danger" | "warning" | "alert" | "safe-soft" | "outline";
} {
  switch (bucket) {
    case "need_help_active":
      return {
        label: "Butuh Bantuan Evakuasi (Aktif & Diam)",
        variant: "danger",
      };
    case "need_help_stale":
      return {
        label: "Butuh Bantuan (Sinyal Lama > 15 mnt)",
        variant: "warning",
      };
    case "moving_or_evacuating":
      return {
        label: "Bergerak / Mengungsi",
        variant: "alert",
      };
    case "safe_or_exited":
      return {
        label: "Sudah Aman / Keluar Radius",
        variant: "safe-soft",
      };
    default:
      return {
        label: "Belum Merespons Alarm",
        variant: "outline",
      };
  }
}

/**
 * Kalimat evaluasi status & mobilitas sesuai spesifikasi layar R-02.
 */
export function formatPinMobilitySummary(
  pin: OperatorRadarPinDto,
  primaryRadiusKm: number | null,
  nowMs = Date.now(),
): string {
  const reportedAgo = formatRelativeTimeId(pin.emergency.reported_at, nowMs);
  const gpsAgo = formatRelativeTimeId(pin.location_updated_at, nowMs);
  const { reported_status, mobility_state, displacement_m } = pin.emergency;

  if (reported_status === "need_help") {
    if (mobility_state === "auto_exited_zone") {
      const radiusPart =
        primaryRadiusKm !== null ? ` ${primaryRadiusKm} km` : "";
      return `Butuh Bantuan → ✔ Otomatis: sudah keluar radius larangan${radiusPart} via GPS`;
    }
    if (mobility_state === "moving_away") {
      return `Butuh Bantuan → ⚠ Terdeteksi bergerak ${Math.round(displacement_m)} m menjauh dari kawah (kemungkinan sedang mengungsi)`;
    }
    if (pin.freshness === "stale") {
      return `⚠ Butuh Bantuan (dilaporkan ${reportedAgo} · sinyal GPS terakhir ${gpsAgo}, belum terkonfirmasi ulang)`;
    }
    return `Butuh Bantuan Evakuasi (dilaporkan ${reportedAgo} · posisi tetap)`;
  }

  if (reported_status === "evacuating") {
    return `Sedang Mengungsi Mandiri (dilaporkan ${reportedAgo} · sinyal GPS ${gpsAgo})`;
  }

  if (reported_status === "safe") {
    return `Sudah di Tempat Aman (dilaporkan ${reportedAgo})`;
  }

  return `Belum merespons alarm darurat (sinyal GPS terakhir ${gpsAgo})`;
}

export type ParsedOperatorSseEvent =
  | {
      kind: "pin_updated";
      volcanoCode: string | null;
      reason?: string;
    }
  | {
      kind: "drill_changed";
      action: "started" | "stopped" | null;
      volcanoCode: string | null;
    }
  | {
      kind: "volcano_level_changed";
      volcanoCode: string | null;
    };

export function parseOperatorSseEvent(
  eventName: string,
  rawData: string,
): ParsedOperatorSseEvent | null {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawData) as Record<string, unknown>;
  } catch {
    return null;
  }

  const rawCode =
    typeof parsed.volcano_code === "string"
      ? parsed.volcano_code
      : typeof parsed.volcanoCode === "string"
        ? parsed.volcanoCode
        : null;
  const volcanoCode = rawCode ? rawCode.trim().toUpperCase() : null;

  if (eventName === "pin_updated") {
    return {
      kind: "pin_updated",
      volcanoCode,
      reason: typeof parsed.reason === "string" ? parsed.reason : undefined,
    };
  }

  if (eventName === "drill_changed") {
    const action =
      parsed.action === "started" || parsed.action === "stopped"
        ? parsed.action
        : null;
    return {
      kind: "drill_changed",
      action,
      volcanoCode,
    };
  }

  if (eventName === "volcano_level_changed") {
    return {
      kind: "volcano_level_changed",
      volcanoCode,
    };
  }

  return null;
}

// ---------- Redirect & Auth Helpers ----------

const DEFAULT_OPERATOR_NEXT = "/operator";

/**
 * Validasi parameter `?next=` agar hanya mengizinkan path internal relatif
 * yang aman dari serangan open-redirect (`//evil.com`, `https://`, `/\`, dll).
 */
export function sanitizeNextPath(
  rawNext: string | null | undefined,
  fallback: string = DEFAULT_OPERATOR_NEXT,
): string {
  if (!rawNext || typeof rawNext !== "string") return fallback;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback;
  if (/^\/%(?:2f|5c)/i.test(trimmed)) return fallback;
  if (trimmed.includes("\\") || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "https://vulkas.local");
    if (parsed.origin !== "https://vulkas.local") return fallback;
    if (!parsed.pathname.startsWith("/")) return fallback;
    if (
      parsed.pathname === "/operator/masuk" ||
      parsed.pathname === "/operator/masuk/"
    ) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

export function buildOperatorLoginUrl(currentPathAndSearch?: string): string {
  const safeNext = sanitizeNextPath(currentPathAndSearch, DEFAULT_OPERATOR_NEXT);
  return `/operator/masuk?next=${encodeURIComponent(safeNext)}`;
}

// ---------- API Client Helpers (100% same-origin /api/*) ----------

export async function fetchOperatorMe(): Promise<
  | { authenticated: true; operator: OperatorUserDto }
  | { authenticated: false }
> {
  try {
    const res = await fetch("/api/operator/auth/me", {
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      return { authenticated: false };
    }
    const body = (await res.json()) as { operator?: OperatorUserDto };
    if (!body.operator) {
      return { authenticated: false };
    }
    return { authenticated: true, operator: body.operator };
  } catch {
    return { authenticated: false };
  }
}

export type LoginOperatorResult =
  | { ok: true; operator: OperatorUserDto }
  | {
      ok: false;
      status: number;
      rateLimited: boolean;
      retryAfterSec?: number;
      message: string;
    };

export async function loginOperator(input: {
  username: string;
  password: string;
}): Promise<LoginOperatorResult> {
  try {
    const res = await fetch("/api/operator/auth/login", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(input),
    });
    const body = (await res.json().catch(() => null)) as {
      operator?: OperatorUserDto;
      error?: string;
      message?: string;
    } | null;

    if (res.status === 429) {
      const retryHeader = Number(res.headers.get("Retry-After") ?? "900");
      const retryAfterSec =
        Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : 900;
      return {
        ok: false,
        status: 429,
        rateLimited: true,
        retryAfterSec,
        message: "Terlalu banyak percobaan. Coba lagi dalam 15 menit.",
      };
    }

    if (!res.ok || !body?.operator) {
      return {
        ok: false,
        status: res.status,
        rateLimited: false,
        message:
          body?.message ?? "Nama pengguna atau kata sandi salah.",
      };
    }

    return { ok: true, operator: body.operator };
  } catch {
    return {
      ok: false,
      status: 0,
      rateLimited: false,
      message: "Tidak dapat terhubung ke server Pusdalops.",
    };
  }
}

export async function logoutOperator(): Promise<void> {
  try {
    await fetch("/api/operator/auth/logout", {
      method: "POST",
      credentials: "include",
    });
  } catch {
    // Abaikan error jaringan saat logout
  }
}

export async function fetchOperatorRadarOverview(): Promise<
  | { ok: true; data: OperatorRadarOverviewResponse }
  | { ok: false; status: number; message: string }
> {
  try {
    const res = await fetch("/api/operator/radar/overview", {
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    const body = (await res.json().catch(() => null)) as
      | (OperatorRadarOverviewResponse & { message?: string })
      | null;
    if (!res.ok || !body) {
      return {
        ok: false,
        status: res.status,
        message: body?.message ?? "Gagal memuat ringkasan radar operator.",
      };
    }
    return { ok: true, data: body };
  } catch {
    return {
      ok: false,
      status: 0,
      message: "Koneksi ke server radar terganggu.",
    };
  }
}

export async function fetchOperatorRadarVolcano(volcanoCode: string): Promise<
  | { ok: true; data: OperatorVolcanoRadarResponse }
  | { ok: false; status: number; message: string }
> {
  try {
    const res = await fetch(
      `/api/operator/radar/${encodeURIComponent(volcanoCode)}`,
      {
        credentials: "include",
        headers: { Accept: "application/json" },
      },
    );
    const body = (await res.json().catch(() => null)) as
      | (OperatorVolcanoRadarResponse & { message?: string })
      | null;
    if (!res.ok || !body) {
      return {
        ok: false,
        status: res.status,
        message: body?.message ?? "Gagal memuat data peta radar gunung api.",
      };
    }
    return { ok: true, data: body };
  } catch {
    return {
      ok: false,
      status: 0,
      message: "Koneksi ke server radar terganggu.",
    };
  }
}

export async function fetchAllVolcanoSelectorOptions(): Promise<{
  overview: OperatorRadarOverviewResponse | null;
  options: VolcanoSelectorOption[];
  unauthorized: boolean;
  errorMessage: string | null;
}> {
  const [overviewRes, catalogRes] = await Promise.all([
    fetchOperatorRadarOverview(),
    fetchVolcano3dList().catch(() => null),
  ]);

  if (!overviewRes.ok) {
    return {
      overview: null,
      options: [],
      unauthorized: overviewRes.status === 401,
      errorMessage: overviewRes.message,
    };
  }

  const options = mergeVolcanoSelectorList(
    overviewRes.data.volcanoes,
    catalogRes?.data ?? [],
  );

  return {
    overview: overviewRes.data,
    options,
    unauthorized: false,
    errorMessage: null,
  };
}

export type DrillParticipantMode = "real" | "simulated";

export async function startOperatorDrill(input: {
  volcano_code: string;
  duration_minutes: 5 | 10 | 15;
  mode?: DrillParticipantMode;
  simulated_count?: number;
  broadcast_all?: boolean;
}): Promise<{ ok: true; drillId: string } | { ok: false; message: string }> {
  try {
    const res = await fetch("/api/operator/drills", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(input),
    });
    const body = (await res.json().catch(() => null)) as {
      drill?: { id: string };
      message?: string;
    } | null;

    if (!res.ok || !body?.drill) {
      return {
        ok: false,
        message: body?.message ?? "Gagal memulai simulasi latihan Level IV.",
      };
    }

    return { ok: true, drillId: body.drill.id };
  } catch {
    return {
      ok: false,
      message: "Koneksi terganggu saat memulai simulasi latihan.",
    };
  }
}

export async function stopOperatorDrill(
  drillId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await fetch(
      `/api/operator/drills/${encodeURIComponent(drillId)}/stop`,
      {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
      },
    );
    const body = (await res.json().catch(() => null)) as {
      message?: string;
    } | null;
    if (!res.ok) {
      return {
        ok: false,
        message: body?.message ?? "Gagal menghentikan simulasi latihan.",
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      message: "Koneksi terganggu saat menghentikan simulasi latihan.",
    };
  }
}
