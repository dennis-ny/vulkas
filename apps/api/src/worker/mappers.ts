import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { WorkPriority } from "@prisma/client";
import { VOLCANO_LEVEL_LABELS, VOLCANO_CODE_RE } from "@vulkas/shared";
import type {
  RecommendationUpsertInput,
  VolcanoUpsertInput,
} from "./storage";

export type RawRecord = Record<string, unknown>;

const POSTMAN_FILENAME = "MAGMA - OPEN API v2 (Public).postman_collection.json";
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function asRecord(value: unknown): RawRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as RawRecord)
    : null;
}

function asString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function asNullableNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const n = Number(value.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function asDate(value: unknown, fallback: Date): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return fallback;
}

const TZ_OFFSET_MAP: Readonly<Record<string, string>> = {
  WIB: "+07:00",
  WITA: "+08:00",
  WIT: "+09:00",
};

function parseMagmaDate(
  isoValue: unknown,
  localValue: unknown,
  tzValue: unknown,
  fallback: Date,
): Date {
  if (typeof isoValue === "string" && isoValue.trim().length > 0) {
    const parsed = new Date(isoValue.trim());
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  if (typeof localValue === "string" && localValue.trim().length > 0) {
    const trimmed = localValue.trim();
    if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?$/.test(trimmed)) {
      const tzKey = typeof tzValue === "string" ? tzValue.trim().toUpperCase() : "";
      const offset = TZ_OFFSET_MAP[tzKey] ?? "+07:00";
      const normalized = `${trimmed.replace(" ", "T")}${offset}`;
      const parsed = new Date(normalized);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return fallback;
}

export function formatStatusSince(date: Date | null | undefined): string | null {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

export function normalizeVolcanoName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\b(gunung\s+api|gunung|g\.?)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const HTML_ENTITIES: Readonly<Record<string, string>> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  ndash: "–",
  mdash: "—",
  deg: "°",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : _;
    })
    .replace(/&([a-z]+);/gi, (full, name: string) => {
      const mapped = HTML_ENTITIES[name.toLowerCase()];
      return mapped !== undefined ? mapped : full;
    });
}

export function cleanRecommendationText(raw: string): string {
  const withoutTags = String(raw ?? "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|li|div|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  return decodeHtmlEntities(withoutTags)
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function extractRecommendationPoints(text: string): string[] {
  const cleaned = cleanRecommendationText(text);
  if (!cleaned) return [];

  const lines = cleaned
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^rekomendasi\s*:?$/i.test(l));

  const points: string[] = [];
  for (const line of lines) {
    if (/^(?:\(\d{1,2}\)|\d{1,2}\s*[.)]|[a-z][.)]|[•\-–])\s+/.test(line)) {
      points.push(line);
    } else if (points.length > 0) {
      points[points.length - 1] = `${points[points.length - 1]} ${line}`.trim();
    } else {
      points.push(line);
    }
  }
  return points;
}

export function computeRecommendationHash(parts: {
  category: string;
  officialStatus: string;
  title: string;
  location: string;
  recommendationText: string;
}): string {
  const payload = [
    parts.category,
    parts.officialStatus,
    parts.title,
    parts.location,
    parts.recommendationText,
  ].join("|");
  return createHash("sha256").update(payload).digest("hex").slice(0, 16);
}

export const SLA_TARGET_BY_PRIORITY: Readonly<Record<WorkPriority, string>> = {
  Kritis: "Segera (< 1 jam)",
  Tinggi: "Cepat (< 4 jam)",
  Sedang: "Terjadwal (< 24 jam)",
  Rendah: "Pemantauan rutin",
};

export function computeSlaTarget(priority: WorkPriority): string {
  return SLA_TARGET_BY_PRIORITY[priority];
}

export function computeVarPriority(statusLevel: number): WorkPriority {
  if (statusLevel >= 4) return "Kritis";
  if (statusLevel === 3) return "Tinggi";
  if (statusLevel === 2) return "Sedang";
  return "Rendah";
}

export function computeVenPriority(tingkatAktivitas: string): WorkPriority {
  return /level\s*(?:iv|4)\b|awas/i.test(tingkatAktivitas) ? "Kritis" : "Tinggi";
}

export function computeGroundMovementPriority(
  recommendationText: string,
): WorkPriority {
  return /relokasi/i.test(recommendationText) ? "Tinggi" : "Sedang";
}

export function computeEarthquakePriority(
  magnitude: number | null,
  tsunamiPotential: boolean | null,
): WorkPriority {
  if (tsunamiPotential === true || (magnitude !== null && magnitude >= 6.5)) {
    return "Kritis";
  }
  if (magnitude !== null && magnitude >= 5.5) {
    return "Tinggi";
  }
  if (magnitude !== null && magnitude >= 4.5) {
    return "Sedang";
  }
  return "Rendah";
}

