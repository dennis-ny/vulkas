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

export function normalizeVolcanoName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\b(gunung\s+api|gunung|g\.?)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function cleanRecommendationText(raw: string): string {
  return String(raw ?? "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|li|div|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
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
    if (/^(?:\(\d{1,2}\)|\d{1,2}\s*[.)]|[a-z][.)]|[•\-–])\s+/i.test(line)) {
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

export function computeVarPriority(statusLevel: number): WorkPriority {
  if (statusLevel >= 4) return "Kritis";
  if (statusLevel === 3) return "Tinggi";
  if (statusLevel === 2) return "Sedang";
  return "Rendah";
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
    asString(gunung?.deskripsi) || VOLCANO_LEVEL_LABELS[statusLevel];
  const recommendationText = cleanRecommendationText(rawRec);
  const recommendationPts = extractRecommendationPoints(recommendationText);
  const publishedAt = asDate(lap?.tanggal, fetchedAt);
  const title = `Laporan Aktivitas G. ${name}`;
  const location = asString(gunung?.kabupaten) || name;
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
      lat: asNullableNumber(gunung?.latitude),
      lng: asNullableNumber(gunung?.longitude),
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
  const publishedAt = asDate(raw.iso_datetime ?? raw.local_datetime, fetchedAt);
  const title = `Informasi Letusan G. ${name}`;
  const location = name;
  const isLevelIV = /level\s*iv|awas/i.test(officialStatus);
  const priority: WorkPriority = isLevelIV ? "Kritis" : "Tinggi";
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
      isCurrent: fetchedAt.getTime() - publishedAt.getTime() <= THIRTY_DAYS_MS,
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
  const publishedAt = asDate(raw.local_datetime ?? raw.created_at, fetchedAt);
  const officialStatus = "Tanggapan Gerakan Tanah";
  const priority: WorkPriority = /relokasi/i.test(recommendationText)
    ? "Tinggi"
    : "Sedang";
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
    isCurrent: fetchedAt.getTime() - publishedAt.getTime() <= THIRTY_DAYS_MS,
    fetchedAt,
  };
}

export function mapEarthquakeToRecommendation(
  raw: RawRecord,
  fetchedAt: Date,
): RecommendationUpsertInput | null {
  const id = asString(raw.id || raw.uuid);
  if (!id) return null;

  const magnitude = asNullableNumber(raw.magnitude);
  const depthKm = asNullableNumber(raw.kedalaman);
  const tsunamiPotential =
    typeof raw.berpotensi_tsunami === "boolean"
      ? raw.berpotensi_tsunami
      : null;
  const title =
    asString(raw.judul) ||
    `Kajian Gempa Bumi${magnitude !== null ? ` M ${magnitude}` : ""}`;
  const location = asString(raw.lokasi || raw.kota_terdekat) || title;
  const recommendationText = cleanRecommendationText(asString(raw.rekomendasi));
  const recommendationPts = extractRecommendationPoints(recommendationText);
  const publishedAt = asDate(raw.local_datetime ?? raw.created_at, fetchedAt);
  const officialStatus = tsunamiPotential
    ? "Berpotensi Tsunami"
    : magnitude !== null
      ? `Gempa M ${magnitude}`
      : "Kajian Gempa Bumi";

  let priority: WorkPriority = "Rendah";
  if (tsunamiPotential || (magnitude !== null && magnitude >= 6.5)) {
    priority = "Kritis";
  } else if (magnitude !== null && magnitude >= 5.5) {
    priority = "Tinggi";
  } else if (magnitude !== null && magnitude >= 4.5) {
    priority = "Sedang";
  }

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
    isCurrent: fetchedAt.getTime() - publishedAt.getTime() <= THIRTY_DAYS_MS,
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
