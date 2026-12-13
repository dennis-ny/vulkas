import {
  formatCircleCode,
  normalizeCircleCode,
  normalizeNickname,
  type SourcesMetadata,
} from "@vulkas/shared";
import {
  type CircleOutboxItem,
  circleOfflineStore,
  flushCircleOutbox,
  type OutboxFlushResult,
  type OutboxSendOutcome,
} from "./circle-offline-store";

export const CIRCLE_CONSENT_TEXT =
  "Lokasi saya hanya terlihat oleh anggota lingkar ini. Jejak perjalanan dihapus dalam 24 jam; saat gunung di dekat saya meningkat aktivitasnya, data disimpan lebih lama demi keselamatan.";

export const NICKNAME_PRESETS = [
  "Ayah",
  "Ibu",
  "Kakek",
  "Nenek",
  "Anak",
  "Lainnya",
] as const;

export type NicknamePreset = (typeof NICKNAME_PRESETS)[number];

export function composeNickname(
  preset: NicknamePreset,
  extraText: string,
): string | null {
  const trimmed = extraText.trim();
  if (preset === "Anak") {
    return trimmed.length > 0 ? `Anak – ${trimmed}` : null;
  }
  if (preset === "Lainnya") {
    return trimmed.length > 0 ? trimmed : null;
  }
  return preset;
}

/**
 * Mengekstrak kode lingkar 6 karakter dari path `/j/K7Q2XM` atau query `?code=K7Q2XM`
 * dan memformatnya menjadi `K7Q-2XM` untuk pengisian otomatis form S-04.
 */
