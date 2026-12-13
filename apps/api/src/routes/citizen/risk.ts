import {
  bearingDeg,
  bearingToSector,
  gridKey,
  haversineKm,
  inArc,
  type BearingArc,
  type CompassDirection,
} from "@vulkas/shared";
import { finalizeZones, parseHeuristic } from "../../llm/rekomendasi";
import type { VolcanoCacheRecord } from "./store";

export const NEAREST_VOLCANO_RADIUS_KM = 40;

export interface CitizenRiskProfile {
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
    sector_name: CompassDirection;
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

interface ExtractedZoneLike {
  type?: string;
  radius_km?: number;
  reference?: string;
  directions?: string[];
  sectors?: string[] | null;
  arcs?: BearingArc[];
  along?: string | null;
}

const PRIMARY_REFERENCES = new Set(["puncak", "kawah", "pusat_erupsi"]);

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === "object" && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function formatKmId(km: number): string {
  return `${km.toFixed(1).replace(".", ",")} km`;
}

export function evaluateZonesFromRecommendation(
  distanceKm: number,
  bearing: number,
  sectorName: CompassDirection,
  recommendation: {
    recommendation?: string | null;
    extracted?: Record<string, unknown> | null;
    extractionStatus?: string | null;
  } | null,
): CitizenRiskProfile["exclusion"] {
  if (!recommendation || recommendation.extractionStatus === "failed") {
    return {
      primary_radius_km: null,
      inside_primary_zone: false,
      in_sector_warning: false,
      sector_warnings: [],
      unreadable: true,
    };
  }

  let extracted: Record<string, unknown> | null = recommendation.extracted ?? null;
  if (
    !extracted &&
    typeof recommendation.recommendation === "string" &&
    recommendation.recommendation.trim().length > 0
  ) {
    const fallbackZones = finalizeZones(
      parseHeuristic(recommendation.recommendation),
    );
    if (fallbackZones.length > 0) {
      extracted = { zones: fallbackZones };
    }
  }

  if (!extracted) {
    return {
      primary_radius_km: null,
      inside_primary_zone: false,
      in_sector_warning: false,
      sector_warnings: [],
      unreadable: true,
    };
  }

  const rawZones = Array.isArray(extracted.zones)
    ? (extracted.zones as ExtractedZoneLike[])
    : [];

  let primaryRadiusKm: number | null =
    typeof extracted.main_radius_km === "number" &&
    Number.isFinite(extracted.main_radius_km) &&
    extracted.main_radius_km > 0
      ? extracted.main_radius_km
      : null;

  const sectorWarnings: string[] = [];

  for (const zone of rawZones) {
    if (zone.reference === "lainnya") continue;

    const r = zone.radius_km;
    if (typeof r !== "number" || !Number.isFinite(r) || r <= 0) continue;

    const dirs = Array.isArray(zone.directions)
      ? zone.directions
      : Array.isArray(zone.sectors)
        ? zone.sectors
        : [];
    const arcs = Array.isArray(zone.arcs) ? zone.arcs : [];
    const hasAlong =
      typeof zone.along === "string" && zone.along.trim().length > 0;

    const isPrimaryRef =
      zone.reference === undefined || PRIMARY_REFERENCES.has(zone.reference);
    const isCircle =
      zone.type === "circle" ||
      (zone.type === undefined && isPrimaryRef && dirs.length === 0 && !hasAlong);

    if (isCircle) {
      if (primaryRadiusKm === null || r > primaryRadiusKm) {
        primaryRadiusKm = r;
      }
      continue;
    }

    const matchesSector =
      arcs.length > 0
        ? arcs.some((a) => inArc(bearing, a))
        : dirs.some(
            (s) => s.toLowerCase().trim() === sectorName.toLowerCase(),
          );

    if (matchesSector && distanceKm <= r) {
      const alongNote = hasAlong ? ` (${zone.along!.trim()})` : "";
      sectorWarnings.push(
        `Berada di arah ${sectorName} ≤ ${r} km dari puncak — periksa rekomendasi resmi${alongNote}.`,
      );
    }
  }

  const insidePrimary =
    primaryRadiusKm !== null && distanceKm <= primaryRadiusKm;

  return {
    primary_radius_km: primaryRadiusKm,
    inside_primary_zone: insidePrimary,
    in_sector_warning: sectorWarnings.length > 0,
    sector_warnings: sectorWarnings,
    unreadable: primaryRadiusKm === null,
  };
}

/**
 * Menghitung profil risiko faktual untuk koordinat warga hanya dari cache DB lokal.
 * Mematuhi R-STATUS: tidak pernah memuat vonis buatan ("Zona Aman" / "Zona Merah" / "Bahaya").
 */
export function buildCitizenRiskProfile(input: {
  lat: number;
  lng: number;
  volcanoes: readonly VolcanoCacheRecord[];
  geohazardPayload: Record<string, unknown> | null;
}): CitizenRiskProfile {
  const key = gridKey(input.lat, input.lng);

  let nearest: {
    volcano: VolcanoCacheRecord;
    distanceKm: number;
    bearing: number;
    sector: CompassDirection;
  } | null = null;

  for (const v of input.volcanoes) {
    const d = haversineKm([v.lng, v.lat], [input.lng, input.lat]);
    if (!nearest || d < nearest.distanceKm) {
      const b = bearingDeg([v.lng, v.lat], [input.lng, input.lat]);
      nearest = {
        volcano: v,
        distanceKm: Math.round(d * 100) / 100,
        bearing: Math.round(b * 10) / 10,
        sector: bearingToSector(b),
      };
    }
  }

  const withinArea = Boolean(
    nearest && nearest.distanceKm <= NEAREST_VOLCANO_RADIUS_KM,
  );

  const exclusion = nearest
    ? evaluateZonesFromRecommendation(
        nearest.distanceKm,
        nearest.bearing,
        nearest.sector,
        nearest.volcano.latestRecommendation ?? null,
      )
    : {
        primary_radius_km: null,
        inside_primary_zone: false,
        in_sector_warning: false,
        sector_warnings: [],
        unreadable: true,
      };

  const geo = input.geohazardPayload;
  const geoVolcano = asRecord(geo?.volcano);
  const geoGm = asRecord(geo?.ground_movement);
  const geoEq = asRecord(geo?.earthquake);
  const geoAdvisory = asRecord(geo?.volcano_advisory);

  const krbLevel =
    typeof geoVolcano?.indga === "string" || typeof geoVolcano?.indga === "number"
      ? `KRB ${geoVolcano.indga}`
      : null;
  const landslideClass =
    typeof geoGm?.unsur === "string" ? geoGm.unsur : null;
  const earthquakeClass =
    typeof geoEq?.kelas === "string" ? geoEq.kelas : null;
  const tsunami = typeof geo?.tsunami === "string" ? geo.tsunami : null;
  const volcanoAdvisory =
    typeof geoAdvisory?.remark === "string" ? geoAdvisory.remark : null;

  let factualSummary: string;
  if (!nearest) {
    factualSummary = "Data gunung api belum tersedia di cache lokal.";
  } else if (exclusion.primary_radius_km !== null) {
    const posText = exclusion.inside_primary_zone
      ? `di dalam radius larangan ${exclusion.primary_radius_km} km`
      : `di luar radius larangan ${exclusion.primary_radius_km} km`;
    factualSummary = `${formatKmId(nearest.distanceKm)} arah ${nearest.sector} dari puncak G. ${nearest.volcano.name}, ${posText} (${nearest.volcano.statusLabel}).`;
  } else {
    factualSummary = `${formatKmId(nearest.distanceKm)} arah ${nearest.sector} dari puncak G. ${nearest.volcano.name} • Radius larangan: lihat rekomendasi resmi (${nearest.volcano.statusLabel}).`;
  }

  return {
    grid_key: key,
    within_volcano_area: withinArea,
    volcano: nearest
      ? {
          code: nearest.volcano.code,
          name: nearest.volcano.name,
          status_level: nearest.volcano.statusLevel,
          status_label: nearest.volcano.statusLabel,
          status_since: nearest.volcano.statusSince
            ? nearest.volcano.statusSince.toISOString().slice(0, 10)
            : null,
          distance_km: nearest.distanceKm,
          bearing_deg: nearest.bearing,
          sector_name: nearest.sector,
        }
      : null,
    exclusion,
    geohazard: {
      available: geo !== null,
      krb_level: krbLevel,
      landslide_class: landslideClass,
      earthquake_class: earthquakeClass,
      tsunami,
      volcano_advisory: volcanoAdvisory,
    },
    factual_summary: factualSummary,
  };
}
