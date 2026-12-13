import {
  circleRing,
  haversineKm,
  sectorRing,
  type BearingArc,
} from "@vulkas/shared";

export type LngLatPair = readonly [number, number];

export interface VolcanoExtractedZone {
  type?: string;
  radius_km?: number;
  sectors?: string[] | null;
  directions?: string[];
  arcs?: BearingArc[];
  along?: string | null;
  quote?: string | null;
}

export interface VolcanoMapDetail {
  code: string;
  name: string;
  regency: string | null;
  province: string | null;
  lat: number;
  lng: number;
  status_level: number;
  status_label: string;
  since_date: string | null;
  primary_radius_km: number | null;
  zones: VolcanoExtractedZone[];
  recommendation_text: string | null;
  recommendation_date: string | null;
}

export const SECTOR_CENTER_DEG: Readonly<Record<string, number>> = {
  utara: 0,
  "timur laut": 45,
  timur: 90,
  tenggara: 135,
  selatan: 180,
  "barat daya": 225,
  barat: 270,
  "barat laut": 315,
};

export interface GeoJsonPolygonFeature {
  type: "Feature";
  properties: Record<string, string | number | null>;
  geometry: {
    type: "Polygon";
    coordinates: LngLatPair[][];
  };
}

export interface GeoJsonFeatureCollection {
  type: "FeatureCollection";
  features: GeoJsonPolygonFeature[];
}

export function buildPrimaryRadiusGeoJson(
  summitLng: number,
  summitLat: number,
  primaryRadiusKm: number | null,
): GeoJsonFeatureCollection {
  if (!primaryRadiusKm || primaryRadiusKm <= 0) {
    return { type: "FeatureCollection", features: [] };
  }

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {
          kind: "primary_radius",
          radius_km: primaryRadiusKm,
          label: `Radius larangan ${primaryRadiusKm} km`,
        },
        geometry: {
          type: "Polygon",
          coordinates: [circleRing([summitLng, summitLat], primaryRadiusKm, 72)],
        },
      },
    ],
  };
}

export function buildSectorZonesGeoJson(
  summitLng: number,
  summitLat: number,
  zones: readonly VolcanoExtractedZone[],
): GeoJsonFeatureCollection {
  const features: GeoJsonPolygonFeature[] = [];

  for (const zone of zones) {
    const r = zone.radius_km;
    if (typeof r !== "number" || !Number.isFinite(r) || r <= 0) continue;

    const arcs: BearingArc[] = [];
    if (Array.isArray(zone.arcs) && zone.arcs.length > 0) {
      for (const a of zone.arcs) {
        if (Array.isArray(a) && a.length >= 2) {
          arcs.push({ from: Number(a[0]), to: Number(a[1]) });
        } else if (a && typeof a.from === "number" && typeof a.to === "number") {
          arcs.push({ from: a.from, to: a.to });
        }
      }
    } else {
      const dirs = Array.isArray(zone.sectors)
        ? zone.sectors
        : Array.isArray(zone.directions)
          ? zone.directions
          : [];
      for (const dir of dirs) {
        const center = SECTOR_CENTER_DEG[dir.toLowerCase().trim()];
        if (center !== undefined) {
          arcs.push({
            from: (center - 22.5 + 360) % 360,
            to: (center + 22.5) % 360,
          });
        }
      }
    }

    if (arcs.length === 0) continue;

    for (const arc of arcs) {
      features.push({
        type: "Feature",
        properties: {
          kind: "sector_warning",
          radius_km: r,
          along: zone.along ?? null,
          label: `Sektor ${r} km`,
        },
        geometry: {
          type: "Polygon",
          coordinates: [
            sectorRing([summitLng, summitLat], r, arc.from, arc.to, 36),
          ],
        },
      });
    }
  }

  return { type: "FeatureCollection", features };
}

/**
 * Kebijakan pengiriman lokasi adaptif sesuai Bagian 6.3 radar-evakuasi-technical-spec.md:
 * - Normal (Level I–III tanpa alarm): pindah >= 200 m (jeda min 30 dtk) atau heartbeat 5 menit
 * - Darurat (Level IV / Drill aktif): pindah >= 50 m (jeda min 15 dtk) atau heartbeat 45 detik
 */
