import { CODE_RE, DATE_RE } from "@vulkas/shared";

export const MIN_MAGMA_DATE = "2015-05-01";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function pathParam(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    throw new HttpError(400, "Path tidak valid");
  }
}

export function validateCode(raw: string): string {
  const code = String(raw ?? "").trim();
  if (!CODE_RE.test(code)) {
    throw new HttpError(
      400,
      "Parameter code harus 2–6 huruf kapital/angka (kode PVMBG)",
    );
  }
  return code;
}

function validateIsoDate(
  raw: string | null | undefined,
  name: string,
  todayUtc: string,
): string | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (!DATE_RE.test(trimmed)) {
    throw new HttpError(400, `${name} harus berformat YYYY-MM-DD`);
  }

  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== trimmed
  ) {
    throw new HttpError(400, `${name} bukan tanggal yang valid`);
  }

  if (trimmed < MIN_MAGMA_DATE || trimmed > todayUtc) {
    throw new HttpError(
      400,
      `${name} harus di antara ${MIN_MAGMA_DATE} dan ${todayUtc}`,
    );
  }

  return trimmed;
}

export function validateDateRange(
  startRaw: string | null | undefined,
  endRaw: string | null | undefined,
  nowMs: number = Date.now(),
): { startDate: string | null; endDate: string | null } {
  const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
  const startDate = validateIsoDate(startRaw, "start_date", todayUtc);
  const endDate = validateIsoDate(endRaw, "end_date", todayUtc);

  if (startDate && endDate && endDate < startDate) {
    throw new HttpError(400, "end_date tidak boleh sebelum start_date");
  }

  return { startDate, endDate };
}
