import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { SourcesMetadata } from "@vulkas/shared";
import { buildSources, hasMagmaCredentials } from "./sources";

const POSTMAN_FILENAME = "MAGMA - OPEN API v2 (Public).postman_collection.json";

/**
 * Koordinat contoh resmi di koleksi Postman untuk /api/public/geohazard/my-location.
 * Dilarang mengembalikan contoh ini untuk koordinat lain.
 */
export const SNAPSHOT_MY_LOCATION_COORD = {
  lat: -7.542,
  lng: 110.446,
  tolerance: 1e-6,
} as const;

interface PostmanResponse {
  name?: string;
  code?: number;
  body?: string;
}

interface PostmanItem {
  name?: string;
  item?: PostmanItem[];
  request?: {
    url?: {
      path?: string[];
    };
  };
  response?: PostmanResponse[];
}

interface PostmanCollection {
  item?: PostmanItem[];
}

export type SnapshotRecord = Record<string, unknown>;

export interface SnapshotReader {
  readonly filePath: string;
  first(template: string): unknown;
  all(template: string): unknown[];
  volcanoList(): SnapshotRecord[];
  statusDate(): { url?: string; latest: SnapshotRecord[] };
  varAll(): SnapshotRecord[];
  varsFor(code: string): SnapshotRecord[];
  venAll(): SnapshotRecord[];
  vensFor(code: string): SnapshotRecord[];
  vonaAll(): SnapshotRecord[];
  vonasFor(code: string): SnapshotRecord[];
  visualFor(code: string): SnapshotRecord[];
  helicorderFor(code: string): SnapshotRecord[];
  helicorderDetail(scnl: string): SnapshotRecord | null;
  groundMovements(): SnapshotRecord[];
  earthquakes(): SnapshotRecord[];
  myLocation(lat: number, lng: number): SnapshotRecord | null;
  mapLayers(): { workspaces: unknown[]; layers: unknown[] };
}

export function resolveSnapshotPath(customPath?: string): string {
  const candidates = [
    customPath,
    process.env.MAGMA_SNAPSHOT_PATH,
    path.resolve(process.cwd(), "docs", POSTMAN_FILENAME),
    path.resolve(process.cwd(), "..", "..", "docs", POSTMAN_FILENAME),
    path.resolve(import.meta.dir, "..", "..", "..", "..", "docs", POSTMAN_FILENAME),
    path.resolve("/app/docs", POSTMAN_FILENAME),
  ].filter((p): p is string => Boolean(p && p.trim()));

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  return candidates[0] ?? path.resolve("docs", POSTMAN_FILENAME);
}

function asRecord(value: unknown): SnapshotRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as SnapshotRecord)
    : null;
}

export function listOf(body: unknown): SnapshotRecord[] {
  if (Array.isArray(body)) {
    return body.filter((item): item is SnapshotRecord => asRecord(item) !== null);
  }
  const obj = asRecord(body);
  if (!obj) return [];

  if (Array.isArray(obj.data)) {
    return obj.data.filter(
      (item): item is SnapshotRecord => asRecord(item) !== null,
    );
  }

  const nested = asRecord(obj.data);
  if (nested) {
    if (Array.isArray(nested.data)) {
      return nested.data.filter(
        (item): item is SnapshotRecord => asRecord(item) !== null,
      );
    }
    return [nested];
  }

  return [obj];
}

