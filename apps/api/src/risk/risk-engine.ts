import {
  bearingDeg,
  bearingToSector,
  gridKey,
  haversineKm,
  inArc,
  VOLCANO_LEVEL_LABELS,
  type BearingArc,
  type CompassDirection,
  type VolcanoLevel,
} from "@vulkas/shared";
import { finalizeZones, parseHeuristic } from "../llm/rekomendasi";

export const LOCATION_STALE_LABEL_THRESHOLD_MS = 15 * 60 * 1000; // 15 menit

/**
 * Daftar pola kata vonis sistem yang DILARANG muncul pada kalimat status baku
 * sesuai aturan R-STATUS / C-10 (kecuali laporan keselamatan manusia).
 */
export const FORBIDDEN_VERDICT_PATTERNS: readonly RegExp[] = [
  /\baman\b/i,
  /\bbahaya\b/i,
  /\bzona\s+merah\b/i,
  /\bzona\s+aman\b/i,
  /\bharus\s+mengungsi\b/i,
];

export interface RiskRecommendationRecord {
  source: string;
  sourceRef: string;
  publishedAt: Date;
  recommendation: string;
  extracted: Record<string, unknown> | null;
  extractionStatus: string;
}

export interface RiskVolcanoRecord {
  code: string;
  name: string;
  nameNorm: string;
  lat: number;
  lng: number;
  statusLevel: number;
  statusLabel?: string;
  statusSince: Date | null;
  fetchedAt: Date;
  latestRecommendation: RiskRecommendationRecord | null;
}

export interface RiskEngineCaches {
  geohazardPayload: Record<string, unknown> | null;
  geohazardFetchedAt?: Date | null;
  volcanoes: readonly RiskVolcanoRecord[];
}

export interface RiskStatusFormatOptions {
  nickname?: string | null;
  source?: "gps" | "pin" | "with_member";
  pinLabel?: string | null;
  withMemberName?: string | null;
  locationAgeMs?: number | null;
}

