import type {
  EmergencyMobilityState,
  EmergencyReportedStatus,
  SafetyStatus,
  SourcesMetadata,
  VulnerabilityCategory,
} from "@vulkas/shared";
import { requestCapacitorLocationOnce } from "./capacitor-bridge";

export const CITIZEN_LOCATION_CONSENT_TEXT =
  "Lokasi perangkat saya disimpan secara anonim untuk menghitung jarak ke gunung api. Demi keselamatan darurat, titik lokasi dan kategori kerentanan saya hanya ditampilkan ke petugas Pusdalops saat gunung berstatus Siaga (Level III), Awas (Level IV), terjadi letusan, atau selama simulasi latihan evakuasi.";

export interface VulnerabilityOption {
  value: VulnerabilityCategory;
  label: string;
  description: string;
  dotColor: string;
  badgeClass: string;
}

/**
 * Pemetaan warna & label kategori kerentanan sesuai Bagian 4.1
 * docs/radar_evakuasi/radar-evakuasi-technical-spec.md
 */
export const VULNERABILITY_OPTIONS: readonly VulnerabilityOption[] = [
  {
    value: "general",
    label: "Umum",
    description: "Dapat mengevakuasi diri secara mandiri",
    dotColor: "#303CEC",
    badgeClass: "bg-[#303CEC]",
  },
  {
    value: "elderly",
    label: "Lansia",
    description: "Usia lanjut atau mobilitas terbatas",
    dotColor: "#F65A4B",
    badgeClass: "bg-[#F65A4B]",
  },
  {
    value: "disability",
    label: "Disabilitas",
    description: "Membutuhkan pendampingan khusus saat evakuasi",
    dotColor: "#F2994A",
    badgeClass: "bg-[#F2994A]",
  },
  {
    value: "pregnant",
    label: "Ibu Hamil",
    description: "Membutuhkan prioritas transportasi & kesehatan",
    dotColor: "#8B5CF6",
    badgeClass: "bg-[#8B5CF6]",
  },
] as const;

export function getVulnerabilityOption(
  value: VulnerabilityCategory,
): VulnerabilityOption {
  return (
    VULNERABILITY_OPTIONS.find((item) => item.value === value) ??
    VULNERABILITY_OPTIONS[0]!
  );
}

export interface CitizenDeviceDto {
  id: string;
  public_tag: string;
  vulnerability: VulnerabilityCategory;
  consent_given_at: string;
  nearest_volcano_code: string | null;
  distance_km: number | null;
  bearing_deg: number | null;
  sector_name: string | null;
  inside_primary_zone: boolean;
  in_sector_warning: boolean;
  push_subscribed?: boolean;
  location_updated_at: string | null;
}

export interface CitizenRiskProfileDto {
  grid_key: string;
  within_volcano_area: boolean;
  volcano: {
    code: string;
    name: string;
    status_level: number;
    status_label: string;
    status_since: string | null;
    distance_km: number;
    bearing_deg: number;
    sector_name: string;
  } | null;
  exclusion: {
    primary_radius_km: number | null;
    inside_primary_zone: boolean;
    in_sector_warning: boolean;
    sector_warnings: string[];
    unreadable: boolean;
  };
  geohazard: {
    available: boolean;
    krb_level: string | null;
    landslide_class: string | null;
    earthquake_class: string | null;
    tsunami: string | null;
    volcano_advisory: string | null;
  };
  factual_summary: string;
}

export interface ActiveEmergencyDto {
  incident_ref: string;
  is_drill: boolean;
  drill_id: string | null;
  drill_expires_at: string | null;
  volcano: {
    code: string;
    name: string;
    status_level: number;
    status_label: string;
  };
  my_state: {
    reported_status: EmergencyReportedStatus;
    mobility_state: EmergencyMobilityState;
    displacement_m: number;
    reported_at: string;
  } | null;
  prompt_reconfirm: "exited_zone" | null;
}

export interface CitizenMeResponse {
  registered: boolean;
  device: CitizenDeviceDto | null;
  active_emergency: ActiveEmergencyDto | null;
  sources?: SourcesMetadata;
}

export interface CitizenProfileResponse {
  created: boolean;
  device: CitizenDeviceDto;
  sources?: SourcesMetadata;
}

export interface CitizenLocationResponse {
  device?: CitizenDeviceDto;
  risk_profile: CitizenRiskProfileDto;
  active_emergency: ActiveEmergencyDto | null;
  sources?: SourcesMetadata;
}

export interface CitizenEmergencyResponseResult {
  emergency_state: {
    volcano_code: string;
    incident_ref: string;
    reported_status: EmergencyReportedStatus;
    reported_at: string;
    anchor_lat: number | null;
    anchor_lng: number | null;
    anchor_distance_km: number | null;
    mobility_state: EmergencyMobilityState;
    displacement_m: number;
    reconfirmed_at: string;
  };
  sources?: SourcesMetadata;
}

export interface CitizenDeleteResponse {
  deleted: boolean;
  message: string;
}

export type BrowserPermissionStatus =
  | "granted"
  | "denied"
  | "prompt"
  | "unsupported";

export type GeoCaptureResult =
  | {
      ok: true;
      lat: number;
      lng: number;
      accuracy_m?: number;
    }
  | {
      ok: false;
      reason:
        | "denied"
        | "gps_disabled"
        | "unavailable"
        | "timeout"
        | "unsupported";
    };

const ONBOARDING_SKIPPED_KEY = "vulkas_citizen_onboarding_skipped_v1";

