import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { asRecord, type RawRecord } from "./mappers";
import type { SyncDataProvider } from "./sync-worker";

const POSTMAN_FILENAME = "MAGMA - OPEN API v2 (Public).postman_collection.json";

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

export function createPostmanSyncDataProvider(
  customSnapshotPath?: string,
): SyncDataProvider {
  return {
    async fetchVolcanoList() {
      return loadPostmanEndpointList("/api/v2/volcano/list", customSnapshotPath);
    },
    async fetchVarAll() {
      return loadPostmanEndpointList("/api/v2/volcano/var", customSnapshotPath);
    },
    async fetchVenPage1() {
      return loadPostmanEndpointList("/api/v2/volcano/ven", customSnapshotPath);
    },
    async fetchVonaPage1() {
      return loadPostmanEndpointList("/api/v2/volcano/vona", customSnapshotPath);
    },
    async fetchGroundMovement() {
      return loadPostmanEndpointList(
        "/api/v2/ground-movement",
        customSnapshotPath,
      );
    },
    async fetchEarthquake() {
      return loadPostmanEndpointList(
        "/api/v2/earthquake-tsunami",
        customSnapshotPath,
      );
    },
  };
}