export interface RiskProfile {
  lat: number;
  lng: number;
  grid_key: string;
  hazard_unavailable: boolean;
  volcano: {
    code: string;
    name: string;
    match: "krb" | "nearest";
    status_level: VolcanoLevel;
    status_label: string;
    status_since: string | null;
    distance_km: number;
    bearing_deg: number;
    sector_name: CompassDirection;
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

interface ExtractedZoneLike {
  type?: string;
  radius_km?: number;
  reference?: string;
  sectors?: string[] | null;
  directions?: string[];
  arcs?: BearingArc[];
  along?: string | null;
  quote?: string | null;
}

const PRIMARY_REFERENCES = new Set(["puncak", "kawah", "pusat_erupsi"]);

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === "object" && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

export function normalizeVolcanoName(raw: string): string {
  return raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/^(?:gunung\s+api|gunung|g\.|gn\.)\s+/i, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatNumberId(value: number, decimals = 1): string {
  return value.toFixed(decimals).replace(".", ",");
}

export function formatRadiusKmId(radiusKm: number): string {
  return Number.isInteger(radiusKm)
    ? String(radiusKm)
    : radiusKm.toFixed(1).replace(".", ",");
}

export function formatRelativeAgeId(ageMs: number): string {
  const totalMinutes = Math.max(1, Math.floor(ageMs / 60_000));
  if (totalMinutes < 60) {
    return `${totalMinutes} menit`;
  }
  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) {
    return `${totalHours} jam`;
  }
  const totalDays = Math.floor(totalHours / 24);
  return `${totalDays} hari`;
}

export function formatKrbLevel(indga: unknown): string | null {
  if (indga === null || indga === undefined) return null;
  const raw = String(indga).trim();
  if (!raw) return null;
  const upper = raw.toUpperCase().replace(/^KRB\s+/, "");
  if (upper === "1" || upper === "I") return "KRB I";
  if (upper === "2" || upper === "II") return "KRB II";
  if (upper === "3" || upper === "III") return "KRB III";
  return `KRB ${upper}`;
}

function clampVolcanoLevel(level: number): VolcanoLevel {
  if (level <= 1) return 1;
  if (level === 2) return 2;
  if (level === 3) return 3;
  return 4;
}

function matchVolcano(
  lat: number,
  lng: number,
  volcanoes: readonly RiskVolcanoRecord[],
  krbNamobj: string | null,
): {
  volcano: RiskVolcanoRecord;
  match: "krb" | "nearest";
  distanceKm: number;
  bearing: number;
  sector: CompassDirection;
} | null {
  if (volcanoes.length === 0) return null;

  if (krbNamobj) {
    const targetNorm = normalizeVolcanoName(krbNamobj);
    if (targetNorm) {
      const krbMatched = volcanoes.find((v) => {
        const vNorm = normalizeVolcanoName(v.nameNorm || v.name);
        return vNorm === targetNorm || v.nameNorm.toLowerCase() === targetNorm;
      });
      if (krbMatched) {
        const d = haversineKm([krbMatched.lng, krbMatched.lat], [lng, lat]);
        const b = bearingDeg([krbMatched.lng, krbMatched.lat], [lng, lat]);
        return {
          volcano: krbMatched,
          match: "krb",
          distanceKm: Math.round(d * 100) / 100,
          bearing: Math.round(b * 10) / 10,
          sector: bearingToSector(b),
        };
      }
    }
  }

  let nearest: {
    volcano: RiskVolcanoRecord;
    distanceKm: number;
    bearing: number;
    sector: CompassDirection;
  } | null = null;

  for (const v of volcanoes) {
    const d = haversineKm([v.lng, v.lat], [lng, lat]);
    if (!nearest || d < nearest.distanceKm) {
      const b = bearingDeg([v.lng, v.lat], [lng, lat]);
      nearest = {
        volcano: v,
        distanceKm: Math.round(d * 100) / 100,
        bearing: Math.round(b * 10) / 10,
        sector: bearingToSector(b),
      };
    }
  }

  return nearest ? { ...nearest, match: "nearest" } : null;
}

function evaluateExclusionZones(
  distanceKm: number,
  bearing: number,
  sectorName: CompassDirection,
  recommendation: RiskRecommendationRecord | null,
): RiskProfile["exclusion"] {
  if (!recommendation || recommendation.extractionStatus === "failed") {
    return {
      primary_radius_km: null,
      inside_primary: false,
      in_sector_warning: false,
      sector_warnings: [],
      not_mappable_notes: [],
      unreadable: true,
    };
  }

  // Jika extracted di DB masih null/pending, jalankan fallback heuristik instan dari teks rekomendasi asli
  let extracted: Record<string, unknown> | null = recommendation.extracted;
  if (!extracted && recommendation.recommendation.trim().length > 0) {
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
      inside_primary: false,
      in_sector_warning: false,
      sector_warnings: [],
      not_mappable_notes: [],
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
  const notMappableNotes: string[] = [];

  for (const zone of rawZones) {
    if (zone.reference === "lainnya") {
      if (zone.quote) {
        notMappableNotes.push(zone.quote);
      }
      continue;
    }

    const r = zone.radius_km;
    if (typeof r !== "number" || !Number.isFinite(r) || r <= 0) continue;

    const sectors = Array.isArray(zone.sectors)
      ? zone.sectors
      : Array.isArray(zone.directions)
        ? zone.directions
        : [];
    const arcs = Array.isArray(zone.arcs) ? zone.arcs : [];
    const hasAlong = typeof zone.along === "string" && zone.along.trim().length > 0;

    const isPrimaryRef =
      zone.reference === undefined || PRIMARY_REFERENCES.has(zone.reference);
    const isCircle =
      zone.type === "circle" ||
      (zone.type === undefined && isPrimaryRef && sectors.length === 0 && !hasAlong);

    if (isCircle) {
      if (primaryRadiusKm === null || r > primaryRadiusKm) {
        primaryRadiusKm = r;
      }
      continue;
    }

    const matchesSector =
      arcs.length > 0
        ? arcs.some((a) => inArc(bearing, a))
        : sectors.some(
            (s) => s.toLowerCase().trim() === sectorName.toLowerCase(),
          );

    if (matchesSector && distanceKm <= r) {
      const alongNote = hasAlong ? ` (${zone.along!.trim()})` : "";
      sectorWarnings.push(
        `Berada di arah ${sectorName} ≤ ${formatRadiusKmId(r)} km dari puncak — periksa rekomendasi resmi${alongNote}.`,
      );
    }
  }

  const insidePrimary =
    primaryRadiusKm !== null && distanceKm <= primaryRadiusKm;

  return {
    primary_radius_km: primaryRadiusKm,
    inside_primary: insidePrimary,
    in_sector_warning: sectorWarnings.length > 0,
    sector_warnings: sectorWarnings,
    not_mappable_notes: notMappableNotes,
    unreadable: primaryRadiusKm === null,
  };
}

/**
 * Membentuk kalimat status baku sesuai Bagian 8.3 & R-STATUS
 * (bebas vonis sistem seperti "Aman", "Bahaya", atau "Zona Merah").
 */
export function formatStandardStatusLine(input: {
  volcano: RiskProfile["volcano"];
  exclusion: RiskProfile["exclusion"];
  geohazard: RiskProfile["geohazard"];
  hazardUnavailable: boolean;
  options?: RiskStatusFormatOptions;
}): {
  status_line: string;
  status_warnings: string[];
  status_text: string;
} {
  const { volcano, exclusion, geohazard, hazardUnavailable, options } = input;

  let prefix = "";
  const nick = options?.nickname?.trim() || null;
  if (nick) {
    if (options?.source === "pin" && options.pinLabel?.trim()) {
      prefix = `${nick} — check-in di ${options.pinLabel.trim()} • `;
    } else if (
      options?.source === "with_member" &&
      options.withMemberName?.trim()
    ) {
      prefix = `${nick} — bersama ${options.withMemberName.trim()} • `;
    } else {
      prefix = `${nick} — `;
    }
  }

  const krbPart = hazardUnavailable
    ? "Data KRB belum tersedia"
    : (geohazard.krb_level ?? "Di luar KRB terpetakan");

  const landslidePart = hazardUnavailable
    ? "Kerentanan Longsor: belum tersedia"
    : geohazard.landslide_class
      ? `Kerentanan Longsor: ${geohazard.landslide_class}`
      : "Kerentanan Longsor: tidak terpetakan";

  const ageSuffix =
    typeof options?.locationAgeMs === "number" &&
    options.locationAgeMs > LOCATION_STALE_LABEL_THRESHOLD_MS
      ? ` (lokasi ${formatRelativeAgeId(options.locationAgeMs)} lalu)`
      : "";

  let coreSegment: string;
  if (!volcano) {
    coreSegment = `${prefix}Data gunung api belum tersedia di cache lokal • ${krbPart} • ${landslidePart}${ageSuffix}`;
  } else if (!exclusion.unreadable && exclusion.primary_radius_km !== null) {
    const positionPhrase = exclusion.inside_primary ? "di dalam" : "di luar";
    coreSegment = `${prefix}${formatNumberId(volcano.distance_km)} km dari puncak G. ${volcano.name}, ${positionPhrase} radius larangan ${formatRadiusKmId(exclusion.primary_radius_km)} km • ${krbPart} • ${landslidePart}${ageSuffix}`;
  } else {
    coreSegment = `${prefix}${formatNumberId(volcano.distance_km)} km dari puncak G. ${volcano.name} • Radius larangan: lihat rekomendasi resmi • ${krbPart} • ${landslidePart}${ageSuffix}`;
  }

  const statusWarnings = exclusion.sector_warnings.map((w) => `⚠ ${w}`);
  const statusText =
    statusWarnings.length > 0
      ? `${coreSegment}\n${statusWarnings.join("\n")}`
      : coreSegment;

  return {
    status_line: coreSegment,
    status_warnings: statusWarnings,
    status_text: statusText,
  };
}

/**
 * Fungsi murni `buildRiskProfile(lat, lng, caches, options)` (Bagian 8).
 * Hanya membaca cache lokal tanpa pernah melakukan panggilan HTTP keluar.
 */
export function buildRiskProfile(
  lat: number,
  lng: number,
  caches: RiskEngineCaches,
  options?: RiskStatusFormatOptions,
): RiskProfile {
  const key = gridKey(lat, lng);
  const geo = caches.geohazardPayload;
  const hazardUnavailable = geo === null;

  const geoVolcano = asRecord(geo?.volcano);
  const geoGm = asRecord(geo?.ground_movement);
  const geoEq = asRecord(geo?.earthquake);
  const geoAdvisory = asRecord(geo?.volcano_advisory);

  const krbNamobj =
    typeof geoVolcano?.namobj === "string" && geoVolcano.namobj.trim()
      ? geoVolcano.namobj.trim()
      : null;

  const matched = matchVolcano(lat, lng, caches.volcanoes, krbNamobj);

  const volcanoSection: RiskProfile["volcano"] = matched
    ? {
        code: matched.volcano.code,
        name: matched.volcano.name,
        match: matched.match,
        status_level: clampVolcanoLevel(matched.volcano.statusLevel),
        status_label:
          matched.volcano.statusLabel ??
          VOLCANO_LEVEL_LABELS[clampVolcanoLevel(matched.volcano.statusLevel)],
        status_since: matched.volcano.statusSince
          ? matched.volcano.statusSince.toISOString().slice(0, 10)
          : null,
        distance_km: matched.distanceKm,
        bearing_deg: matched.bearing,
        sector_name: matched.sector,
      }
    : null;

  const activeRec = matched?.volcano.latestRecommendation ?? null;
  const recommendationSection: RiskProfile["recommendation"] = activeRec
    ? {
        source: activeRec.source,
        source_ref: activeRec.sourceRef,
        published_at: activeRec.publishedAt.toISOString(),
        recommendation_text: activeRec.recommendation,
        extraction_status: activeRec.extractionStatus,
      }
    : null;

  const exclusion = matched
    ? evaluateExclusionZones(
        matched.distanceKm,
        matched.bearing,
        matched.sector,
        activeRec,
      )
    : {
        primary_radius_km: null,
        inside_primary: false,
        in_sector_warning: false,
        sector_warnings: [],
        not_mappable_notes: [],
        unreadable: true,
      };

  const geohazard: RiskProfile["geohazard"] = {
    available: !hazardUnavailable,
    province: typeof geo?.provinsi === "string" ? geo.provinsi : null,
    regency: typeof geo?.kab_kota === "string" ? geo.kab_kota : null,
    krb_level: formatKrbLevel(geoVolcano?.indga),
    krb_volcano_name: krbNamobj,
    krb_remark: typeof geoVolcano?.remark === "string" ? geoVolcano.remark : null,
    landslide_class: typeof geoGm?.unsur === "string" ? geoGm.unsur : null,
    landslide_note:
      typeof geoGm?.keterangan === "string" ? geoGm.keterangan : null,
    earthquake_class: typeof geoEq?.kelas === "string" ? geoEq.kelas : null,
    earthquake_name: typeof geoEq?.namobj === "string" ? geoEq.namobj : null,
    tsunami: typeof geo?.tsunami === "string" ? geo.tsunami : null,
    volcano_advisory:
      typeof geoAdvisory?.remark === "string" ? geoAdvisory.remark : null,
  };

  const formatted = formatStandardStatusLine({
    volcano: volcanoSection,
    exclusion,
    geohazard,
    hazardUnavailable,
    options,
  });

  return {
    lat,
    lng,
    grid_key: key,
    hazard_unavailable: hazardUnavailable,
    volcano: volcanoSection,
    recommendation: recommendationSection,
    exclusion,
    geohazard,
    status_line: formatted.status_line,
    status_warnings: formatted.status_warnings,
    status_text: formatted.status_text,
  };
}
