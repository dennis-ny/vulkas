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

export interface Volcano3dZone {
  type: "circle" | "sector";
  radius_km: number;
  directions?: string[];
  arcs?: Array<{ from: number; to: number }>;
  snippet: string | null;
}

export interface Volcano3dDetail {
  volcano: Volcano3dItem;
  var_latest: {
    type: "VAR";
    id: string;
    time_utc: string;
    time_label: string;
    report_date: string;
    level_at_time: string | null;
    author: string | null;
    visual: string;
    climatology: string;
    seismic: string[];
    rekomendasi: string;
    photo: string | null;
  } | null;
  vona_latest: {
    type: "VONA";
    id: string;
    time_utc: string;
    time_label: string;
    aviation_color: string | null;
    summary: string;
    description: string;
  } | null;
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
