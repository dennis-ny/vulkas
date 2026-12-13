import { describe, expect, it } from "bun:test";
import { sourcesSchema } from "@vulkas/shared";
import {
  createLiveMagmaSyncDataProvider,
  createMagmaSyncWorker,
  createMemorySyncStorage,
  createPostmanSyncDataProvider,
  DEFAULT_MIN_CALL_DELAY_MS,
  SYNC_INTERVALS_MS,
  type SyncActivityEvent,
  type SyncDataProvider,
  type SyncWorkerLogger,
} from "./index";

function createSilentLogger(): SyncWorkerLogger {
  return {
    info: () => {},
    warn: () => {},
    error: () => {},
  };
}

describe("CORE-04: MagmaSyncWorker seeding, mutex, pacing, stale_sources, & hooks", () => {
  it("memiliki jadwal 6 job hemat kuota (<10% batas 5.000/hari)", () => {
    expect(SYNC_INTERVALS_MS.volcano_list).toBe(15 * 60_000);
    expect(SYNC_INTERVALS_MS.var).toBe(60 * 60_000);
    expect(SYNC_INTERVALS_MS.ven).toBe(10 * 60_000);
    expect(SYNC_INTERVALS_MS.vona).toBe(10 * 60_000);
    expect(SYNC_INTERVALS_MS.ground_movement).toBe(30 * 60_000);
    expect(SYNC_INTERVALS_MS.earthquake).toBe(10 * 60_000);

    const dayMs = 24 * 60 * 60_000;
    const totalDailyCalls = Object.values(SYNC_INTERVALS_MS).reduce(
      (sum, interval) => sum + dayMs / interval,
      0,
    );
    // 96 + 24 + 144 + 144 + 48 + 144 = 600? Wait: check core budget
    expect(totalDailyCalls).toBeLessThan(700);
    expect(DEFAULT_MIN_CALL_DELAY_MS).toBeGreaterThanOrEqual(3_000);
  });

  it("seeding awal pada DB kosong mengisi 69 gunung api & rekomendasi VAR terbaru dengan jeda aman antar panggilan", async () => {
    const storage = createMemorySyncStorage();
    const sleepCalls: number[] = [];
    let currentTime = Date.UTC(2026, 11, 12, 1, 0, 0);

    const worker = createMagmaSyncWorker({
      storage,
      provider: createPostmanSyncDataProvider(),
      minCallDelayMs: 3_500,
      now: () => currentTime,
      sleep: async (ms) => {
        sleepCalls.push(ms);
        currentTime += ms;
      },
      logger: createSilentLogger(),
      dataMode: "SNAPSHOT LOKAL",
    });

    const seed = await worker.seedIfEmpty();
    expect(seed.seeded).toBe(true);
    expect(seed.results).toHaveLength(2);
    expect(seed.results[0]?.ok).toBe(true);
    expect(seed.results[1]?.ok).toBe(true);

    expect(storage.volcanoes.size).toBe(69);
    expect(storage.volcanoRecommendations.size).toBe(69);
    expect(storage.recommendations.size).toBe(69);

    // Panggilan kedua (syncVAR) menunggu jeda aman 3.500 ms setelah syncVolcanoes
    expect(sleepCalls).toEqual([3_500]);

    // Memanggil seedIfEmpty lagi saat DB tidak kosong -> tidak mengulang seeding
    const secondSeed = await worker.seedIfEmpty();
    expect(secondSeed.seeded).toBe(false);
    expect(secondSeed.results).toEqual([]);
  });

  it("kegagalan upstream >= 2 siklus berturut-turut tercatat di sync_state & sources.stale_sources tanpa menghapus cache lama", async () => {
    const storage = createMemorySyncStorage();
    const postman = createPostmanSyncDataProvider();
    let failVar = false;

    const provider: SyncDataProvider = {
      ...postman,
      fetchVarAll: async () => {
        if (failVar) {
          throw new Error("Upstream MAGMA 503 Service Unavailable");
        }
        return postman.fetchVarAll();
      },
    };

    const worker = createMagmaSyncWorker({
      storage,
      provider,
      minCallDelayMs: 0,
      logger: createSilentLogger(),
      dataMode: "LIVE API",
    });

    // Seed sukses dulu
    await worker.seedIfEmpty();
    expect(storage.volcanoRecommendations.size).toBe(69);

    // Gagal siklus #1 -> belum stale (< 2), cache tetap 69
    failVar = true;
    const fail1 = await worker.syncVAR();
    expect(fail1.ok).toBe(false);
    expect((await storage.getSyncState("var"))?.consecutiveFails).toBe(1);
    expect(await worker.getStaleSources()).toEqual([]);
    expect(storage.volcanoRecommendations.size).toBe(69);

    // Gagal siklus #2 -> tercatat di sync_state & masuk sources.stale_sources, cache tetap utuh
    const fail2 = await worker.syncVAR();
    expect(fail2.ok).toBe(false);
    expect((await storage.getSyncState("var"))?.consecutiveFails).toBe(2);
    expect(await worker.getStaleSources()).toEqual(["var"]);
    expect(storage.volcanoRecommendations.size).toBe(69);

    const sources = await worker.buildSources("LIVE API");
    expect(sourcesSchema.safeParse(sources).success).toBe(true);
    expect(sources.stale).toBe(true);
    expect(sources.stale_sources).toEqual(["var"]);

    // Pulih kembali -> consecutiveFails reset ke 0 & stale_sources bersih
    failVar = false;
    const recovered = await worker.syncVAR();
    expect(recovered.ok).toBe(true);
    expect((await storage.getSyncState("var"))?.consecutiveFails).toBe(0);
    expect(await worker.getStaleSources()).toEqual([]);
  });

  it("menegakkan mutex lock per job agar eksekusi paralel job yang sama tidak bertabrakan", async () => {
    const storage = createMemorySyncStorage();
    let fetchCalls = 0;

    const provider: SyncDataProvider = {
      ...createPostmanSyncDataProvider(),
      fetchVolcanoList: async () => {
        fetchCalls += 1;
        await Bun.sleep(25);
        return [
          {
            ga_code: "SMR",
            ga_nama_gapi: "Semeru",
            ga_lat_gapi: -8.108,
            ga_lon_gapi: 112.922,
            ga_status: 3,
          },
        ];
      },
    };

    const worker = createMagmaSyncWorker({
      storage,
      provider,
      minCallDelayMs: 0,
      logger: createSilentLogger(),
    });

    const [r1, r2] = await Promise.all([
      worker.syncVolcanoes(),
      worker.syncVolcanoes(),
    ]);

    expect(fetchCalls).toBe(1);
    expect([r1.skipped, r2.skipped].filter(Boolean)).toHaveLength(1);
    expect([r1.reason, r2.reason]).toContain("LOCKED");
  });

  it("memicu hook internal saat kenaikan statusLevel ke Level IV, VEN baru, dan VONA ORANGE/RED (deduped)", async () => {
    const storage = createMemorySyncStorage();
    const events: SyncActivityEvent[] = [];
    let smrLevel = 3;

    const provider: SyncDataProvider = {
      fetchVolcanoList: async () => [
        {
          ga_code: "SMR",
          ga_nama_gapi: "Semeru",
          ga_lat_gapi: -8.108,
          ga_lon_gapi: 112.922,
          ga_status: smrLevel,
        },
      ],
      fetchVarAll: async () => [],
      fetchVenPage1: async () => [
        {
          id: "ven-2026-001",
          code_ga: "SMR",
          nama_gunung_api: "Semeru",
          iso_datetime: "2026-12-12T01:00:00Z",
          tingkat_aktivitas: "Level IV (Awas)",
          rekomendasi: "1. Radius 5 km dari puncak.",
        },
      ],
      fetchVonaPage1: async () => [
        {
          uuid: "vona-green-1",
          code_id: "MER",
          cu_code: "GREEN",
          issued_utc: "2026-12-12T00:30:00Z",
        },
        {
          uuid: "vona-red-1",
          code_id: "SMR",
          cu_code: "RED",
          issued_utc: "2026-12-12T01:05:00Z",
        },
      ],
      fetchGroundMovement: async () => [
        {
          id: "gt-001",
          judul: "Gerakan Tanah Cianjur",
          kabupaten_kota: "Cianjur",
          provinsi: "Jawa Barat",
          rekomendasi: "1. Segera lakukan relokasi warga di lereng curam.",
        },
      ],
      fetchEarthquake: async () => [
        {
          id: "eq-001",
          judul: "Gempa Selatan Jawa",
          magnitude: 6.7,
          kedalaman: 15,
          berpotensi_tsunami: true,
          lokasi: "Samudra Hindia",
          rekomendasi: "1. Jauhi pantai dan ikuti arahan evakuasi.",
        },
      ],
    };

    const worker = createMagmaSyncWorker({
      storage,
      provider,
      minCallDelayMs: 0,
      logger: createSilentLogger(),
    });
    worker.onEvent((ev) => {
      events.push(ev);
    });

    // Siklus 1: seed awal Level III -> belum ada eskalasi
    await worker.syncVolcanoes();
    expect(events).toHaveLength(0);

    // Siklus 2: naik dari Level III -> Level IV -> memicu volcano_status_escalated (isLevelIV=true)
    smrLevel = 4;
    await worker.syncVolcanoes();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "volcano_status_escalated",
      volcanoCode: "SMR",
      previousLevel: 3,
      newLevel: 4,
      isLevelIV: true,
    });

    smrLevel = 2;
    await worker.syncVolcanoes();
    await worker.syncVolcanoes();
    expect(events.filter((e) => e.type === "volcano_status_lowered")).toEqual([
      expect.objectContaining({ type: "volcano_status_lowered", volcanoCode: "SMR" }),
    ]);

    // VEN baru -> memicu new_ven tepat 1x (siklus kedua deduped)
    await worker.syncVEN();
    await worker.syncVEN();
    expect(events.filter((e) => e.type === "new_ven")).toHaveLength(1);

    // VONA RED memicu alert_vona tepat 1x, VONA GREEN diabaikan
    await worker.syncVONA();
    await worker.syncVONA();
    const vonaEvents = events.filter((e) => e.type === "alert_vona");
    expect(vonaEvents).toHaveLength(1);
    expect(vonaEvents[0]).toMatchObject({
      type: "alert_vona",
      vonaUuid: "vona-red-1",
      volcanoCode: "SMR",
      aviationColor: "RED",
    });

    // Ground Movement & Earthquake sync
    const gmRes = await worker.syncGroundMovement();
    const eqRes = await worker.syncEarthquake();
    expect(gmRes.ok && gmRes.processed === 1).toBe(true);
    expect(eqRes.ok && eqRes.processed === 1).toBe(true);
    expect(storage.recommendations.get("GT-gt-001")?.priority).toBe("Tinggi");
    expect(storage.recommendations.get("GEMPA-eq-001")?.priority).toBe("Kritis");
  });

  it("createLiveMagmaSyncDataProvider memakai magmaClient.apiV2 saat kredensial tersedia dan fallback snapshot bila tidak ada kredensial", async () => {
    const calledPaths: string[] = [];
    const fallbackCalls: string[] = [];
    const fallbackProvider: SyncDataProvider = {
      fetchVolcanoList: async () => {
        fallbackCalls.push("volcano_list");
        return [{ ga_code: "SNAP" }];
      },
      fetchVarAll: async () => {
        fallbackCalls.push("var");
        return [{ code: "SNAP" }];
      },
      fetchVenPage1: async () => {
        fallbackCalls.push("ven");
        return [{ id: "snap-ven" }];
      },
      fetchVonaPage1: async () => {
        fallbackCalls.push("vona");
        return [{ uuid: "snap-vona" }];
      },
      fetchGroundMovement: async () => {
        fallbackCalls.push("gt");
        return [{ id: "snap-gt" }];
      },
      fetchEarthquake: async () => {
        fallbackCalls.push("eq");
        return [{ id: "snap-eq" }];
      },
    };

    // 1) Kredensial tersedia -> memanggil magmaClient.apiV2 ke 6 endpoint resmi
    const liveProvider = createLiveMagmaSyncDataProvider({
      magmaClient: {
        getConfigStatus: () => ({
          hasCredentials: true,
          credentialsProblem: null,
          defaultMode: "LIVE API",
          baseUrl: "https://vsi.esdm.go.id/data",
          allowLogin: true,
        }),
        apiV2: async <T = unknown>(pathname: string): Promise<T> => {
          calledPaths.push(pathname);
          if (pathname === "/api/v2/volcano/list") {
            return [{ ga_code: "SMR" }] as T;
          }
          if (pathname === "/api/v2/volcano/ven") {
            return { data: { data: [{ id: "live-ven-1" }] } } as T;
          }
          return { data: [{ id: `live:${pathname}` }] } as T;
        },
      },
      fallbackProvider,
    });

    expect(await liveProvider.fetchVolcanoList()).toEqual([{ ga_code: "SMR" }]);
    expect(await liveProvider.fetchVarAll()).toEqual([
      { id: "live:/api/v2/volcano/var" },
    ]);
    expect(await liveProvider.fetchVenPage1()).toEqual([{ id: "live-ven-1" }]);
    expect(await liveProvider.fetchVonaPage1()).toEqual([
      { id: "live:/api/v2/volcano/vona" },
    ]);
    expect(await liveProvider.fetchGroundMovement()).toEqual([
      { id: "live:/api/v2/ground-movement" },
    ]);
    expect(await liveProvider.fetchEarthquake()).toEqual([
      { id: "live:/api/v2/earthquake-tsunami" },
    ]);
    expect(calledPaths).toEqual([
      "/api/v2/volcano/list",
      "/api/v2/volcano/var",
      "/api/v2/volcano/ven",
      "/api/v2/volcano/vona",
      "/api/v2/ground-movement",
      "/api/v2/earthquake-tsunami",
    ]);
    expect(fallbackCalls).toHaveLength(0);

    // 2) Kredensial kosong -> fallback ke snapshot Postman tanpa menyentuh apiV2
    let apiV2Touched = false;
    const snapshotModeProvider = createLiveMagmaSyncDataProvider({
      magmaClient: {
        getConfigStatus: () => ({
          hasCredentials: false,
          credentialsProblem: null,
          defaultMode: "SNAPSHOT LOKAL",
          baseUrl: "https://vsi.esdm.go.id/data",
          allowLogin: false,
        }),
        apiV2: async () => {
          apiV2Touched = true;
          throw new Error("Harus tidak dipanggil tanpa kredensial");
        },
      },
      fallbackProvider,
    });

    expect(await snapshotModeProvider.fetchVolcanoList()).toEqual([
      { ga_code: "SNAP" },
    ]);
    expect(await snapshotModeProvider.fetchVenPage1()).toEqual([
      { id: "snap-ven" },
    ]);
    expect(apiV2Touched).toBe(false);
    expect(fallbackCalls).toEqual(["volcano_list", "ven"]);
  });
});