export function extractInviteCodeFromUrl(
  pathname: string,
  search = "",
): string {
  const pathMatch = pathname.match(/^\/j\/([^/?#]+)/i);
  if (pathMatch?.[1]) {
    const normalized = normalizeCircleCode(decodeURIComponent(pathMatch[1]));
    return normalized.length === 6
      ? formatCircleCode(normalized)
      : normalized;
  }

  const queryCode = new URLSearchParams(search).get("code");
  if (queryCode) {
    const normalized = normalizeCircleCode(queryCode);
    return normalized.length === 6
      ? formatCircleCode(normalized)
      : normalized;
  }

  return "";
}

export function buildWaitingWhatsappUrl(verificationCode: string): string {
  const text = `Saya sudah minta bergabung di Lingkar Aman, kode saya ${verificationCode}. Tolong disetujui.`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export interface JoinErrorPresentation {
  code: string;
  message: string;
  suggestType?: "new" | "device_change";
}

export function mapJoinError(
  errorCode: string | undefined,
  serverMessage: string | undefined,
  nickname: string,
): JoinErrorPresentation {
  const cleanName = nickname.trim() || "Nama ini";
  switch (errorCode) {
    case "CODE_NOT_FOUND":
      return {
        code: "CODE_NOT_FOUND",
        message:
          "Kode keluarga tidak ditemukan. Periksa lagi atau minta tautan undangan.",
      };
    case "NAME_TAKEN":
      return {
        code: "NAME_TAKEN",
        message:
          serverMessage ??
          `Nama '${cleanName}' sudah ada di lingkar ini. Kalau Anda ganti HP, pilih 'Saya sudah pernah bergabung'.`,
        suggestType: "device_change",
      };
    case "NAME_NOT_FOUND":
      return {
        code: "NAME_NOT_FOUND",
        message:
          serverMessage ??
          `Nama '${cleanName}' tidak ada di lingkar ini. Coba nama lain, atau gabung sebagai anggota baru.`,
        suggestType: "new",
      };
    case "REQUEST_ALREADY_PENDING":
      return {
        code: "REQUEST_ALREADY_PENDING",
        message:
          serverMessage ??
          `Permintaan untuk ${cleanName} sudah dikirim, tunggu persetujuan pengelola.`,
      };
    case "CIRCLE_FULL":
      return {
        code: "CIRCLE_FULL",
        message: "Lingkar ini sudah penuh.",
      };
    case "TOO_MANY_PENDING":
      return {
        code: "TOO_MANY_PENDING",
        message:
          "Sudah ada terlalu banyak permintaan menunggu. Minta pengelola memproses terlebih dahulu.",
      };
    case "TOO_MANY_ATTEMPTS":
    case "RATE_LIMITED":
      return {
        code: errorCode,
        message: "Terlalu banyak percobaan. Coba lagi beberapa menit lagi.",
      };
    default:
      return {
        code: errorCode ?? "UNKNOWN_ERROR",
        message:
          serverMessage ??
          "Permintaan belum dapat diproses. Periksa koneksi lalu coba lagi.",
      };
  }
}

export interface CirclePendingRequestDto {
  type: "new" | "device_change";
  nickname: string;
  verification_code: string;
  circle_name: string;
  expires_at: string;
}

export type CircleMeResponse =
  | { state: "anonymous" }
  | { state: "revoked"; message?: string }
  | { state: "pending"; request: CirclePendingRequestDto }
  | { state: "rejected"; request: CirclePendingRequestDto; message?: string }
  | { state: "expired"; request: CirclePendingRequestDto; message?: string }
  | {
      state: "active";
      circle: { id: string; name: string; code?: string };
      member: { id: string; nickname: string; role: "admin" | "member" };
    };

export interface CircleInviteResponse {
  url: string;
  code_display: string;
  wa_url: string;
}

export async function fetchCircleMe(): Promise<CircleMeResponse | null> {
  try {
    const res = await fetch("/api/circles/me", {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    return (await res.json()) as CircleMeResponse;
  } catch {
    return null;
  }
}

export async function clearCircleSession(): Promise<boolean> {
  try {
    const res = await fetch("/api/circles/me/clear", {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function createCircle(input: {
  circle_name: string;
  nickname: string;
  consent: true;
}): Promise<
  | {
      ok: true;
      data: {
        circle: { id: string; name: string; code: string };
        member: { id: string; nickname: string; role: "admin" };
      };
    }
  | { ok: false; error?: string; message: string }
> {
  try {
    const res = await fetch("/api/circles", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(input),
    });
    const body = (await res.json().catch(() => null)) as
      | {
          circle?: { id: string; name: string; code: string };
          member?: { id: string; nickname: string; role: "admin" };
          error?: string;
          message?: string;
        }
      | null;
    if (!res.ok || !body?.circle || !body?.member) {
      return {
        ok: false,
        error: body?.error,
        message:
          body?.message ??
          "Gagal membuat lingkar keluarga. Periksa koneksi lalu coba lagi.",
      };
    }
    return {
      ok: true,
      data: { circle: body.circle, member: body.member },
    };
  } catch {
    return {
      ok: false,
      message:
        "Koneksi ke server gagal. Data formulir Anda tetap tersimpan, silakan coba lagi.",
    };
  }
}

export async function joinCircle(input: {
  code: string;
  nickname: string;
  type: "new" | "device_change";
  consent: true;
}): Promise<
  | {
      ok: true;
      circle: { id: string; name: string };
      member: { id: string; nickname: string; role: "admin" | "member" };
    }
  | { ok: false; error?: string; message: string }
> {
  try {
    const res = await fetch("/api/circles/join", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(input),
    });
    const body = (await res.json().catch(() => null)) as
      | {
          state?: string;
          circle?: { id: string; name: string };
          member?: { id: string; nickname: string; role: "admin" | "member" };
          error?: string;
          message?: string;
        }
      | null;
    if (!res.ok || !body?.circle || !body?.member) {
      return {
        ok: false,
        error: body?.error,
        message:
          body?.message ??
          "Gagal bergabung ke lingkar. Silakan coba lagi.",
      };
    }
    return { ok: true, circle: body.circle, member: body.member };
  } catch {
    return {
      ok: false,
      message: "Koneksi ke server gagal. Silakan coba beberapa saat lagi.",
    };
  }
}

export async function fetchCircleInvite(): Promise<CircleInviteResponse | null> {
  try {
    const res = await fetch("/api/circles/invite", {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    return (await res.json()) as CircleInviteResponse;
  } catch {
    return null;
  }
}

export async function submitCircleLocation(input: {
  lat: number;
  lng: number;
  accuracy_m?: number;
  recorded_at: string;
}): Promise<boolean> {
  try {
    const res = await fetch("/api/circles/location", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ============================================================================
// CIRCLE-05: State Lingkar (S-07/S-08/S-17), Simulasi Titik (S-19), Banner 1-6, & Glosarium
// ============================================================================

export interface CircleRiskProfileDto {
  lat: number;
  lng: number;
  grid_key: string;
  hazard_unavailable: boolean;
  volcano: {
    code: string;
    name: string;
    match: "krb" | "nearest";
    status_level: 1 | 2 | 3 | 4;
    status_label: string;
    status_since: string | null;
    distance_km: number;
    bearing_deg: number;
    sector_name: string;
  } | null;
  recommendation: {
    source: string;
    source_ref: string;
    published_at: string;
    recommendation_text: string;
    extraction_status: string;
  } | null;
  exclusion: {
    primary_radius_km: number | null;
    inside_primary: boolean;
    in_sector_warning: boolean;
    sector_warnings: string[];
    not_mappable_notes: string[];
    unreadable: boolean;
  };
  geohazard: {
    available: boolean;
    province: string | null;
    regency: string | null;
    krb_level: string | null;
    krb_volcano_name: string | null;
    krb_remark: string | null;
    landslide_class: string | null;
    landslide_note: string | null;
    earthquake_class: string | null;
    earthquake_name: string | null;
    tsunami: string | null;
    volcano_advisory: string | null;
  };
  status_line: string;
  status_warnings: string[];
  status_text: string;
}

export interface CircleMemberSafetyDto {
  status: "safe" | "evacuating" | "need_help";
  label: string;
  reported_by_id: string | null;
  reported_by_nickname: string | null;
  created_at: string;
}

export interface CircleMemberStateDto {
  id: string;
  nickname: string;
  role: "admin" | "member";
  is_me: boolean;
  last_seen_at: string;
  location: {
    source: "gps" | "pin" | "with_member";
    lat: number | null;
    lng: number | null;
    accuracy_m: number | null;
    pin_id: string | null;
    pin_label: string | null;
    with_member_id: string | null;
    with_member_name: string | null;
    recorded_at: string;
    age_ms: number | null;
    stale_24h: boolean;
  } | null;
  safety_status: CircleMemberSafetyDto | null;
  risk_profile: CircleRiskProfileDto | null;
}

export interface CirclePinStateDto {
  id: string;
  label: string;
  lat: number;
  lng: number;
  created_by: string | null;
  created_at: string;
  risk_profile: CircleRiskProfileDto | null;
}

export interface CirclePendingAdminDto {
  id: string;
  type: "new" | "device_change";
  nickname: string;
  verification_code: string;
  device_label: string | null;
  created_at: string;
  old_device_active_recently: boolean;
  old_device_last_seen_at: string | null;
}

export interface CircleStateResponse {
  circle: {
    id: string;
    name: string;
    code?: string;
    needs_second_admin_hint: boolean;
  };
  me: {
    id: string;
    nickname: string;
    role: "admin" | "member";
  };
  emergency: {
    active: boolean;
    until: string | null;
    volcano_code: string | null;
    volcano_name: string | null;
    reason: string | null;
    banner_text: string | null;
  };
  members: CircleMemberStateDto[];
  fixed_pins: CirclePinStateDto[];
  pending_requests?: CirclePendingAdminDto[];
  sources: SourcesMetadata;
}

export interface PublicRiskResponse {
  risk_profile: CircleRiskProfileDto;
  cache: {
    grid_key: string;
    from_cache: boolean;
    fetched_at: string | null;
  };
  sources: SourcesMetadata;
}

export async function fetchCircleState(): Promise<
  | { ok: true; data: CircleStateResponse }
  | { ok: false; status: number; message: string }
> {
  try {
    const res = await fetch("/api/circles/state", {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        message?: string;
      } | null;
      return {
        ok: false,
        status: res.status,
        message: body?.message ?? "Gagal memuat data lingkar keluarga.",
      };
    }
    return { ok: true, data: (await res.json()) as CircleStateResponse };
  } catch {
    return {
      ok: false,
      status: 0,
      message: "Koneksi terputus saat memuat data lingkar.",
    };
  }
}

export async function fetchPublicRisk(
  lat: number,
  lng: number,
): Promise<
  { ok: true; data: PublicRiskResponse } | { ok: false; message: string }
> {
  try {
    const qs = new URLSearchParams({
      lat: lat.toFixed(5),
      lng: lng.toFixed(5),
    });
    const res = await fetch(`/api/public/risk?${qs.toString()}`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    const body = (await res.json().catch(() => null)) as
      | (PublicRiskResponse & { message?: string })
      | null;
    if (!res.ok || !body?.risk_profile) {
      return {
        ok: false,
        message:
          body?.message ??
          "Data bahaya untuk titik ini belum tersedia. Coba lagi nanti.",
      };
    }
    return { ok: true, data: body };
  } catch {
    return {
      ok: false,
      message: "Tidak dapat terhubung ke server untuk mengecek titik ini.",
    };
  }
}

export interface CircleBannerItem {
  priority: 1 | 2 | 3 | 4 | 5 | 6;
  tone: "danger" | "warning" | "info";
  text: string;
  actionLabel?: string;
  actionId?:
    | "report_safety"
    | "checkin"
    | "pending_requests"
    | "add_admin"
    | "install_pwa";
}

/**
 * Menyusun daftar banner S-07 terurut sesuai prioritas 1..6
 * (Bagian 6 docs/lingkar_keluarga/lingkar-aman-keluarga-alur-aplikasi.md).
 */
export function buildCircleBanners(input: {
  emergencyActive: boolean;
  emergencyVolcanoName?: string | null;
  offline: boolean;
  lastSavedTimeStr?: string | null;
  locationDenied: boolean;
  pendingCount: number;
  isAdmin: boolean;
  needsSecondAdminHint: boolean;
  showInstallHint: boolean;
}): CircleBannerItem[] {
  const banners: CircleBannerItem[] = [];

  if (input.emergencyActive) {
    banners.push({
      priority: 1,
      tone: "danger",
      text: `Aktivitas G. ${input.emergencyVolcanoName ?? "terdekat"} meningkat. Laporkan kondisi Anda.`,
      actionLabel: "Lapor Kondisi",
      actionId: "report_safety",
    });
  }

  if (input.offline) {
    banners.push({
      priority: 2,
      tone: "warning",
      text: input.lastSavedTimeStr
        ? `Mode offline — data per ${input.lastSavedTimeStr}.`
        : "Mode offline — menampilkan data terakhir tersimpan.",
    });
  }

  if (input.locationDenied) {
    banners.push({
      priority: 3,
      tone: "warning",
      text: "Lokasi tidak dibagikan. Anda tetap bisa check-in dengan memilih tempat.",
      actionLabel: "Check-in",
      actionId: "checkin",
    });
  }

  if (input.isAdmin && input.pendingCount > 0) {
    banners.push({
      priority: 4,
      tone: "info",
      text: `Ada ${input.pendingCount} permintaan bergabung.`,
      actionLabel: "Lihat",
      actionId: "pending_requests",
    });
  }

  if (input.isAdmin && input.needsSecondAdminHint) {
    banners.push({
      priority: 5,
      tone: "info",
      text: "Tambahkan satu pengelola lagi agar lingkar tetap bisa dikelola jika HP Anda hilang.",
      actionLabel: "Tambah Pengelola",
      actionId: "add_admin",
    });
  }

  if (input.showInstallHint) {
    banners.push({
      priority: 6,
      tone: "info",
      text: "Pasang aplikasi di layar utama agar data tetap tersimpan dan bisa dibuka tanpa sinyal.",
      actionLabel: "Pasang",
      actionId: "install_pwa",
    });
  }

  return banners;
}

export function formatMemberAgeId(ageMs: number | null): string {
  if (ageMs === null || !Number.isFinite(ageMs)) return "belum diketahui";
  const sec = Math.max(0, Math.floor(ageMs / 1000));
  if (sec < 60) return "baru saja";
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins} menit lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  return `${days} hari lalu`;
}

export function formatWibClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
      hour12: false,
    }).format(d);
  } catch {
    return iso.slice(11, 16);
  }
}

/**
 * Format laporan keselamatan manusia (Bagian 7):
 * "{Aman/Sedang Mengungsi/Butuh Bantuan} — dilaporkan {pelapor}, {jam}"
 * Satu-satunya tempat kata "Aman" boleh tampil di layar peta & daftar anggota.
 */
export function formatSafetyStatusLine(safety: CircleMemberSafetyDto): string {
  const reporter = safety.reported_by_nickname ?? "anggota";
  const clock = formatWibClock(safety.created_at);
  return `${safety.label} — dilaporkan ${reporter}, ${clock}`;
}

export interface GlossaryEntry {
  key: string;
  term: string;
  summary: string;
}

/** Glosarium ketuk istilah kebencanaan untuk layar S-08 (Detail Anggota). */
export const GEOHAZARD_GLOSSARY: readonly GlossaryEntry[] = [
  {
    key: "krb",
    term: "KRB (Kawasan Rawan Bencana)",
    summary:
      "Peta zonasi resmi PVMBG yang membagi lereng gunung api menjadi KRB III (paling dekat kawah/sumber erupsi), KRB II, dan KRB I berdasarkan riwayat sebaran ancaman letusan.",
  },
  {
    key: "awan_panas",
    term: "Awan Panas",
    summary:
      "Aliran cepat campuran gas vulkanik, abu, dan batuan bersuhu sangat tinggi yang meluncur menuruni lereng dan lembah sungai dari kawah.",
  },
  {
    key: "lahar",
    term: "Lahar",
    summary:
      "Aliran material vulkanik (abu, pasir, kerikil, batu) bercampur air hujan yang mengalir deras mengikuti alur sungai berhulu di puncak gunung api.",
  },
  {
    key: "radius_larangan",
    term: "Radius Larangan Resmi",
    summary:
      "Jarak melingkar atau sektor tertentu dari kawah/puncak yang ditetapkan dalam rekomendasi resmi PVMBG agar tidak dimasuki masyarakat.",
  },
  {
    key: "gerakan_tanah",
    term: "Kerentanan Gerakan Tanah",
    summary:
      "Tingkat potensi terjadinya longsor (Rendah, Menengah, Tinggi) pada suatu wilayah berdasarkan peta kerentanan Badan Geologi.",
  },
] as const;

// ============================================================================
// CIRCLE-06: Check-in (S-09), Lapor Kondisi (S-10), & Mode Darurat (S-18)
// ============================================================================

export type CircleCheckinPayload =
  | {
      type: "gps";
      lat: number;
      lng: number;
      accuracy_m?: number;
      recorded_at: string;
    }
  | {
      type: "pin";
      pin_id: string;
    };

const SAFETY_STATUS_LABEL_MAP: Record<
  "safe" | "evacuating" | "need_help",
  string
> = {
  safe: "Aman",
  evacuating: "Sedang Mengungsi",
  need_help: "Butuh Bantuan",
};

function isBrowserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

export async function submitCircleCheckin(
  payload: CircleCheckinPayload,
): Promise<{ ok: true; queued?: boolean } | { ok: false; message: string }> {
  const recordedAt =
    payload.type === "gps" ? payload.recorded_at : new Date().toISOString();

  if (isBrowserOffline()) {
    await circleOfflineStore.enqueueCheckin(payload, recordedAt);
    return { ok: true, queued: true };
  }

  try {
    const res = await fetch("/api/circles/checkin", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as {
      message?: string;
    } | null;
    return {
      ok: false,
      message: body?.message ?? "Gagal mengirim check-in. Silakan coba lagi.",
    };
  } catch {
    await circleOfflineStore.enqueueCheckin(payload, recordedAt);
    return { ok: true, queued: true };
  }
}

export async function submitCircleSafetyStatus(input: {
  member_id: string;
  status: "safe" | "evacuating" | "need_help";
}): Promise<
  | {
      ok: true;
      queued?: boolean;
      data: {
        member_id: string;
        status: "safe" | "evacuating" | "need_help";
        label: string;
        reported_by: string;
        created_at: string;
      };
    }
  | { ok: false; message: string }
> {
  const recordedAt = new Date().toISOString();

  if (isBrowserOffline()) {
    await circleOfflineStore.enqueueSafetyStatus(input, recordedAt);
    return {
      ok: true,
      queued: true,
      data: {
        member_id: input.member_id,
        status: input.status,
        label: SAFETY_STATUS_LABEL_MAP[input.status],
        reported_by: "",
        created_at: recordedAt,
      },
    };
  }

  try {
    const res = await fetch("/api/circles/safety-status", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(input),
    });
    const body = (await res.json().catch(() => null)) as
      | {
          member_id?: string;
          status?: "safe" | "evacuating" | "need_help";
          label?: string;
          reported_by?: string;
          created_at?: string;
          message?: string;
        }
      | null;
    if (!res.ok || !body?.member_id || !body.status || !body.label || !body.created_at) {
      return {
        ok: false,
        message:
          body?.message ?? "Gagal mengirim laporan kondisi. Silakan coba lagi.",
      };
    }
    return {
      ok: true,
      data: {
        member_id: body.member_id,
        status: body.status,
        label: body.label,
        reported_by: body.reported_by ?? "",
        created_at: body.created_at,
      },
    };
  } catch {
    await circleOfflineStore.enqueueSafetyStatus(input, recordedAt);
    return {
      ok: true,
      queued: true,
      data: {
        member_id: input.member_id,
        status: input.status,
        label: SAFETY_STATUS_LABEL_MAP[input.status],
        reported_by: "",
        created_at: recordedAt,
      },
    };
  }
}

export async function sendCircleLocation(input: {
  lat: number;
  lng: number;
  accuracy_m?: number;
  recorded_at?: string;
}): Promise<{ ok: true; queued?: boolean } | { ok: false; message: string }> {
  const recorded_at = input.recorded_at ?? new Date().toISOString();

  if (isBrowserOffline()) {
    await circleOfflineStore.enqueueLocation({ ...input, recorded_at });
    return { ok: true, queued: true };
  }

  try {
    const res = await fetch("/api/circles/location", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        lat: input.lat,
        lng: input.lng,
        accuracy_m: input.accuracy_m,
        recorded_at,
      }),
    });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as {
      message?: string;
    } | null;
    return {
      ok: false,
      message: body?.message ?? "Gagal mengirim lokasi perangkat.",
    };
  } catch {
    await circleOfflineStore.enqueueLocation({ ...input, recorded_at });
    return { ok: true, queued: true };
  }
}

async function sendOutboxItemToApi(
  item: CircleOutboxItem,
): Promise<OutboxSendOutcome> {
  if (isBrowserOffline()) return "retry";
  const endpoint =
    item.kind === "location"
      ? "/api/circles/location"
      : item.kind === "checkin"
        ? "/api/circles/checkin"
        : "/api/circles/safety-status";

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(item.payload),
    });
    if (res.ok) return "sent";
    if (res.status === 429 || res.status >= 500) return "retry";
    return "drop";
  } catch {
    return "retry";
  }
}

/**
 * Mengirim ulang seluruh antrean outbox IndexedDB saat koneksi pulih.
 */
export function flushPendingCircleOutbox(): Promise<OutboxFlushResult> {
  return flushCircleOutbox(circleOfflineStore, sendOutboxItemToApi);
}

export function formatClockHHmm(isoOrDate: string | Date = new Date()): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return "--.--";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}.${mm}`;
}

/**
 * Format tanggal Indonesia singkat: `"2026-07-15"` -> `"15 Jul 2026"`.
 */
export function formatDateId(
  isoOrDate: string | Date | null | undefined,
): string {
  if (!isoOrDate) return "";
  const raw =
    typeof isoOrDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate.trim())
      ? `${isoOrDate.trim()}T00:00:00+07:00`
      : isoOrDate;
  const d = typeof raw === "string" ? new Date(raw) : raw;
  if (Number.isNaN(d.getTime())) {
    return typeof isoOrDate === "string" ? isoOrDate : "";
  }
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(d);
  } catch {
    return typeof isoOrDate === "string"
      ? isoOrDate.slice(0, 10)
      : d.toISOString().slice(0, 10);
  }
}

/**
 * Menentukan apakah layar S-18 (Laporan Kondisi Darurat Lingkar) harus muncul otomatis:
 * aktif saat lingkar dalam Mode Darurat dan anggota saat ini belum melapor sejak mode dimulai.
 */
export function shouldShowEmergencyReportPrompt(
  state: CircleStateResponse,
  dismissedForUntil?: string | null,
): boolean {
  if (!state.emergency.active || !state.emergency.until) return false;
  if (dismissedForUntil && dismissedForUntil === state.emergency.until) {
    return false;
  }
  const me = state.members.find((m) => m.id === state.me.id);
  if (!me) return false;
  if (!me.safety_status) return true;

  // Mode Darurat berlangsung 7 hari sejak dipicu -> perkiraan waktu mulai = until - 7 hari
  const untilMs = Date.parse(state.emergency.until);
  const reportedMs = Date.parse(me.safety_status.created_at);
  if (Number.isNaN(untilMs) || Number.isNaN(reportedMs)) return false;

  const estimatedStartMs = untilMs - 7 * 24 * 60 * 60_000;
  return reportedMs < estimatedStartMs;
}

// ============================================================================
// CIRCLE-07: Kelola Titik Tetap (S-12, S-13) & Bagikan Ringkasan WA (S-16)
// ============================================================================

export const MAX_CIRCLE_FIXED_PINS = 10;
export const MAX_FIXED_PIN_LABEL_LENGTH = 30;

export const FIXED_PIN_LABEL_PRESETS = [
  "Rumah",
  "Ladang",
  "Sekolah",
  "Kebun",
  "Lainnya",
] as const;

export type FixedPinLabelPreset = (typeof FIXED_PIN_LABEL_PRESETS)[number];

/**
 * Menyusun label titik tetap dari chip pilihan siap pakai atau teks kustom.
 * Maksimal 30 karakter agar selaras dengan validasi backend (`pinLabelSchema`).
 */
export function composeFixedPinLabel(
  preset: FixedPinLabelPreset,
  customText: string,
): string | null {
  const cleanCustom = customText.trim();
  if (preset === "Lainnya") {
    return cleanCustom.length > 0
      ? cleanCustom.slice(0, MAX_FIXED_PIN_LABEL_LENGTH)
      : null;
  }
  if (cleanCustom.length > 0) {
    return `${preset} – ${cleanCustom}`.slice(0, MAX_FIXED_PIN_LABEL_LENGTH);
  }
  return preset;
}

export async function createCircleFixedPin(input: {
  label: string;
  lat: number;
  lng: number;
}): Promise<{ ok: true; pinId: string } | { ok: false; message: string }> {
  try {
    const res = await fetch("/api/circles/pins", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(input),
    });
    const body = (await res.json().catch(() => null)) as {
      pin?: { id: string };
      message?: string;
    } | null;
    if (!res.ok || !body?.pin?.id) {
      return {
        ok: false,
        message: body?.message ?? "Gagal menyimpan tempat. Silakan coba lagi.",
      };
    }
    return { ok: true, pinId: body.pin.id };
  } catch {
    return {
      ok: false,
      message: "Koneksi gagal saat menyimpan tempat.",
    };
  }
}

export async function updateCircleFixedPin(
  pinId: string,
  input: { label?: string; lat?: number; lng?: number },
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await fetch(`/api/circles/pins/${encodeURIComponent(pinId)}`, {
      method: "PATCH",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(input),
    });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as {
      message?: string;
    } | null;
    return {
      ok: false,
      message: body?.message ?? "Gagal memperbarui tempat. Silakan coba lagi.",
    };
  } catch {
    return {
      ok: false,
      message: "Koneksi gagal saat memperbarui tempat.",
    };
  }
}

export async function deleteCircleFixedPin(
  pinId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await fetch(`/api/circles/pins/${encodeURIComponent(pinId)}`, {
      method: "DELETE",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as {
      message?: string;
    } | null;
    return {
      ok: false,
      message: body?.message ?? "Gagal menghapus tempat. Silakan coba lagi.",
    };
  } catch {
    return {
      ok: false,
      message: "Koneksi gagal saat menghapus tempat.",
    };
  }
}

export interface CircleShareTextResponse {
  text: string;
  wa_url: string;
}

export async function fetchCircleShareText(): Promise<
  | { ok: true; data: CircleShareTextResponse }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch("/api/circles/share-text", {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    const body = (await res.json().catch(() => null)) as
      | (CircleShareTextResponse & { message?: string })
      | null;
    if (!res.ok || !body?.text) {
      return {
        ok: false,
        message:
          body?.message ?? "Gagal menyiapkan ringkasan kondisi keluarga.",
      };
    }
    return {
      ok: true,
      data: {
        text: body.text,
        wa_url:
          body.wa_url ??
          `https://wa.me/?text=${encodeURIComponent(body.text)}`,
      },
    };
  } catch {
    return {
      ok: false,
      message: "Koneksi gagal saat mengambil ringkasan keluarga.",
    };
  }
}