export function isRecommendationCurrent(
  category: "VAR" | "VEN" | "GERAKAN_TANAH" | "GEMPA_BUMI",
  publishedAt: Date,
  now: Date,
): boolean {
  if (category === "VAR") return true;
  return now.getTime() - publishedAt.getTime() <= THIRTY_DAYS_MS;
}

export function mapVolcanoItem(
  raw: RawRecord,
  fetchedAt: Date,
): VolcanoUpsertInput | null {
  const code = asString(raw.ga_code).toUpperCase();
  const name = asString(raw.ga_nama_gapi);
  const lat = asNullableNumber(raw.ga_lat_gapi);
  const lng = asNullableNumber(raw.ga_lon_gapi);

  if (!VOLCANO_CODE_RE.test(code) || !name || lat === null || lng === null) {
    return null;
  }

  const rawLevel = Number(raw.ga_status);
  const statusLevel =
    rawLevel >= 1 && rawLevel <= 4 ? (Math.floor(rawLevel) as 1 | 2 | 3 | 4) : 1;
  const statusLabel = VOLCANO_LEVEL_LABELS[statusLevel];

  const since = asRecord(raw.since);
  const sinceDateStr = asString(since?.date);
  const statusSince =
    sinceDateStr && !Number.isNaN(Date.parse(sinceDateStr))
      ? new Date(sinceDateStr)
      : null;

  const smithsonianRaw = asNullableNumber(raw.smithsonian_id);

  return {
    code,
    name,
    nameNorm: normalizeVolcanoName(name),
    regency: asString(raw.ga_kab_gapi) || null,
    province: asString(raw.ga_prov_gapi) || null,
    nearestCity: asString(raw.ga_kota_terdekat) || null,
    elevationM: asNullableNumber(raw.ga_elev_gapi),
    lat,
    lng,
    statusLevel,
    statusLabel,
    statusSince,
    statusTz: asString(since?.timezone) || null,
    hasVona: Boolean(raw.has_vona),
    smithsonianId: smithsonianRaw !== null ? Math.trunc(smithsonianRaw) : null,
    fetchedAt,
  };
}

export function mapVarToRecommendation(
  raw: RawRecord,
  fetchedAt: Date,
): {
  volcanoCode: string;
  sourceRef: string;
  publishedAt: Date;
  recommendationText: string;
  recommendation: RecommendationUpsertInput;
} | null {
  const gunung = asRecord(raw.gunung_api);
  const lap = asRecord(raw.laporan_terakhir);
  const share = asRecord(raw.share);
  const koordinat = asRecord(gunung?.koordinat);

  const volcanoCode = asString(gunung?.code).toUpperCase();
  const sourceRef = asString(lap?.noticenumber);
  const rawRec = asString(lap?.rekomendasi);

  if (!VOLCANO_CODE_RE.test(volcanoCode) || !sourceRef || !rawRec) {
    return null;
  }

  const name = asString(gunung?.nama) || volcanoCode;
  const rawLevel = Number(gunung?.status);
  const statusLevel =
    rawLevel >= 1 && rawLevel <= 4 ? (Math.floor(rawLevel) as 1 | 2 | 3 | 4) : 1;
  const officialStatus =
    asString(gunung?.status_label) || VOLCANO_LEVEL_LABELS[statusLevel];
  const recommendationText = cleanRecommendationText(rawRec);
  const recommendationPts = extractRecommendationPoints(recommendationText);
  const publishedAt = asDate(lap?.tanggal, fetchedAt);
  const title = `Laporan Aktivitas G. ${name}`;
  const deskripsi = asString(gunung?.deskripsi);
  const deskripsiLocMatch = deskripsi.match(
    /Terletak di\s+(.+?)\s+dengan posisi geografis/i,
  );
  const location =
    asString(gunung?.kabupaten) ||
    (deskripsiLocMatch?.[1]?.trim() ?? "") ||
    name;
  const province = asString(gunung?.provinsi) || null;

  return {
    volcanoCode,
    sourceRef,
    publishedAt,
    recommendationText,
    recommendation: {
      id: `VAR-${volcanoCode}`,
      category: "VAR",
      sourceRef,
      title,
      location,
      province,
      lat: asNullableNumber(koordinat?.latitude ?? gunung?.latitude),
      lng: asNullableNumber(koordinat?.longitude ?? gunung?.longitude),
      officialStatus,
      officialStatusSince: null,
      volcanoCode,
      magnitude: null,
      depthKm: null,
      tsunamiPotential: null,
      publishedAt,
      publishedTz: null,
      reporter: asString(lap?.dibuat_oleh) || null,
      recommendationText,
      recommendationPts,
      sourceUrl: asString(share?.url) || null,
      priority: computeVarPriority(statusLevel),
      contentHash: computeRecommendationHash({
        category: "VAR",
        officialStatus,
        title,
        location,
        recommendationText,
      }),
      isCurrent: true,
      fetchedAt,
    },
  };
}