function dedupeByKey(
  items: readonly SnapshotRecord[],
  getKey: (item: SnapshotRecord) => string | null,
): SnapshotRecord[] {
  const seen = new Set<string>();
  const out: SnapshotRecord[] = [];
  for (const item of items) {
    const key = getKey(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function strField(obj: SnapshotRecord | null, key: string): string {
  if (!obj) return "";
  const val = obj[key];
  return typeof val === "string" || typeof val === "number" ? String(val) : "";
}

export function createPostmanSnapshotReader(
  customPath?: string,
): SnapshotReader {
  const filePath = resolveSnapshotPath(customPath);
  let index: Map<string, unknown[]> | null = null;

  function loadIndex(): Map<string, unknown[]> {
    if (index) return index;

    const map = new Map<string, unknown[]>();
    if (!existsSync(filePath)) {
      index = map;
      return index;
    }

    const raw = readFileSync(filePath, "utf8");
    const collection = JSON.parse(raw) as PostmanCollection;

    function walk(items?: PostmanItem[]): void {
      if (!Array.isArray(items)) return;
      for (const item of items) {
        if (Array.isArray(item.item)) {
          walk(item.item);
          continue;
        }
        const segments = item.request?.url?.path;
        if (!Array.isArray(segments) || segments.length === 0) continue;
        const template = `/${segments.join("/")}`;

        for (const resp of item.response ?? []) {
          if (resp.code !== 200 || typeof resp.body !== "string") continue;
          const trimmed = resp.body.trim();
          if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) continue;
          try {
            const parsed = JSON.parse(trimmed) as unknown;
            const list = map.get(template);
            if (list) {
              list.push(parsed);
            } else {
              map.set(template, [parsed]);
            }
          } catch {
            // Lewati body non-JSON (mis. XML CAP)
          }
        }
      }
    }

    walk(collection.item);
    index = map;
    return index;
  }

  function all(template: string): unknown[] {
    return loadIndex().get(template) ?? [];
  }

  function first(template: string): unknown {
    return all(template)[0] ?? null;
  }

  function volcanoList(): SnapshotRecord[] {
    return listOf(first("/api/v2/volcano/list"));
  }

  function statusDate(): { url?: string; latest: SnapshotRecord[] } {
    const body = asRecord(first("/api/v2/volcano/list/status-date"));
    const latest = Array.isArray(body?.latest)
      ? body.latest.filter(
          (item): item is SnapshotRecord => asRecord(item) !== null,
        )
      : [];
    return {
      url: typeof body?.url === "string" ? body.url : undefined,
      latest,
    };
  }

  function varAll(): SnapshotRecord[] {
    return listOf(first("/api/v2/volcano/var"));
  }

  function varsFor(code: string): SnapshotRecord[] {
    const upper = code.trim().toUpperCase();
    const combined = [
      ...listOf(first("/api/v2/volcano/var/:code")),
      ...listOf(first("/api/v2/volcano/var/filter")),
      ...varAll(),
    ].filter((item) => {
      const gunung = asRecord(item.gunung_api);
      return strField(gunung, "code").toUpperCase() === upper;
    });

    const unique = dedupeByKey(combined, (item) => {
      const lap = asRecord(item.laporan_terakhir);
      return strField(lap, "noticenumber") || null;
    });

    return unique.sort((a, b) => {
      const na = strField(asRecord(a.laporan_terakhir), "noticenumber");
      const nb = strField(asRecord(b.laporan_terakhir), "noticenumber");
      return nb.localeCompare(na);
    });
  }

  function venAll(): SnapshotRecord[] {
    const combined = [
      ...listOf(first("/api/v2/volcano/ven")),
      ...listOf(first("/api/v2/volcano/ven/filter")),
      ...listOf(first("/api/v2/volcano/ven/latest")),
      ...listOf(first("/api/v2/volcano/ven/:id")),
    ];

    const unique = dedupeByKey(combined, (item) => strField(item, "id") || null);
    return unique.sort((a, b) =>
      strField(b, "iso_datetime").localeCompare(strField(a, "iso_datetime")),
    );
  }

  function vensFor(code: string): SnapshotRecord[] {
    const upper = code.trim().toUpperCase();
    return venAll().filter(
      (item) => strField(item, "code_ga").toUpperCase() === upper,
    );
  }

  function vonaAll(): SnapshotRecord[] {
    const combined = [
      ...listOf(first("/api/v2/volcano/vona")),
      ...listOf(first("/api/v2/volcano/vona/filter")),
      ...listOf(first("/api/v2/volcano/vona/latest")),
      ...listOf(first("/api/v2/volcano/vona/:uuid")),
    ];

    const unique = dedupeByKey(
      combined,
      (item) => strField(item, "uuid") || null,
    );
    return unique.sort((a, b) =>
      strField(b, "issued_utc").localeCompare(strField(a, "issued_utc")),
    );
  }

  function vonasFor(code: string): SnapshotRecord[] {
    const upper = code.trim().toUpperCase();
    return vonaAll().filter(
      (item) => strField(item, "code_id").toUpperCase() === upper,
    );
  }

  function visualFor(code: string): SnapshotRecord[] {
    const upper = code.trim().toUpperCase();
    const combined = [
      ...listOf(first("/api/v2/volcano/visual")),
      ...listOf(first("/api/v2/volcano/visual/:id/detail")),
    ].filter(
      (item) => strField(item, "volcano_code").toUpperCase() === upper,
    );

    return dedupeByKey(combined, (item) => strField(item, "id") || null);
  }

  function helicorderFor(code: string): SnapshotRecord[] {
    const upper = code.trim().toUpperCase();
    const combined = [
      ...listOf(first("/api/v2/volcano/helicorder")),
      ...listOf(first("/api/v2/volcano/helicorder/:scnl/detail")),
    ].filter(
      (item) => strField(item, "volcano_code").toUpperCase() === upper,
    );

    return dedupeByKey(combined, (item) => strField(item, "scnl") || null);
  }

  function helicorderDetail(scnl: string): SnapshotRecord | null {
    const target = scnl.trim();
    const detailItems = listOf(first("/api/v2/volcano/helicorder/:scnl/detail"));
    const direct = detailItems.find((item) => strField(item, "scnl") === target);
    if (direct) return direct;

    const listItems = listOf(first("/api/v2/volcano/helicorder"));
    return listItems.find((item) => strField(item, "scnl") === target) ?? null;
  }

  function groundMovements(): SnapshotRecord[] {
    const combined = [
      ...listOf(first("/api/v2/ground-movement")),
      ...listOf(first("/api/v2/ground-movement/filter")),
      ...listOf(first("/api/v2/ground-movement/latest")),
    ];

    return dedupeByKey(
      combined,
      (item) =>
        strField(item, "id") ||
        strField(item, "crs_id") ||
        strField(item, "uuid") ||
        null,
    );
  }

  function earthquakes(): SnapshotRecord[] {
    const combined = [
      ...listOf(first("/api/v2/earthquake-tsunami")),
      ...listOf(first("/api/v2/earthquake-tsunami/filter")),
      ...listOf(first("/api/v2/earthquake-tsunami/latest")),
    ];

    return dedupeByKey(
      combined,
      (item) => strField(item, "id") || strField(item, "uuid") || null,
    );
  }

  function myLocation(lat: number, lng: number): SnapshotRecord | null {
    const matchesExample =
      Math.abs(lat - SNAPSHOT_MY_LOCATION_COORD.lat) <=
        SNAPSHOT_MY_LOCATION_COORD.tolerance &&
      Math.abs(lng - SNAPSHOT_MY_LOCATION_COORD.lng) <=
        SNAPSHOT_MY_LOCATION_COORD.tolerance;

    if (!matchesExample) {
      return null;
    }

    const body = asRecord(first("/api/public/geohazard/my-location"));
    return asRecord(body?.data) ?? body;
  }

  function mapLayers(): { workspaces: unknown[]; layers: unknown[] } {
    const body = asRecord(first("/api/public/geohazard/map-layer/layers"));
    const data = asRecord(body?.data);
    return {
      workspaces: Array.isArray(data?.workspaces) ? data.workspaces : [],
      layers: Array.isArray(data?.layers) ? data.layers : [],
    };
  }

  return {
    filePath,
    first,
    all,
    volcanoList,
    statusDate,
    varAll,
    varsFor,
    venAll,
    vensFor,
    vonaAll,
    vonasFor,
    visualFor,
    helicorderFor,
    helicorderDetail,
    groundMovements,
    earthquakes,
    myLocation,
    mapLayers,
  };
}

let defaultReader: SnapshotReader | null = null;

export function getPostmanSnapshot(): SnapshotReader {
  if (!defaultReader) {
    defaultReader = createPostmanSnapshotReader();
  }
  return defaultReader;
}

export interface SnapshotFallbackResult<T> {
  data: T;
  sources: SourcesMetadata;
}

/**
 * Helper pembacaan data gunung & rekomendasi dengan fallback otomatis ke
 * Mode Snapshot Lokal apabila MAGMA_APP_ID / MAGMA_SECRET_KEY kosong atau
 * loader live gagal.
 */
export async function withSnapshotFallback<T>(options: {
  liveLoader?: () => Promise<T>;
  snapshotLoader: () => T;
  env?: Record<string, string | undefined>;
  staleSourceName?: string;
}): Promise<SnapshotFallbackResult<T>> {
  const credentialsReady = hasMagmaCredentials(options.env);
  if (!credentialsReady || !options.liveLoader) {
    return {
      data: options.snapshotLoader(),
      sources: buildSources({ mode: "SNAPSHOT LOKAL" }),
    };
  }

  try {
    const data = await options.liveLoader();
    return {
      data,
      sources: buildSources({ mode: "LIVE API" }),
    };
  } catch {
    return {
      data: options.snapshotLoader(),
      sources: buildSources({
        mode: "SNAPSHOT LOKAL",
        stale: true,
        staleSources: options.staleSourceName ? [options.staleSourceName] : [],
      }),
    };
  }
}
