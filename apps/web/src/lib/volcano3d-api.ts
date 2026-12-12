export interface Volcano3dMeta {
  mode: "LIVE API" | "SNAPSHOT LOKAL";
  source: string;
  disclaimer: string;
  fetched_at: string | null;
  expires_at: string | null;
  stale: boolean;
  reason: string | null;
}

export interface Volcano3dItem {
  code: string;
  name: string;
  regency: string;
  province: string;
  elevation: number;
  lat: number;
  lng: number;
  level: 1 | 2 | 3 | 4;
  level_label: string;
  since_date: string | null;
  tz_offset: number;
  tz: string;
  has_vona: boolean;
}

export interface AshPlumeData {
  above_summit_m: number;
  asl_m: number | null;
  directions: string[];
  bearings: number[];
}

export interface Volcano3dZone {
  type: "circle" | "sector";
  radius_km: number;
  directions?: string[];
  arcs?: Array<{ from: number; to: number }>;
  snippet: string | null;
}

export interface Volcano3dVarEvent {
  type: "VAR";
  id: string;
  time_utc: string;
  time_label: string;
  report_date: string;
  level_at_time: string | null;
  author: string | null;
  visual: string;
  visual_other?: string;
  climatology: string;
  seismic: string[];
  rekomendasi: string;
  photo: string | null;
  photo_kind?: string;
  ash: AshPlumeData | null;
  ash_source?: string;
  share_url?: string | null;
}

export interface Volcano3dVenEvent {
  type: "VEN";
  id: string;
  time_utc: string;
  time_label: string;
  level_at_time: string | null;
  author: string | null;
  visual: string;
  instrumental: string;
  rekomendasi: string;
  photo: string | null;
  photo_kind?: string;
  ash: AshPlumeData | null;
  ash_source?: string;
  share_url?: string | null;
}

export interface Volcano3dVonaEvent {
  type: "VONA";
  id: string;
  notice_number?: string | null;
  time_utc: string;
  time_label: string;
  aviation_color: string | null;
  previous_color?: string | null;
  summary: string;
  description: string;
  ash_note?: string;
  remarks?: string;
  ash: AshPlumeData | null;
  ash_source?: string;
  share_url?: string | null;
}

export type Volcano3dHistoryEvent =
  | Volcano3dVarEvent
  | Volcano3dVenEvent
  | Volcano3dVonaEvent;

export interface Volcano3dDetail {
  volcano: Volcano3dItem;
  var_latest: Volcano3dVarEvent | null;
  vona_latest: Volcano3dVonaEvent | null;
  rekomendasi: {
    text: string;
    report_date: string | null;
    engine: string;
    sha256: string;
    zones: Volcano3dZone[];
    main_radius_km: number | null;
    max_extent_km: number | null;
    hazards: string[];
  };
}

export interface Volcano3dHistoryData {
  volcano_code: string;
  start_date: string | null;
  end_date: string | null;
  counts: Array<{ type: "VAR" | "VEN" | "VONA"; shown: number; total: number }>;
  events: Volcano3dHistoryEvent[];
  warnings: string[];
}

export interface Volcano3dLocationData {
  provinsi?: string | null;
  kab_kota?: string | null;
  volcano?: {
    namobj?: string | null;
    indga?: number | string | null;
    remark?: string | null;
  } | null;
  volcano_advisory?: {
    namobj?: string | null;
    remark?: string | null;
    kelas?: string | null;
  } | null;
  ground_movement?: {
    unsur?: string | null;
    keterangan?: string | null;
  } | null;
  earthquake?: {
    kelas?: string | null;
    namobj?: string | null;
  } | null;
  tsunami?: {
    kelas?: string | null;
    namobj?: string | null;
    keterangan?: string | null;
  } | null;
}

export interface Volcano3dVisualCamera {
  id: string;
  station: string;
  sensor: string;
  captured_at: string | null;
  image: string | null;
}

export interface Volcano3dHelicorderStation {
  scnl: string;
  station: string;
  channel: string;
  network: string;
  location: string;
  image: string | null;
}

