import { createLiveRecommendationFilter } from "../pic/live-recommendations";
import { createPostmanSyncDataProvider } from "./postman";
import { expect, it } from "bun:test";
import { createLiveSyncDataProvider } from "./live-provider";
import { createMagmaSyncWorker } from "./sync-worker";
import { createMemorySyncStorage } from "./storage";
import type { QueryParams } from "../magma";

it("sinkronisasi awal memperbarui VAR yang sudah ada dan mempertahankan cache saat upstream gagal", async () => {
  const storage = createMemorySyncStorage();
  const paths: string[] = [];
  let revision = 1;
  const provider = createLiveSyncDataProvider({
    async apiV2<T>(path: string, query?: QueryParams): Promise<T> {
      paths.push(path);
      if (path.endsWith("/var")) {
        if (revision === 3) throw new Error("timeout");
        if (revision === 4) return { data: [{}] } as T;
        return [{
          gunung_api: { code: "SMR" },
          laporan_terakhir: {
            noticenumber: String(revision),
            rekomendasi: `Rekomendasi uji ${revision}`,
          },
        }] as T;
      }
      if (path.endsWith("/list")) return [{ ga_code: "SMR", ga_nama_gapi: "Semeru", ga_status: 2, ga_lat_gapi: -8, ga_lon_gapi: 112 }] as T;
      if (/\/(ven|vona)$/.test(path)) expect(query).toEqual({ page: 1 });
      return { data: { data: [] } } as T;
    },
  });
  const worker = createMagmaSyncWorker({
    storage, provider, minCallDelayMs: 0,
    logger: { info() {}, warn() {}, error() {} },
  });
  await worker.syncVAR();
  revision++;
  paths.length = 0;
  try {
    await worker.startSync();
    expect(paths).toEqual([
      "/api/v2/volcano/list", "/api/v2/volcano/var", "/api/v2/volcano/ven",
      "/api/v2/ground-movement", "/api/v2/earthquake-tsunami", "/api/v2/volcano/vona",
    ]);
    expect(storage.recommendations.get("VAR-SMR")?.sourceRef).toBe("2");
    revision++;
    expect((await worker.syncVAR()).ok).toBe(false);
    revision++;
    expect((await worker.syncVAR()).ok).toBe(false);
    expect(await worker.getStaleSources()).toContain("var");
    expect(storage.recommendations.get("VAR-SMR")?.sourceRef).toBe("2");
  } finally {
    worker.stop();
  }
});

it("menolak payload error walau status HTTP sukses", async () => {
  const provider = createLiveSyncDataProvider({
    async apiV2<T>() { return { message: "error" } as T; },
  });
  await expect(provider.fetchVarAll()).rejects.toThrow("Format respons");
});

it("PIC memilih MAGMA, memakai JSON saat kosong atau gagal, lalu kembali ke MAGMA", async () => {
  const storage = createMemorySyncStorage();
  const visibility = createLiveRecommendationFilter();
  const snapshot = createPostmanSyncDataProvider();
  const calls: string[] = [];
  let state = "empty";
  const worker = createMagmaSyncWorker({
    storage, visibility, minCallDelayMs: 0, dataMode: "LIVE API",
    logger: { info() {}, warn() {}, error() {} },
    provider: {
      ...snapshot,
      async fetchVarAll() {
        calls.push("live");
        if (state === "empty") return [];
        if (state === "error") throw new Error("timeout");
        return [{
          gunung_api: { code: "SMR" },
          laporan_terakhir: { noticenumber: "live-1", rekomendasi: "Uji MAGMA" },
        }];
      },
    },
    fallbackProvider: {
      ...snapshot,
      async fetchVarAll() {
        calls.push("json");
        return snapshot.fetchVarAll();
      },
    },
  });
  expect((await worker.syncVAR()).ok).toBe(false);
  expect(storage.recommendations.size).toBe(69);
  expect(storage.volcanoRecommendations.size).toBe(0);
  expect((await worker.buildSources()).mode).toBe("SNAPSHOT LOKAL");
  expect((await storage.getSyncState("var"))?.lastSuccessAt).toBeNull();
  state = "live";
  expect((await worker.syncVAR()).ok).toBe(true);
  expect((await worker.buildSources()).mode).toBe("LIVE API");
  expect(storage.recommendations.get("VAR-SMR")?.sourceRef).toBe("live-1");
  state = "error";
  await worker.syncVAR();
  expect(visibility.usingSnapshot).toBe(true);
  expect(storage.recommendations.get("VAR-SMR")?.sourceRef).toBe("live-1");
  expect(calls).toEqual(["live", "json", "live", "live", "json"]);
});
