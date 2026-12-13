import type { SourcesMetadata } from "@vulkas/shared";

export type PublicRecommendationCategory =
  | "VAR"
  | "VEN"
  | "GERAKAN_TANAH"
  | "GEMPA_BUMI";

export type PublicCategoryFilterId =
  | "all"
  | "volcano"
  | "earthquake"
  | "landslide";

export const PUBLIC_CATEGORY_FILTERS: ReadonlyArray<{
  id: PublicCategoryFilterId;
  label: string;
  apiCategories: readonly PublicRecommendationCategory[];
}> = [
  { id: "all", label: "Semua", apiCategories: [] },
  { id: "volcano", label: "Gunung Api", apiCategories: ["VAR", "VEN"] },
  { id: "earthquake", label: "Gempa Bumi", apiCategories: ["GEMPA_BUMI"] },
  {
    id: "landslide",
    label: "Gerakan Tanah",
    apiCategories: ["GERAKAN_TANAH"],
  },
];

export interface PublicRecommendationAssignment {
  primary_agency: {
    name: string;
    role: string;
  };
  support_agencies: string[];
  actions: string[];
  approved_on: string | null;
  under_review: boolean;
  verified: boolean;
}

export interface PublicRecommendationItem {
  id: string;
  category: PublicRecommendationCategory;
  source_ref: string;
  title: string;
  location: string;
  province: string | null;
  lat: number | null;
  lng: number | null;
  official_status: string;
  official_status_since: string | null;
  volcano_code: string | null;
  magnitude: number | null;
  depth_km: number | null;
  tsunami_potential: boolean | null;
  published_at: string;
  published_tz: string | null;
  reporter: string | null;
  recommendation_text: string;
  recommendation_points: string[];
  source_url: string | null;
  fetched_at: string;
  assignment: PublicRecommendationAssignment | null;
}

