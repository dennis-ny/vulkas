import { MagmaError } from "./errors";

/**
 * Daftar whitelist regex endpoint resmi MAGMA Open API v2
 * (berdasarkan docs/MAGMA - OPEN API v2 (Public).postman_collection.json).
 * Setiap path di luar daftar ini ditolak sebelum request dikirim.
 */
export const OFFICIAL_MAGMA_ENDPOINTS: readonly RegExp[] = [
  /^\/api\/login\/stakeholder$/,
  /^\/api\/v2\/volcano\/list$/,
  /^\/api\/v2\/volcano\/list\/status$/,
  /^\/api\/v2\/volcano\/list\/status-date$/,
  /^\/api\/v2\/volcano\/var$/,
  /^\/api\/v2\/volcano\/var\/filter$/,
  /^\/api\/v2\/volcano\/var\/[A-Z0-9]{2,6}$/,
  /^\/api\/v2\/volcano\/var\/[A-Z0-9]{2,6}\/\d{10,14}$/,
  /^\/api\/v2\/volcano\/ven$/,
  /^\/api\/v2\/volcano\/ven\/latest$/,
  /^\/api\/v2\/volcano\/ven\/filter$/,
  /^\/api\/v2\/volcano\/ven\/[A-Za-z0-9_-]{3,64}$/,
  /^\/api\/v2\/volcano\/vona$/,
  /^\/api\/v2\/volcano\/vona\/latest$/,
  /^\/api\/v2\/volcano\/vona\/filter$/,
  /^\/api\/v2\/volcano\/vona\/[A-Za-z0-9_-]{3,64}$/,
  /^\/api\/v2\/volcano\/visual$/,
  /^\/api\/v2\/volcano\/visual\/[A-Za-z0-9_-]{1,64}\/detail$/,
  /^\/api\/v2\/volcano\/helicorder$/,
  /^\/api\/v2\/volcano\/helicorder\/[A-Za-z0-9_.-]{3,40}\/detail$/,
  /^\/api\/v2\/ground-movement$/,
  /^\/api\/v2\/ground-movement\/latest$/,
  /^\/api\/v2\/ground-movement\/filter$/,
  /^\/api\/v2\/ground-movement\/[A-Za-z0-9_-]{3,64}$/,
  /^\/api\/v2\/earthquake-tsunami$/,
  /^\/api\/v2\/earthquake-tsunami\/latest$/,
  /^\/api\/v2\/earthquake-tsunami\/filter$/,
  /^\/api\/v2\/earthquake-tsunami\/[A-Za-z0-9_-]{3,64}$/,
  /^\/api\/public\/geohazard\/my-location$/,
  /^\/api\/public\/geohazard\/map-layer\/wms$/,
  /^\/api\/public\/geohazard\/map-layer\/layers$/,
];

export type QueryParams = Record<
  string,
  string | number | boolean | null | undefined
>;

export function isOfficialMagmaPath(pathname: string): boolean {
  if (
    !pathname ||
    pathname.includes("..") ||
    pathname.includes("?") ||
    pathname.includes("#") ||
    pathname.includes("\\")
  ) {
    return false;
  }
  return OFFICIAL_MAGMA_ENDPOINTS.some((pattern) => pattern.test(pathname));
}

export function officialUrl(
  baseUrl: string,
  pathname: string,
  query?: QueryParams,
): URL {
  if (!isOfficialMagmaPath(pathname)) {
    throw new MagmaError(
      "NOT_OFFICIAL",
      `Endpoint ${pathname} tidak tercantum di dokumentasi resmi`,
      400,
    );
  }

  const cleanBase = baseUrl.replace(/\/+$/, "");
  const url = new URL(`${cleanBase}${pathname}`);

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && String(value) !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }

  return url;
}
