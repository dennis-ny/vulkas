import { formatCircleCode, normalizeCircleCode } from "@vulkas/shared";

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
  | { ok: true; request: CirclePendingRequestDto }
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
          request?: CirclePendingRequestDto;
          error?: string;
          message?: string;
        }
      | null;
    if (!res.ok || !body?.request) {
      return {
        ok: false,
        error: body?.error,
        message:
          body?.message ??
          "Gagal mengirim permintaan bergabung. Silakan coba lagi.",
      };
    }
    return { ok: true, request: body.request };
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