export function mapVenToRecommendation(
  raw: RawRecord,
  fetchedAt: Date,
): {
  id: string;
  volcanoCode: string;
  publishedAt: Date;
  recommendationText: string;
  recommendation: RecommendationUpsertInput;
} | null {
  const venId = asString(raw.id);
  const volcanoCode = asString(raw.code_ga).toUpperCase();
  if (!venId || !VOLCANO_CODE_RE.test(volcanoCode)) return null;

  const name = asString(raw.nama_gunung_api) || volcanoCode;
  const officialStatus = asString(raw.tingkat_aktivitas) || "Erupsi";
  const recommendationText = cleanRecommendationText(asString(raw.rekomendasi));
  const recommendationPts = extractRecommendationPoints(recommendationText);
  const publishedAt = parseMagmaDate(
    raw.iso_datetime,
    raw.local_datetime,
    raw.time_zone,
    fetchedAt,
  );
  const title = `Informasi Letusan G. ${name}`;
  const location = name;
  const priority = computeVenPriority(officialStatus);
  const share = asRecord(raw.share);

  return {
    id: venId,
    volcanoCode,
    publishedAt,
    recommendationText,
    recommendation: {
      id: `VEN-${venId}`,
      category: "VEN",
      sourceRef: venId,
      title,
      location,
      province: null,
      lat: asNullableNumber(raw.latitude),
      lng: asNullableNumber(raw.longitude),
      officialStatus,
      officialStatusSince: null,
      volcanoCode,
      magnitude: null,
      depthKm: null,
      tsunamiPotential: null,
      publishedAt,
      publishedTz: asString(raw.time_zone) || null,
      reporter: asString(raw.pelapor) || null,
      recommendationText,
      recommendationPts,
      sourceUrl: asString(share?.url) || null,
      priority,
      contentHash: computeRecommendationHash({
        category: "VEN",
        officialStatus,
        title,
        location,
        recommendationText,
      }),
      isCurrent: isRecommendationCurrent("VEN", publishedAt, fetchedAt),
      fetchedAt,
    },
  };
}

export function mapGroundMovementToRecommendation(
  raw: RawRecord,
  fetchedAt: Date,
): RecommendationUpsertInput | null {
  const id = asString(raw.id || raw.crs_id || raw.uuid);
  if (!id) return null;

  const title = asString(raw.judul) || `Tanggapan Gerakan Tanah ${id}`;
  const location =
    [asString(raw.kabupaten_kota), asString(raw.kecamatan)]
      .filter(Boolean)
      .join(", ") || title;
  const province = asString(raw.provinsi) || null;
  const recommendationText = cleanRecommendationText(asString(raw.rekomendasi));
  const recommendationPts = extractRecommendationPoints(recommendationText);
  const publishedAt = parseMagmaDate(
    raw.iso_datetime,
    raw.local_datetime ?? raw.created_at,
    raw.time_zone,
    fetchedAt,
  );
  const officialStatus = "Tanggapan Gerakan Tanah";
  const priority = computeGroundMovementPriority(recommendationText);
  const share = asRecord(raw.share);

  return {
    id: `GT-${id}`,
    category: "GERAKAN_TANAH",
    sourceRef: id,
    title,
    location,
    province,
    lat: asNullableNumber(raw.latitude),
    lng: asNullableNumber(raw.longitude),
    officialStatus,
    officialStatusSince: null,
    volcanoCode: null,
    magnitude: null,
    depthKm: null,
    tsunamiPotential: null,
    publishedAt,
    publishedTz: asString(raw.time_zone) || null,
    reporter: asString(raw.pelapor) || null,
    recommendationText,
    recommendationPts,
    sourceUrl: asString(share?.url) || null,
    priority,
    contentHash: computeRecommendationHash({
      category: "GERAKAN_TANAH",
      officialStatus,
      title,
      location,
      recommendationText,
    }),
    isCurrent: isRecommendationCurrent("GERAKAN_TANAH", publishedAt, fetchedAt),
    fetchedAt,
  };
}

function asNullableBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const norm = value.trim().toLowerCase();
    if (["1", "true", "ya", "yes", "berpotensi"].includes(norm)) return true;
    if (["0", "false", "tidak", "no"].includes(norm)) return false;
  }
  return null;
}

