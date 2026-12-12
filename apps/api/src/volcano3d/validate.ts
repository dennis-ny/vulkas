import {
  CODE_RE,
  COORD_RE,
  DATE_RE,
  INDONESIA_BOUNDS,
  SCNL_RE,
  WMS_LAYER_RE,
} from "@vulkas/shared";

export const MIN_MAGMA_DATE = "2015-05-01";
const MAX_EPSG3857 = 20037508.35 * 1.0001;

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

export function validateScnl(raw: string): string {
  const scnl = String(raw ?? "").trim();
  if (!SCNL_RE.test(scnl) || scnl.includes("..")) {
    throw new HttpError(400, "Parameter scnl tidak valid");
  }
  return scnl;
}

export function validateLatLng(
  latRaw: string | null | undefined,
  lngRaw: string | null | undefined,
): [number, number] {
  const latStr = String(latRaw ?? "").trim();
  const lngStr = String(lngRaw ?? "").trim();
  if (!COORD_RE.test(latStr) || !COORD_RE.test(lngStr)) {
    throw new HttpError(400, "lat dan lng harus berupa angka desimal");
  }

  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < INDONESIA_BOUNDS.minLat ||
    lat > INDONESIA_BOUNDS.maxLat ||
    lng < INDONESIA_BOUNDS.minLng ||
    lng > INDONESIA_BOUNDS.maxLng
  ) {
    throw new HttpError(
      400,
      "Koordinat di luar rentang Indonesia (lat -11.5..6.5, lng 94.5..141.5)",
    );
  }

  return [lat, lng];
}

export function validateLayer(raw: string | null | undefined): string {
  const layer = String(raw ?? "").trim();
  if (!WMS_LAYER_RE.test(layer) || layer.includes("..")) {
    throw new HttpError(
      400,
      "Nama layer WMS harus berformat workspace:layer_name",
    );
  }
  return layer;
}

export function validateBbox(raw: string | null | undefined): string {
  const str = String(raw ?? "").trim();
  const parts = str.split(",");
  if (parts.length !== 4) {
    throw new HttpError(
      400,
      "bbox harus 4 angka EPSG:3857 (minx,miny,maxx,maxy)",
    );
  }

  const nums = parts.map((p) => {
    const trimmed = p.trim();
    if (!trimmed) return Number.NaN;
    return Number(trimmed);
  });

  if (
    nums.some((n) => !Number.isFinite(n) || Math.abs(n) > MAX_EPSG3857) ||
    nums[0]! >= nums[2]! ||
    nums[1]! >= nums[3]!
  ) {
    throw new HttpError(
      400,
      "bbox harus 4 angka EPSG:3857 (minx,miny,maxx,maxy)",
    );
  }

  return nums.join(",");
}