export interface PublicRecommendationListResponse {
  items: PublicRecommendationItem[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  sources: SourcesMetadata & { pic_disclaimer: string };
}

export interface PublicRecommendationDetailResponse {
  recommendation: PublicRecommendationItem;
  sources: SourcesMetadata & { pic_disclaimer: string };
}

export const PUBLIC_PIC_DISCLAIMER =
  "Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut.";

export const PUBLIC_UNASSIGNED_TEXT = "Penanggung jawab sedang ditetapkan.";

export const PUBLIC_UNDER_REVIEW_TEXT =
  "Rekomendasi resmi baru diperbarui. Penanggung jawab sedang ditinjau ulang.";

export function buildPublicRecommendationsQueryString(params: {
  filter: PublicCategoryFilterId;
  q?: string;
  page?: number;
}): string {
  const sp = new URLSearchParams();
  const def = PUBLIC_CATEGORY_FILTERS.find((f) => f.id === params.filter);
  if (def && def.apiCategories.length > 0) {
    sp.set("category", def.apiCategories.join(","));
  }
  const trimmedQ = params.q?.trim();
  if (trimmedQ) {
    sp.set("q", trimmedQ.slice(0, 100));
  }
  sp.set("page", String(Math.max(1, params.page ?? 1)));
  return sp.toString();
}

export function formatPublicCategoryLabel(
  category: PublicRecommendationCategory,
): string {
  switch (category) {
    case "VAR":
      return "Gunung Api";
    case "VEN":
      return "Letusan Gunung Api";
    case "GEMPA_BUMI":
      return "Gempa Bumi";
    case "GERAKAN_TANAH":
      return "Gerakan Tanah";
  }
}

export function extractPublicVolcanoLevel(
  officialStatus: string,
): 1 | 2 | 3 | 4 | null {
  const upper = officialStatus.toUpperCase();
  if (upper.includes("LEVEL IV") || upper.includes("AWAS")) return 4;
  if (upper.includes("LEVEL III") || upper.includes("SIAGA")) return 3;
  if (upper.includes("LEVEL II") || upper.includes("WASPADA")) return 2;
  if (upper.includes("LEVEL I") || upper.includes("NORMAL")) return 1;
  return null;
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

const TZ_OFFSET_HOURS: Readonly<Record<string, number>> = {
  WIB: 7,
  WITA: 8,
  WIT: 9,
};

export function formatPublicDateTimeId(
  iso: string | null | undefined,
  tzLabel?: string | null,
): string {
  if (!iso) return "waktu tidak tersedia";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  const tzKey = (tzLabel ?? "WIB").toUpperCase();
  const offsetHours = TZ_OFFSET_HOURS[tzKey] ?? 7;
  const displayTz = TZ_OFFSET_HOURS[tzKey] !== undefined ? tzKey : "WIB";
  const shifted = new Date(date.getTime() + offsetHours * 60 * 60 * 1000);
  const day = shifted.getUTCDate();
  const month = MONTH_SHORT_ID[shifted.getUTCMonth()] ?? "Jan";
  const year = shifted.getUTCFullYear();
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${day} ${month} ${year}, ${hh}.${mm} ${displayTz}`;
}

export function formatPublicDateOnlyId(isoDate: string | null | undefined): string {
  if (!isoDate) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (match) {
    const year = Number(match[1]);
    const monthIdx = Number(match[2]) - 1;
    const day = Number(match[3]);
    const month = MONTH_SHORT_ID[monthIdx] ?? match[2];
    return `${day} ${month} ${year}`;
  }
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return `${date.getUTCDate()} ${MONTH_SHORT_ID[date.getUTCMonth()] ?? "Jan"} ${date.getUTCFullYear()}`;
}

export function formatPublicOfficialStatus(
  item: Pick<
    PublicRecommendationItem,
    | "category"
    | "official_status"
    | "official_status_since"
    | "magnitude"
    | "depth_km"
    | "tsunami_potential"
    | "published_at"
    | "published_tz"
    | "location"
    | "province"
  >,
): string {
  if (item.category === "GEMPA_BUMI" && typeof item.magnitude === "number") {
    const mag = item.magnitude.toFixed(1).replace(".", ",");
    const depth =
      typeof item.depth_km === "number" && Number.isFinite(item.depth_km)
        ? ` · kedalaman ${Math.round(item.depth_km)} km`
        : "";
    const tsunami =
      item.tsunami_potential === true
        ? " · Berpotensi tsunami"
        : item.tsunami_potential === false
          ? " · Tidak berpotensi tsunami"
          : "";
    return `M ${mag}${depth}${tsunami}`;
  }
  if (item.category === "VAR" && item.official_status_since) {
    return `${item.official_status} sejak ${formatPublicDateOnlyId(item.official_status_since)}`;
  }
  return item.official_status;
}

export function sanitizePublicExternalUrl(
  rawUrl: string | null | undefined,
): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getPublicRecommendationSnippet(
  item: Pick<
    PublicRecommendationItem,
    "recommendation_points" | "recommendation_text"
  >,
): string {
  if (item.recommendation_points.length > 0) {
    return item.recommendation_points.join(" ");
  }
  return item.recommendation_text;
}

export type PublicPicApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string };

async function requestPublicJson<T>(
  url: string,
  fallbackError: string,
): Promise<PublicPicApiResult<T>> {
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
    });
    const body = (await res.json().catch(() => null)) as
      | (T & { message?: string })
      | null;
    if (!res.ok || !body) {
      return {
        ok: false,
        status: res.status,
        message: body?.message ?? fallbackError,
      };
    }
    return { ok: true, data: body };
  } catch {
    return {
      ok: false,
      status: 0,
      message:
        "Tidak dapat terhubung ke server. Periksa jaringan lalu coba lagi.",
    };
  }
}

export function fetchPublicRecommendations(params: {
  filter: PublicCategoryFilterId;
  q?: string;
  page?: number;
}): Promise<PublicPicApiResult<PublicRecommendationListResponse>> {
  const qs = buildPublicRecommendationsQueryString(params);
  return requestPublicJson<PublicRecommendationListResponse>(
    `/api/public/recommendations?${qs}`,
    "Gagal memuat daftar rekomendasi resmi.",
  );
}

export function fetchPublicRecommendationDetail(
  id: string,
): Promise<PublicPicApiResult<PublicRecommendationDetailResponse>> {
  return requestPublicJson<PublicRecommendationDetailResponse>(
    `/api/public/recommendations/${encodeURIComponent(id)}`,
    "Gagal memuat detail rekomendasi resmi.",
  );
}