export const ADAPTIVE_GPS_CONFIG = {
  normal: {
    minMoveM: 200,
    minIntervalMs: 30_000,
    heartbeatMs: 5 * 60_000,
  },
  emergency: {
    minMoveM: 50,
    minIntervalMs: 15_000,
    heartbeatMs: 45_000,
  },
} as const;

export interface AdaptiveLocationCheckInput {
  emergencyActive: boolean;
  lastSentAtMs: number | null;
  lastSentCoords: { lat: number; lng: number } | null;
  nextCoords: { lat: number; lng: number };
  nowMs: number;
}

export function shouldSendAdaptiveLocation(
  input: AdaptiveLocationCheckInput,
): { send: boolean; reason: "initial" | "moved" | "heartbeat" | "throttled" } {
  const cfg = input.emergencyActive
    ? ADAPTIVE_GPS_CONFIG.emergency
    : ADAPTIVE_GPS_CONFIG.normal;

  if (input.lastSentAtMs === null || input.lastSentCoords === null) {
    return { send: true, reason: "initial" };
  }

  const elapsedMs = input.nowMs - input.lastSentAtMs;
  if (elapsedMs >= cfg.heartbeatMs) {
    return { send: true, reason: "heartbeat" };
  }

  if (elapsedMs < cfg.minIntervalMs) {
    return { send: false, reason: "throttled" };
  }

  const movedM =
    haversineKm(
      [input.lastSentCoords.lng, input.lastSentCoords.lat],
      [input.nextCoords.lng, input.nextCoords.lat],
    ) * 1000;

  if (movedM >= cfg.minMoveM) {
    return { send: true, reason: "moved" };
  }

  return { send: false, reason: "throttled" };
}

export function formatGpsAgeId(
  updatedAtIso: string | null | undefined,
  nowMs: number = Date.now(),
): string {
  if (!updatedAtIso) return "belum diperbarui";
  const parsed = Date.parse(updatedAtIso);
  if (Number.isNaN(parsed)) return "belum diperbarui";

  const ageSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (ageSec < 60) return "baru saja";
  const mins = Math.floor(ageSec / 60);
  if (mins < 60) return `${mins} mnt lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  return `${days} hari lalu`;
}

export async function fetchVolcanoMapDetail(
  volcanoCode: string,
): Promise<VolcanoMapDetail | null> {
  try {
    const res = await fetch(
      `/api/volcano3d/volcano/${encodeURIComponent(volcanoCode)}`,
      {
        method: "GET",
        headers: { Accept: "application/json" },
      },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: {
        volcano?: {
          code?: string;
          name?: string;
          regency?: string | null;
          province?: string | null;
          lat?: number;
          lng?: number;
          level?: number;
          level_label?: string;
          status_level?: number;
          status_label?: string;
          since_date?: string | null;
        };
        rekomendasi?: {
          text?: string;
          report_date?: string | null;
          main_radius_km?: number | null;
          zones?: VolcanoExtractedZone[];
        };
      };
    };

    const v = json.data?.volcano;
    const rek = json.data?.rekomendasi;
    if (!v || typeof v.lat !== "number" || typeof v.lng !== "number") {
      return null;
    }

    return {
      code: v.code ?? volcanoCode,
      name: v.name ?? volcanoCode,
      regency: v.regency ?? null,
      province: v.province ?? null,
      lat: v.lat,
      lng: v.lng,
      status_level: v.status_level ?? v.level ?? 1,
      status_label: v.status_label ?? v.level_label ?? "Level I (Normal)",
      since_date: v.since_date ?? null,
      primary_radius_km:
        typeof rek?.main_radius_km === "number" ? rek.main_radius_km : null,
      zones: Array.isArray(rek?.zones) ? rek.zones : [],
      recommendation_text: rek?.text ?? null,
      recommendation_date: rek?.report_date ?? null,
    };
  } catch {
    return null;
  }
}