export function readOnboardingSkipped(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(ONBOARDING_SKIPPED_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeOnboardingSkipped(skipped: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (skipped) {
      window.localStorage.setItem(ONBOARDING_SKIPPED_KEY, "1");
    } else {
      window.localStorage.removeItem(ONBOARDING_SKIPPED_KEY);
    }
  } catch {
    // Abaikan jika storage dibatasi oleh mode privat browser
  }
}

export async function fetchCitizenMe(): Promise<CitizenMeResponse | null> {
  try {
    const res = await fetch("/api/citizen/me", {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    return (await res.json()) as CitizenMeResponse;
  } catch {
    return null;
  }
}

export async function saveCitizenProfile(input: {
  consent: true;
  vulnerability: VulnerabilityCategory;
}): Promise<{ ok: true; data: CitizenProfileResponse } | { ok: false; message: string }> {
  try {
    const res = await fetch("/api/citizen/profile", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(input),
    });
    const body = (await res.json().catch(() => null)) as
      | (CitizenProfileResponse & { message?: string })
      | null;
    if (!res.ok || !body) {
      return {
        ok: false,
        message:
          body?.message ??
          "Gagal menyimpan profil perangkat. Anda tetap dapat melanjutkan.",
      };
    }
    return { ok: true, data: body };
  } catch {
    return {
      ok: false,
      message:
        "Server belum terjangkau. Anda tetap dapat menggunakan aplikasi tanpa memblokir layar.",
    };
  }
}

export async function submitCitizenLocation(input: {
  lat: number;
  lng: number;
  accuracy_m?: number;
}): Promise<
  { ok: true; data: CitizenLocationResponse } | { ok: false; message: string }
> {
  try {
    const res = await fetch("/api/citizen/location", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(input),
    });
    const body = (await res.json().catch(() => null)) as
      | (CitizenLocationResponse & { message?: string })
      | null;
    if (!res.ok || !body) {
      return {
        ok: false,
        message:
          body?.message ?? "Gagal mengirim koordinat lokasi ke server.",
      };
    }
    return { ok: true, data: body };
  } catch {
    return {
      ok: false,
      message: "Tidak dapat terhubung ke server untuk menghitung profil risiko.",
    };
  }
}

export async function submitCitizenEmergencyResponse(input: {
  incident_ref: string;
  status: SafetyStatus;
  lat?: number;
  lng?: number;
  accuracy_m?: number;
}): Promise<
  | { ok: true; data: CitizenEmergencyResponseResult }
  | { ok: false; message: string }
> {
  try {
    const res = await fetch("/api/citizen/emergency-response", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(input),
    });
    const body = (await res.json().catch(() => null)) as
      | (CitizenEmergencyResponseResult & { message?: string })
      | null;
    if (!res.ok || !body) {
      return {
        ok: false,
        message:
          body?.message ?? "Gagal menyimpan respons kondisi darurat ke server.",
      };
    }
    return { ok: true, data: body };
  } catch {
    return {
      ok: false,
      message:
        "Koneksi ke server terganggu saat mengirim status darurat. Silakan coba lagi.",
    };
  }
}

export async function deleteCitizenData(): Promise<
  { ok: true; data: CitizenDeleteResponse } | { ok: false; message: string }
> {
  try {
    const res = await fetch("/api/citizen/data", {
      method: "DELETE",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    const body =
      res.status === 204
        ? null
        : ((await res.json().catch(() => null)) as
            | (CitizenDeleteResponse & { message?: string })
            | null);
    if (!res.ok) {
      return {
        ok: false,
        message:
          body?.message ?? "Gagal menghapus data perangkat dari server.",
      };
    }
    return {
      ok: true,
      data: body ?? {
        deleted: true,
        message: "Seluruh data perangkat Anda telah dihapus dari server.",
      },
    };
  } catch {
    return {
      ok: false,
      message: "Koneksi gagal saat menghapus data perangkat.",
    };
  }
}

export async function detectGeolocationPermission(): Promise<BrowserPermissionStatus> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return "unsupported";
  }
  if (!("permissions" in navigator) || !navigator.permissions?.query) {
    return "prompt";
  }
  try {
    const status = await navigator.permissions.query({
      name: "geolocation",
    });
    if (
      status.state === "granted" ||
      status.state === "denied" ||
      status.state === "prompt"
    ) {
      return status.state;
    }
    return "prompt";
  } catch {
    return "prompt";
  }
}

export function detectNotificationPermission(): BrowserPermissionStatus {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  return "prompt";
}

export async function requestNotificationPermissionSafe(): Promise<BrowserPermissionStatus> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  try {
    const result = await Notification.requestPermission();
    if (result === "granted") return "granted";
    if (result === "denied") return "denied";
    return "prompt";
  } catch {
    return detectNotificationPermission();
  }
}

export async function requestBrowserLocationOnce(
  timeoutMs = 10_000,
): Promise<GeoCaptureResult> {
  // Di dalam Capacitor Android APK, prioritaskan plugin native @capacitor/geolocation
  const nativeRes = await requestCapacitorLocationOnce(
    Math.max(timeoutMs, 12_000),
  );
  if (nativeRes !== null) {
    return nativeRes;
  }

  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return { ok: false, reason: "unsupported" };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          ok: true,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy_m: Number.isFinite(pos.coords.accuracy)
            ? Math.round(pos.coords.accuracy)
            : undefined,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          resolve({ ok: false, reason: "denied" });
        } else if (err.code === err.TIMEOUT) {
          resolve({ ok: false, reason: "timeout" });
        } else {
          resolve({ ok: false, reason: "unavailable" });
        }
      },
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 60_000,
      },
    );
  });
}
