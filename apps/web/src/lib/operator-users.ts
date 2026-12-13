import type { OperatorRole, OperatorUserDto } from "./operator-radar";

export interface OperatorAccountItem extends OperatorUserDto {
  disabled_at: string | null;
  last_seen_at: string | null;
  created_at: string;
}

export interface CreateOperatorUserPayload {
  username: string;
  display_name: string;
  role: OperatorRole;
  password: string;
}

export interface UpdateOperatorUserPayload {
  display_name?: string;
  role?: OperatorRole;
  disabled?: boolean;
  password?: string;
}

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

export function formatDateTimeWibId(iso: string | null | undefined): string {
  if (!iso) return "waktu tidak tersedia";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  const shifted = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const day = shifted.getUTCDate();
  const month = MONTH_SHORT_ID[shifted.getUTCMonth()] ?? "Jan";
  const year = shifted.getUTCFullYear();
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${day} ${month} ${year}, ${hh}.${mm} WIB`;
}

type OperatorUsersResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error?: string; message: string };

async function requestOperatorUsersJson<T>(
  url: string,
  init?: RequestInit,
  fallbackError = "Gagal berkomunikasi dengan server Pusdalops.",
): Promise<OperatorUsersResult<T>> {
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

export function fetchOperatorUsers(): Promise<
  OperatorUsersResult<{ users: OperatorAccountItem[] }>
> {
  return requestOperatorUsersJson<{ users: OperatorAccountItem[] }>(
    "/api/operator/users",
    undefined,
    "Gagal memuat daftar akun operator.",
  );
}

export function createOperatorUser(
  payload: CreateOperatorUserPayload,
): Promise<OperatorUsersResult<{ user: OperatorAccountItem }>> {
  return requestOperatorUsersJson<{ user: OperatorAccountItem }>(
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
): Promise<OperatorUsersResult<{ user: OperatorAccountItem }>> {
  return requestOperatorUsersJson<{ user: OperatorAccountItem }>(
    `/api/operator/users/${encodeURIComponent(userId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    "Gagal memperbarui akun operator.",
  );
}