// ============================================================================
// CIRCLE-08: Panel Pengelola Lingkar — Persetujuan (S-14) & Pengaturan (S-15)
// ============================================================================

/**
 * Pengelola tidak boleh menyetujui permintaan pindah HP atas namanya sendiri (S-14).
 */
export function isSelfDeviceChangeRequest(
  req: Pick<CirclePendingAdminDto, "type" | "nickname">,
  myNickname: string,
): boolean {
  return (
    req.type === "device_change" &&
    normalizeNickname(req.nickname) === normalizeNickname(myNickname)
  );
}

/**
 * Mengecek apakah pengguna saat ini adalah satu-satunya pengelola
 * padahal masih ada anggota lain di lingkar (aturan R-LAST-ADMIN pada S-15).
 */
export function isLastAdminWithOtherMembers(
  state: Pick<CircleStateResponse, "me" | "members">,
): boolean {
  if (state.me.role !== "admin") return false;
  const adminCount = state.members.filter((m) => m.role === "admin").length;
  return adminCount <= 1 && state.members.length >= 2;
}

export async function approveCircleJoinRequest(
  requestId: string,
): Promise<
  | { ok: true; memberNickname: string }
  | { ok: false; error?: string; message: string }
> {
  try {
    const res = await fetch(
      `/api/circles/join-requests/${encodeURIComponent(requestId)}/approve`,
      {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
      },
    );
    const body = (await res.json().catch(() => null)) as {
      approved?: boolean;
      member?: { nickname?: string };
      error?: string;
      message?: string;
    } | null;
    if (!res.ok || !body?.approved) {
      return {
        ok: false,
        error: body?.error,
        message: body?.message ?? "Gagal menyetujui permintaan.",
      };
    }
    return {
      ok: true,
      memberNickname: body.member?.nickname ?? "Anggota",
    };
  } catch {
    return {
      ok: false,
      message: "Koneksi gagal saat menyetujui permintaan.",
    };
  }
}