export interface Volcano3dWeatherHourly {
  time: string;
  precipitation: number | null;
  precipitation_probability: number | null;
  wind_speed_700hPa: number | null;
  wind_direction_700hPa: number | null;
  geopotential_height_700hPa: number | null;
}

export interface Volcano3dWeatherData {
  timezone: string;
  elevation: number | null;
  current: {
    temperature_2m?: number;
    relative_humidity_2m?: number;
    precipitation?: number;
    rain?: number;
    weather_code?: number;
    wind_speed_10m?: number;
    wind_direction_10m?: number;
    wind_gusts_10m?: number;
  };
  hourly: Volcano3dWeatherHourly[];
}

export interface Volcano3dStatus {
  source: string;
  disclaimer: string;
  default_mode: "LIVE API" | "SNAPSHOT LOKAL";
  credentials_configured: boolean;
  credentials_problem: string | null;
  rekomendasi_engine: string;
}

async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, {
    headers: { Accept: "application/json" },
    signal,
  });
  let body: unknown = {};
  try {
    body = await res.json();
  } catch {
    body = {};
  }
  if (!res.ok) {
    const msg =
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof (body as { error?: unknown }).error === "string"
        ? (body as { error: string }).error
        : `Permintaan gagal (HTTP ${res.status})`;
    throw new Error(msg);
  }
  return body as T;
}

export function fetchVolcano3dStatus(signal?: AbortSignal) {
  return fetchJson<Volcano3dStatus>("/api/volcano3d/status", signal);
}

export function fetchVolcano3dList(signal?: AbortSignal) {
  return fetchJson<{ data: Volcano3dItem[]; meta: Volcano3dMeta }>(
    "/api/volcano3d/volcanoes",
    signal,
  );
}

export function fetchVolcano3dDetail(code: string, signal?: AbortSignal) {
  return fetchJson<{ data: Volcano3dDetail; meta: Volcano3dMeta }>(
    `/api/volcano3d/volcano/${encodeURIComponent(code)}`,
    signal,
  );
}

export function fetchVolcano3dHistory(
  code: string,
  range: { startDate?: string; endDate?: string } = {},
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  if (range.startDate?.trim()) params.set("start_date", range.startDate.trim());
  if (range.endDate?.trim()) params.set("end_date", range.endDate.trim());
  const qs = params.toString();
  return fetchJson<{ data: Volcano3dHistoryData; meta: Volcano3dMeta }>(
    `/api/volcano3d/history/${encodeURIComponent(code)}${qs ? `?${qs}` : ""}`,
    signal,
  );
}

export function fetchVolcano3dLocation(
  lat: number,
  lng: number,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({
    lat: lat.toFixed(5),
    lng: lng.toFixed(5),
  });
  return fetchJson<{ data: Volcano3dLocationData; meta: Volcano3dMeta }>(
    `/api/volcano3d/location?${params.toString()}`,
    signal,
  );
}

export function fetchVolcano3dVisual(code: string, signal?: AbortSignal) {
  return fetchJson<{
    data: { total: number; cameras: Volcano3dVisualCamera[] };
    meta: Volcano3dMeta;
  }>(`/api/volcano3d/visual/${encodeURIComponent(code)}`, signal);
}

export function fetchVolcano3dHelicorder(code: string, signal?: AbortSignal) {
  return fetchJson<{
    data: { total: number; stations: Volcano3dHelicorderStation[] };
    meta: Volcano3dMeta;
  }>(`/api/volcano3d/helicorder/${encodeURIComponent(code)}`, signal);
}

export function fetchVolcano3dHelicorderDetail(
  scnl: string,
  signal?: AbortSignal,
) {
  return fetchJson<{
    data: Volcano3dHelicorderStation;
    meta: Volcano3dMeta;
  }>(`/api/volcano3d/helicorder-detail/${encodeURIComponent(scnl)}`, signal);
}

export function fetchVolcano3dWeather(code: string, signal?: AbortSignal) {
  return fetchJson<{
    data: Volcano3dWeatherData;
    meta: Volcano3dMeta;
  }>(`/api/volcano3d/weather/${encodeURIComponent(code)}`, signal);
}