export function mapEarthquakeToRecommendation(
  raw: RawRecord,
  fetchedAt: Date,
): RecommendationUpsertInput | null {
  const id = asString(raw.id || raw.uuid);
  if (!id) return null;

  const magnitude = asNullableNumber(raw.magnitude);
  const depthKm = asNullableNumber(raw.kedalaman);
  const tsunamiPotential = asNullableBoolean(raw.berpotensi_tsunami);
  const title =
    asString(raw.judul) ||
    `Kajian Gempa Bumi${magnitude !== null ? ` M ${magnitude}` : ""}`;
  const location = asString(raw.lokasi || raw.kota_terdekat) || title;
  const recommendationText = cleanRecommendationText(asString(raw.rekomendasi));
  const recommendationPts = extractRecommendationPoints(recommendationText);
  const publishedAt = parseMagmaDate(
    raw.iso_datetime,
    raw.local_datetime ?? raw.created_at,
    raw.time_zone,
    fetchedAt,
  );
  const officialStatus = tsunamiPotential
    ? "Berpotensi Tsunami"
    : magnitude !== null
      ? `Gempa M ${magnitude}`
      : "Kajian Gempa Bumi";

  const priority = computeEarthquakePriority(magnitude, tsunamiPotential);

  const share = asRecord(raw.share);

  return {
    id: `GEMPA-${id}`,
    category: "GEMPA_BUMI",
    sourceRef: id,
    title,
    location,
    province: null,
    lat: asNullableNumber(raw.latitude),
    lng: asNullableNumber(raw.longitude),
    officialStatus,
    officialStatusSince: null,
    volcanoCode: null,
    magnitude,
    depthKm,
    tsunamiPotential,
    publishedAt,
    publishedTz: asString(raw.time_zone) || null,
    reporter: null,
    recommendationText,
    recommendationPts,
    sourceUrl: asString(share?.url) || null,
    priority,
    contentHash: computeRecommendationHash({
      category: "GEMPA_BUMI",
      officialStatus,
      title,
      location,
      recommendationText,
    }),
    isCurrent: isRecommendationCurrent("GEMPA_BUMI", publishedAt, fetchedAt),
    fetchedAt,
  };
}

/**
 * Pembaca ringan koleksi Postman untuk default snapshot provider worker
 * (dipakai saat kredensial MAGMA belum diisi atau pada pengujian lokal).
 */
export function loadPostmanEndpointList(
  templatePath: string,
  customSnapshotPath?: string,
): RawRecord[] {
  const candidates = [
    customSnapshotPath,
    process.env.MAGMA_SNAPSHOT_PATH,
    path.resolve(process.cwd(), "docs", POSTMAN_FILENAME),
    path.resolve(process.cwd(), "..", "..", "docs", POSTMAN_FILENAME),
    path.resolve(import.meta.dir, "..", "..", "..", "..", "docs", POSTMAN_FILENAME),
    path.resolve("/app/docs", POSTMAN_FILENAME),
  ].filter((p): p is string => Boolean(p && p.trim()));

  const filePath = candidates.find((p) => existsSync(p));
  if (!filePath) return [];

  const collection = JSON.parse(readFileSync(filePath, "utf8")) as {
    item?: Array<{
      item?: unknown[];
      request?: { url?: { path?: string[] } };
      response?: Array<{ code?: number; body?: string }>;
    }>;
  };

  let found: unknown = null;
  function walk(items?: unknown[]): void {
    if (!Array.isArray(items) || found !== null) return;
    for (const rawItem of items) {
      const item = asRecord(rawItem);
      if (!item) continue;
      if (Array.isArray(item.item)) {
        walk(item.item);
        continue;
      }
      const url = asRecord(asRecord(item.request)?.url);
      const segs = Array.isArray(url?.path) ? (url.path as string[]) : [];
      if (`/${segs.join("/")}` !== templatePath) continue;
      const responses = Array.isArray(item.response) ? item.response : [];
      for (const r of responses) {
        const resp = asRecord(r);
        if (resp?.code !== 200 || typeof resp.body !== "string") continue;
        try {
          found = JSON.parse(resp.body) as unknown;
          return;
        } catch {
          // skip non-JSON
        }
      }
    }
  }

  walk(collection.item);
  if (Array.isArray(found)) {
    return found.filter((x): x is RawRecord => asRecord(x) !== null);
  }
  const obj = asRecord(found);
  if (Array.isArray(obj?.data)) {
    return (obj.data as unknown[]).filter(
      (x): x is RawRecord => asRecord(x) !== null,
    );
  }
  return [];
}