export async function rejectCircleJoinRequest(
  requestId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await fetch(
      `/api/circles/join-requests/${encodeURIComponent(requestId)}/reject`,
      {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
      },
    );
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as {
      message?: string;
    } | null;
    return {
      ok: false,
      message: body?.message ?? "Gagal menolak permintaan.",
    };
  } catch {
    return {
      ok: false,
      message: "Koneksi gagal saat menolak permintaan.",
    };
  }
}

export async function promoteCircleMember(
  memberId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await fetch(
      `/api/circles/members/${encodeURIComponent(memberId)}/promote`,
      {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
      },
    );
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as {
      message?: string;
    } | null;
    return {
      ok: false,
      message: body?.message ?? "Gagal menunjuk pengelola baru.",
    };
  } catch {
    return {
      ok: false,
      message: "Koneksi gagal saat menambah pengelola.",
    };
  }
}

export async function removeCircleMember(
  memberId: string,
): Promise<
  | { ok: true; circleDissolved: boolean }
  | { ok: false; error?: string; message: string }
> {
  try {
    const res = await fetch(
      `/api/circles/members/${encodeURIComponent(memberId)}/remove`,
      {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
      },
    );
    const body = (await res.json().catch(() => null)) as {
      removed?: boolean;
      circle_dissolved?: boolean;
      error?: string;
      message?: string;
    } | null;
    if (!res.ok || !body?.removed) {
      return {
        ok: false,
        error: body?.error,
        message: body?.message ?? "Gagal mengeluarkan anggota.",
      };
    }
    return {
      ok: true,
      circleDissolved: Boolean(body.circle_dissolved),
    };
  } catch {
    return {
      ok: false,
      message: "Koneksi gagal saat mengeluarkan anggota.",
    };
  }
}

export async function leaveCurrentCircle(): Promise<
  | { ok: true; circleDissolved: boolean }
  | { ok: false; error?: string; message: string }
> {
  try {
    const res = await fetch("/api/circles/membership", {
      method: "DELETE",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    const body = (await res.json().catch(() => null)) as {
      left?: boolean;
      circle_dissolved?: boolean;
      error?: string;
      message?: string;
    } | null;
    if (!res.ok || !body?.left) {
      return {
        ok: false,
        error: body?.error,
        message: body?.message ?? "Gagal keluar dari lingkar.",
      };
    }
    return {
      ok: true,
      circleDissolved: Boolean(body.circle_dissolved),
    };
  } catch {
    return {
      ok: false,
      message: "Koneksi gagal saat keluar dari lingkar.",
    };
  }
}

export async function rotateCircleCode(): Promise<
  | { ok: true; url: string; code_display: string }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch("/api/circles/rotate-code", {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    const body = (await res.json().catch(() => null)) as {
      url?: string;
      code_display?: string;
      message?: string;
    } | null;
    if (!res.ok || !body?.url || !body.code_display) {
      return {
        ok: false,
        message: body?.message ?? "Gagal mengganti kode keluarga.",
      };
    }
    return {
      ok: true,
      url: body.url,
      code_display: body.code_display,
    };
  } catch {
    return {
      ok: false,
      message: "Koneksi gagal saat mengganti kode keluarga.",
    };
  }
}

export async function dissolveCurrentCircle(): Promise<
  { ok: true } | { ok: false; message: string }
> {
  try {
    const res = await fetch("/api/circles/current", {
      method: "DELETE",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as {
      message?: string;
    } | null;
    return {
      ok: false,
      message: body?.message ?? "Gagal membubarkan lingkar.",
    };
  } catch {
    return {
      ok: false,
      message: "Koneksi gagal saat membubarkan lingkar.",
    };
  }
}

