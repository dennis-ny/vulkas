import { createECDH, randomBytes } from "node:crypto";
import { describe, expect, it } from "bun:test";
import { sourcesSchema } from "@vulkas/shared";
import { Hono } from "hono";
import {
  generateRequestDetails,
  generateVAPIDKeys,
  WebPushError,
  type PushSubscription,
  type RequestOptions,
} from "web-push";
import { csrfOriginGuard, securityHeaders } from "../middleware";
import {
  createCitizenRoutes,
  createMemoryCitizenStore,
  createPrismaCitizenStore,
  type VolcanoCacheRecord,
} from "../routes/citizen";
import {
  createOperatorAuthRoutes,
  createOperatorDrillsRoutes,
  createMemoryOperatorAuthStore,
  createMemoryOperatorRadarStore,
  hashOperatorPassword,
} from "../routes/operator";
import { createMagmaSyncWorker } from "../worker/sync-worker";
import type { SyncStorage } from "../worker/storage";
import {
  attachEmergencyPushToSyncWorker,
  createDrillEmergencyPushHandler,
  createEmergencyPushSender,
  FCM_ENDPOINT_PREFIX,
  readFcmConfigFromEnv,
  readVapidConfigFromEnv,
  type EmergencyPushPayload,
  type FcmConfig,
  type VapidConfig,
} from "./index";

const TEST_ORIGIN = "http://localhost:4321";

function extractCookiePair(res: Response, name: string): string {
  const cookies = res.headers.getSetCookie();
  const match = cookies.find((c) => c.startsWith(`${name}=`));
  if (!match) {
    throw new Error(`Cookie ${name} tidak ditemukan di Set-Cookie`);
  }
  return match.split(";")[0]!;
}

function generateBrowserPushKeys(): { p256dh: string; auth: string } {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    p256dh: ecdh.getPublicKey(undefined, "uncompressed").toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
  };
}

function createVolcanoFixture(
  code: string,
  name: string,
  lat: number,
  lng: number,
  statusLevel = 3,
): VolcanoCacheRecord {
  const labels: Record<number, string> = {
    1: "Level I (Normal)",
    2: "Level II (Waspada)",
    3: "Level III (Siaga)",
    4: "Level IV (Awas)",
  };
  return {
    code,
    name,
    nameNorm: name.toLowerCase(),
    lat,
    lng,
    statusLevel,
    statusLabel: labels[statusLevel] ?? `Level ${statusLevel}`,
    statusSince: new Date("2026-07-15T00:00:00Z"),
    fetchedAt: new Date("2026-12-12T00:00:00Z"),
    latestRecommendation: {
      source: "VAR",
      sourceRef: "202612120000",
      publishedAt: new Date("2026-12-12T00:00:00Z"),
      recommendation:
        "1. Sektor tenggara 13 km. 2. Radius 5 km dari kawah/puncak.",
      extracted: {
        main_radius_km: 5,
        zones: [
          { type: "circle", radius_km: 5 },
          {
            type: "sector",
            radius_km: 13,
            directions: ["tenggara"],
            arcs: [{ from: 112.5, to: 157.5 }],
            along: "Besuk Kobokan (aliran lava & awan panas)",
          },
        ],
      },
      extractionStatus: "heuristic",
    },
  };
}

describe("RADAR-04: VAPID config, /api/citizen/push-key, & /api/citizen/push-subscribe", () => {
  it("readVapidConfigFromEnv mengembalikan null (no-op) jika VAPID_* belum diisi", () => {
    expect(readVapidConfigFromEnv({})).toBeNull();
    expect(
      readVapidConfigFromEnv({
        VAPID_SUBJECT: "mailto:tim@example.id",
        VAPID_PUBLIC_KEY: "",
        VAPID_PRIVATE_KEY: "",
      }),
    ).toBeNull();
    expect(
      readVapidConfigFromEnv({
        VAPID_SUBJECT: "",
        VAPID_PUBLIC_KEY: "pub",
        VAPID_PRIVATE_KEY: "priv",
      }),
    ).toBeNull();

    const keys = generateVAPIDKeys();
    const cfg = readVapidConfigFromEnv({
      VAPID_SUBJECT: "mailto:tim@example.id",
      VAPID_PUBLIC_KEY: keys.publicKey,
      VAPID_PRIVATE_KEY: keys.privateKey,
    });
    expect(cfg).toEqual({
      subject: "mailto:tim@example.id",
      publicKey: keys.publicKey,
      privateKey: keys.privateKey,
    });
  });

  it("GET /push-key dan POST/DELETE /push-subscribe menegakkan CSRF, sesi, validasi, dan tidak membocorkan private key", async () => {
    const keys = generateVAPIDKeys();
    const vapidConfig: VapidConfig = {
      subject: "mailto:tim@example.id",
      publicKey: keys.publicKey,
      privateKey: keys.privateKey,
    };

    const store = createMemoryCitizenStore({
      volcanoes: [createVolcanoFixture("SMR", "Semeru", -8.108, 112.922, 3)],
    });

    let activeVapid: VapidConfig | null = null;
    const app = new Hono();
    app.use("*", securityHeaders());
    app.use("/api/*", csrfOriginGuard({ appOrigin: TEST_ORIGIN }));
    app.route(
      "/api/citizen",
      createCitizenRoutes({
        store,
        isProd: false,
        vapidConfig: () => activeVapid,
      }),
    );

    // 1) Saat VAPID belum diisi -> enabled: false, public_key: null
    const disabledKeyRes = await app.request("/api/citizen/push-key");
    expect(disabledKeyRes.status).toBe(200);
    expect(await disabledKeyRes.json()).toEqual({
      enabled: false,
      public_key: null,
    });

    // 2) Saat VAPID terisi -> public_key dikembalikan tanpa privateKey/subject
    activeVapid = vapidConfig;
    const enabledKeyRes = await app.request("/api/citizen/push-key");
    expect(enabledKeyRes.status).toBe(200);
    const keyText = await enabledKeyRes.text();
    expect(keyText).not.toContain(keys.privateKey);
    expect(keyText).not.toContain("mailto:");
    expect(JSON.parse(keyText)).toEqual({
      enabled: true,
      public_key: keys.publicKey,
    });

    // 3) POST /push-subscribe tanpa Origin -> 403
    const browserKeys = generateBrowserPushKeys();
    const noOriginRes = await app.request("/api/citizen/push-subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: "https://push.example.test/sub/1",
        keys: browserKeys,
      }),
    });
    expect(noOriginRes.status).toBe(403);

    // 4) POST /push-subscribe tanpa cookie sesi -> 401
    const unauthRes = await app.request("/api/citizen/push-subscribe", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: "https://push.example.test/sub/1",
        keys: browserKeys,
      }),
    });
    expect(unauthRes.status).toBe(401);

    // 5) Daftar profil warga untuk mendapat cookie sesi
    const profileRes = await app.request("/api/citizen/profile", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ consent: true, vulnerability: "general" }),
    });
    expect(profileRes.status).toBe(201);
    const cookie = extractCookiePair(profileRes, "dev_citizen");

    // 6) Endpoint non-HTTPS ditolak 400
    const httpEndpointRes = await app.request("/api/citizen/push-subscribe", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        endpoint: "http://insecure.example.test/sub/1",
        keys: browserKeys,
      }),
    });
    expect(httpEndpointRes.status).toBe(400);

    // 7) Subscribe sah (termasuk field expirationTime: null dari PushSubscription.toJSON()) -> 200
    const subRes = await app.request("/api/citizen/push-subscribe", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        endpoint: "https://push.example.test/sub/semeru-1",
        expirationTime: null,
        keys: browserKeys,
      }),
    });
    expect(subRes.status).toBe(200);
    const subJson = (await subRes.json()) as {
      subscribed: boolean;
      vapid_enabled: boolean;
      device: { push_subscribed: boolean };
      sources: unknown;
    };
    expect(subJson.subscribed).toBe(true);
    expect(subJson.vapid_enabled).toBe(true);
    expect(subJson.device.push_subscribed).toBe(true);
    expect(sourcesSchema.safeParse(subJson.sources).success).toBe(true);

    // 8) DELETE /push-subscribe menghapus langganan tanpa menghapus perangkat
    const unsubRes = await app.request("/api/citizen/push-subscribe", {
      method: "DELETE",
      headers: { Origin: TEST_ORIGIN, Cookie: cookie },
    });
    expect(unsubRes.status).toBe(200);
    expect(store.devices.size).toBe(1);
    const onlyDevice = Array.from(store.devices.values())[0]!;
    expect(onlyDevice.pushEndpoint).toBeNull();
    expect(onlyDevice.pushP256dh).toBeNull();
    expect(onlyDevice.pushAuth).toBeNull();
  });
});

describe("RADAR-04: Pengirim Web Push asinkron, Drill Level IV, cleanup 404/410, & no-op", () => {
  it("berjalan aman (no-op) saat variabel VAPID_* belum diisi", async () => {
    const store = createMemoryCitizenStore();
    let transportCalls = 0;

    const sender = createEmergencyPushSender({
      store,
      vapidConfig: () => null,
      transport: {
        async sendNotification() {
          transportCalls += 1;
        },
      },
    });

    expect(sender.isConfigured()).toBe(false);
    expect(sender.getPublicKey()).toBeNull();

    const result = await sender.sendEmergencyAlert({
      volcanoCode: "SMR",
      volcanoName: "Semeru",
      officialStatusLevel: 3,
      isDrill: true,
      incidentRef: "DRILL-noop",
      drillId: "noop",
    });

    expect(result.ok).toBe(true);
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe("VAPID_NOT_CONFIGURED");
    expect(result.sent).toBe(0);
    expect(transportCalls).toBe(0);
  });

  it("perangkat berlangganan di kawasan gunung sasaran menerima payload requireInteraction:true & [SIMULASI LATIHAN] saat Drill Level IV dipicu, kompatibel RFC 8030 web-push", async () => {
    const keys = generateVAPIDKeys();
    const vapidConfig: VapidConfig = {
      subject: "mailto:tim@example.id",
      publicKey: keys.publicKey,
      privateKey: keys.privateKey,
    };

    const store = createMemoryCitizenStore({
      volcanoes: [
        createVolcanoFixture("SMR", "Semeru", -8.108, 112.922, 3),
        createVolcanoFixture("MER", "Merapi", -7.541, 110.446, 3),
      ],
    });

    const app = new Hono();
    app.use("*", securityHeaders());
    app.use("/api/*", csrfOriginGuard({ appOrigin: TEST_ORIGIN }));
    app.route(
      "/api/citizen",
      createCitizenRoutes({
        store,
        isProd: false,
        vapidConfig,
      }),
    );

    async function registerCitizenWithPush(
      lat: number,
      lng: number,
      endpoint: string,
    ) {
      const pRes = await app.request("/api/citizen/profile", {
        method: "POST",
        headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify({ consent: true, vulnerability: "elderly" }),
      });
      const cookie = extractCookiePair(pRes, "dev_citizen");

      const lRes = await app.request("/api/citizen/location", {
        method: "POST",
        headers: {
          Origin: TEST_ORIGIN,
          Cookie: cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ lat, lng, accuracy_m: 12 }),
      });
      expect(lRes.status).toBe(200);

      const sRes = await app.request("/api/citizen/push-subscribe", {
        method: "POST",
        headers: {
          Origin: TEST_ORIGIN,
          Cookie: cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          endpoint,
          expirationTime: null,
          keys: generateBrowserPushKeys(),
        }),
      });
      expect(sRes.status).toBe(200);
    }

    // Warga 1 di dalam radius 5 km (-8.14, 112.95 ≈ 4.7 km);
    // Warga 2 di sektor tenggara 13 km Besuk Kobokan (-8.15, 112.96 ≈ 6.3 km, di luar radius 5 km tapi masuk sektor lava/awan panas);
    // Warga 3 di barat 13.4 km (< 40 km, tetapi DI LUAR radius 5 km & sektor tenggara -> TIDAK boleh dapat notif);
    // Warga 4 di Merapi (bukan target).
    await registerCitizenWithPush(
      -8.14,
      112.95,
      "https://push.example.test/smr-1",
    );
    await registerCitizenWithPush(
      -8.15,
      112.96,
      "https://push.example.test/smr-2",
    );
    await registerCitizenWithPush(
      -8.10,
      112.80,
      "https://push.example.test/smr-outside-zone",
    );
    await registerCitizenWithPush(
      -7.55,
      110.45,
      "https://push.example.test/mer-1",
    );

    const deliveries: Array<{
      endpoint: string;
      payload: EmergencyPushPayload;
      authorizationHeader: string;
      encryptedBodyLength: number;
    }> = [];

    const sender = createEmergencyPushSender({
      store,
      vapidConfig,
      transport: {
        async sendNotification(
          subscription: PushSubscription,
          payload: string,
          reqOptions: RequestOptions,
        ) {
          // Verifikasi enkripsi payload & header VAPID sungguhan memakai library web-push
          const details = generateRequestDetails(
            subscription,
            payload,
            reqOptions,
          );
          deliveries.push({
            endpoint: details.endpoint,
            payload: JSON.parse(payload) as EmergencyPushPayload,
            authorizationHeader: details.headers.Authorization ?? "",
            encryptedBodyLength: details.body?.byteLength ?? 0,
          });
          return { statusCode: 201, body: "", headers: {} };
        },
      },
    });

    const expiresAt = new Date("2026-12-12T04:10:00Z");
    const dispatch = await sender.sendEmergencyAlert({
      volcanoCode: "SMR",
      volcanoName: "Semeru",
      officialStatusLevel: 3,
      officialStatusLabel: "Level III (Siaga)",
      isDrill: true,
      incidentRef: "DRILL-drill-42",
      drillId: "drill-42",
      drillExpiresAt: expiresAt,
    });

    expect(dispatch.ok).toBe(true);
    expect(dispatch.skipped).toBe(false);
    expect(dispatch.total).toBe(2);
    expect(dispatch.sent).toBe(2);
    expect(dispatch.cleanedUp).toBe(0);
    expect(dispatch.failed).toBe(0);

    // Hanya perangkat kawasan SMR yang menerima; perangkat MER tidak menerima
    const endpoints = deliveries.map((d) => d.endpoint).sort();
    expect(endpoints).toEqual([
      "https://push.example.test/smr-1",
      "https://push.example.test/smr-2",
    ]);

    for (const item of deliveries) {
      expect(item.authorizationHeader).toContain("vapid t=");
      expect(item.encryptedBodyLength).toBeGreaterThan(0);
      expect(item.payload.requireInteraction).toBe(true);
      expect(item.payload.title).toContain("[SIMULASI LATIHAN]");
      expect(item.payload.body).toContain("[SIMULASI LATIHAN]");
      expect(item.payload.body).toContain("BUKAN KEJADIAN NYATA");
      expect(item.payload.data.is_drill).toBe(true);
      expect(item.payload.data.drill_id).toBe("drill-42");
      expect(item.payload.data.official_status_level).toBe(3);
      expect(item.payload.data.official_status_label).toBe("Level III (Siaga)");
      expect(item.payload.data.attribution).toContain("MAGMA Indonesia, PVMBG");
    }
  });

  it("otomatis membersihkan subscription kedaluwarsa (404 dan 410) dan mempertahankan yang valid/transient error", async () => {
    const keys = generateVAPIDKeys();
    const store = createMemoryCitizenStore();
    const nowDate = new Date("2026-12-12T04:00:00Z");

    async function addSubscriber(tag: string, endpoint: string) {
      const dev = await store.createDevice({
        sessionTokenHash: randomBytes(32),
        publicTag: tag,
        vulnerability: "general",
        consentGivenAt: nowDate,
        now: nowDate,
      });
      await store.updateDeviceLocation(dev.id, {
        nearestVolcanoCode: "SMR",
        lat: -8.14,
        lng: 112.95,
        accuracyM: 10,
        distanceKm: 4.7,
        bearingDeg: 135,
        sectorName: "tenggara",
        insidePrimaryZone: true,
        inSectorWarning: true,
        gridKey: "-8.140,112.950",
        locationUpdatedAt: nowDate,
        lastSeenAt: nowDate,
      });
      await store.savePushSubscription(
        dev.id,
        { endpoint, ...generateBrowserPushKeys() },
        nowDate,
      );
      return dev.id;
    }

    const okId = await addSubscriber("OK01", "https://push.example.test/ok");
    const goneId = await addSubscriber(
      "GN10",
      "https://push.example.test/gone-410",
    );
    const notFoundId = await addSubscriber(
      "NF04",
      "https://push.example.test/notfound-404",
    );
    const tempFailId = await addSubscriber(
      "FL05",
      "https://push.example.test/err-500",
    );

    const warnings: string[] = [];
    const sender = createEmergencyPushSender({
      store,
      vapidConfig: {
        subject: "mailto:tim@example.id",
        publicKey: keys.publicKey,
        privateKey: keys.privateKey,
      },
      logger: {
        warn: (m) => warnings.push(m),
        error: (m) => warnings.push(m),
      },
      transport: {
        async sendNotification(sub) {
          if (sub.endpoint.endsWith("gone-410")) {
            throw new WebPushError("Gone", 410, {}, "Gone", sub.endpoint);
          }
          if (sub.endpoint.endsWith("notfound-404")) {
            throw new WebPushError(
              "Not Found",
              404,
              {},
              "Not Found",
              sub.endpoint,
            );
          }
          if (sub.endpoint.endsWith("err-500")) {
            throw new WebPushError(
              "Internal Server Error",
              500,
              {},
              "Error",
              sub.endpoint,
            );
          }
          return { statusCode: 201, body: "", headers: {} };
        },
      },
    });

    const result = await sender.sendEmergencyAlert({
      volcanoCode: "SMR",
      volcanoName: "Semeru",
      officialStatusLevel: 4,
      isDrill: false,
      incidentRef: "LIVE-L4-SMR-2026-12-12",
    });

    expect(result.total).toBe(4);
    expect(result.sent).toBe(1);
    expect(result.cleanedUp).toBe(2);
    expect(result.failed).toBe(1);
    expect(warnings).toHaveLength(1);

    expect(store.devices.get(okId)?.pushEndpoint).toBe(
      "https://push.example.test/ok",
    );
    expect(store.devices.get(goneId)?.pushEndpoint).toBeNull();
    expect(store.devices.get(goneId)?.pushP256dh).toBeNull();
    expect(store.devices.get(goneId)?.pushAuth).toBeNull();
    expect(store.devices.get(notFoundId)?.pushEndpoint).toBeNull();
    expect(store.devices.get(tempFailId)?.pushEndpoint).toBe(
      "https://push.example.test/err-500",
    );
  });

  it("hook attachEmergencyPushToSyncWorker memicu Web Push Level IV otomatis saat gunung naik ke Level IV (dan tidak pada Level II)", async () => {
    const keys = generateVAPIDKeys();
    const store = createMemoryCitizenStore();
    const nowDate = new Date("2026-12-12T04:00:00Z");

    const dev = await store.createDevice({
      sessionTokenHash: randomBytes(32),
      publicTag: "SMR9",
      vulnerability: "general",
      consentGivenAt: nowDate,
      now: nowDate,
    });
    await store.updateDeviceLocation(dev.id, {
      nearestVolcanoCode: "SMR",
      lat: -8.14,
      lng: 112.95,
      accuracyM: 10,
      distanceKm: 4.7,
      bearingDeg: 135,
      sectorName: "tenggara",
      insidePrimaryZone: true,
      inSectorWarning: true,
      gridKey: "-8.140,112.950",
      locationUpdatedAt: nowDate,
      lastSeenAt: nowDate,
    });
    await store.savePushSubscription(
      dev.id,
      {
        endpoint: "https://push.example.test/smr-l4",
        ...generateBrowserPushKeys(),
      },
      nowDate,
    );

    const sentPayloads: EmergencyPushPayload[] = [];
    const sender = createEmergencyPushSender({
      store,
      vapidConfig: {
        subject: "mailto:tim@example.id",
        publicKey: keys.publicKey,
        privateKey: keys.privateKey,
      },
      transport: {
        async sendNotification(_sub, payload) {
          sentPayloads.push(JSON.parse(payload) as EmergencyPushPayload);
          return { statusCode: 201, body: "", headers: {} };
        },
      },
    });

    const syncStorage: SyncStorage = {
      async getSyncState() {
        return null;
      },
      async listSyncStates() {
        return [];
      },
      async saveSyncState() {},
      async countVolcanoes() {
        return 2;
      },
      async getVolcanoLevels() {
        return new Map([
          ["SMR", 3],
          ["BRO", 1],
        ]);
      },
      async upsertVolcano() {},
      async getVolcanoRecommendationRef() {
        return null;
      },
      async upsertVolcanoRecommendation() {},
      async upsertRecommendation() {},
      async hasSeenEvent() {
        return false;
      },
      async markEventSeen() {},
    };

    const worker = createMagmaSyncWorker({
      storage: syncStorage,
      minCallDelayMs: 0,
      provider: {
        async fetchVolcanoList() {
          return [
            {
              ga_code: "SMR",
              ga_nama_gapi: "Semeru",
              ga_status: 4,
              ga_lat_gapi: -8.108,
              ga_lon_gapi: 112.922,
            },
            {
              ga_code: "BRO",
              ga_nama_gapi: "Bromo",
              ga_status: 2,
              ga_lat_gapi: -7.942,
              ga_lon_gapi: 112.95,
            },
          ];
        },
        async fetchVarAll() {
          return [];
        },
        async fetchVenPage1() {
          return [];
        },
        async fetchVonaPage1() {
          return [];
        },
        async fetchGroundMovement() {
          return [];
        },
        async fetchEarthquake() {
          return [];
        },
      },
    });

    attachEmergencyPushToSyncWorker(worker, sender);
    const jobRes = await worker.syncVolcanoes();
    expect(jobRes.ok).toBe(true);
    expect(jobRes.eventsEmitted).toBe(2);

    // Hanya kenaikan ke Level IV (SMR) yang mengirim push; kenaikan ke Level II (BRO) tidak
    expect(sentPayloads).toHaveLength(1);
    expect(sentPayloads[0]!.requireInteraction).toBe(true);
    expect(sentPayloads[0]!.data.is_drill).toBe(false);
    expect(sentPayloads[0]!.data.volcano_code).toBe("SMR");
    expect(sentPayloads[0]!.data.official_status_level).toBe(4);
    expect(sentPayloads[0]!.title).not.toContain("[SIMULASI LATIHAN]");
  });

  it("hook attachEmergencyPushToSyncWorker memicu notif letusan (new_ven) segar hanya ke warga di zona, dan mengabaikan VEN lama (> 30 mnt)", async () => {
    const keys = generateVAPIDKeys();
    const store = createMemoryCitizenStore({
      volcanoes: [createVolcanoFixture("SMR", "Semeru", -8.108, 112.922, 3)],
    });
    const nowMs = Date.UTC(2026, 11, 13, 12, 0, 0);
    const nowDate = new Date(nowMs);

    // Perangkat di dalam sektor bahaya -> dapat notif letusan segar
    const devInside = await store.createDevice({
      sessionTokenHash: randomBytes(32),
      publicTag: "IN01",
      vulnerability: "general",
      consentGivenAt: nowDate,
      now: nowDate,
    });
    await store.updateDeviceLocation(devInside.id, {
      nearestVolcanoCode: "SMR",
      lat: -8.16,
      lng: 112.97,
      accuracyM: 10,
      distanceKm: 7.8,
      bearingDeg: 135,
      sectorName: "tenggara",
      insidePrimaryZone: false,
      inSectorWarning: true,
      gridKey: "-8.160,112.970",
      locationUpdatedAt: nowDate,
      lastSeenAt: nowDate,
    });
    await store.savePushSubscription(
      devInside.id,
      { endpoint: "https://push.example.test/smr-sector", ...generateBrowserPushKeys() },
      nowDate,
    );

    // Perangkat dekat Semeru (15 km barat), DI LUAR radius & sektor -> TIDAK dapat notif
    const devOutside = await store.createDevice({
      sessionTokenHash: randomBytes(32),
      publicTag: "OUT1",
      vulnerability: "general",
      consentGivenAt: nowDate,
      now: nowDate,
    });
    await store.updateDeviceLocation(devOutside.id, {
      nearestVolcanoCode: "SMR",
      lat: -8.10,
      lng: 112.78,
      accuracyM: 10,
      distanceKm: 15.6,
      bearingDeg: 270,
      sectorName: "barat",
      insidePrimaryZone: false,
      inSectorWarning: false,
      gridKey: "-8.100,112.780",
      locationUpdatedAt: nowDate,
      lastSeenAt: nowDate,
    });
    await store.savePushSubscription(
      devOutside.id,
      { endpoint: "https://push.example.test/smr-outside", ...generateBrowserPushKeys() },
      nowDate,
    );

    const delivered: Array<{ endpoint: string; payload: EmergencyPushPayload }> = [];
    const sender = createEmergencyPushSender({
      store,
      vapidConfig: {
        subject: "mailto:tim@example.id",
        publicKey: keys.publicKey,
        privateKey: keys.privateKey,
      },
      transport: {
        async sendNotification(sub, payload) {
          delivered.push({
            endpoint: sub.endpoint,
            payload: JSON.parse(payload) as EmergencyPushPayload,
          });
          return { statusCode: 201, body: "", headers: {} };
        },
      },
    });

    const syncStorage: SyncStorage = {
      async getSyncState() { return null; },
      async listSyncStates() { return []; },
      async saveSyncState() {},
      async countVolcanoes() { return 1; },
      async getVolcanoLevels() { return new Map([["SMR", 3]]); },
      async upsertVolcano() {},
      async getVolcanoRecommendationRef() { return null; },
      async upsertVolcanoRecommendation() {},
      async upsertRecommendation() {},
      async hasSeenEvent() { return false; },
      async markEventSeen() {},
    };

    const worker = createMagmaSyncWorker({
      storage: syncStorage,
      minCallDelayMs: 0,
      now: () => nowMs,
      provider: {
        async fetchVolcanoList() { return []; },
        async fetchVarAll() { return []; },
        async fetchVenPage1() {
          return [
            {
              id: "ven-fresh-1",
              code_ga: "SMR",
              nama_gunung_api: "Semeru",
              tingkat_aktivitas: "Level III (Siaga)",
              iso_datetime: "2026-12-13T11:50:00Z", // 10 menit sebelum nowMs (12:00Z)
              time_zone: "WIB",
              rekomendasi: "Radius 5 km dan sektor tenggara 13 km.",
            },
            {
              id: "ven-stale-2",
              code_ga: "SMR",
              nama_gunung_api: "Semeru",
              tingkat_aktivitas: "Level III (Siaga)",
              iso_datetime: "2026-12-13T08:00:00Z", // 4 jam sebelum nowMs -> diabaikan
              time_zone: "WIB",
              rekomendasi: "Radius 5 km dan sektor tenggara 13 km.",
            },
          ];
        },
        async fetchVonaPage1() { return []; },
        async fetchGroundMovement() { return []; },
        async fetchEarthquake() { return []; },
      },
    });

    attachEmergencyPushToSyncWorker(worker, sender, undefined, { store });
    const venRes = await worker.syncVEN();
    expect(venRes.ok).toBe(true);
    expect(delivered).toHaveLength(1);
    expect(delivered[0]!.endpoint).toBe("https://push.example.test/smr-sector");
    expect(delivered[0]!.payload.title).toContain("Informasi Letusan Baru");
    expect(delivered[0]!.payload.data.official_status_level).toBe(3);
    expect(delivered[0]!.payload.data.is_drill).toBe(false);
  });

  it("createPrismaCitizenStore menjalankan savePushSubscription, listPushSubscribersByVolcano, dan clearPushSubscription dengan benar", async () => {
    const calls: Array<{ op: string; args: unknown }> = [];
    const mockRow = {
      id: "dev-1",
      publicTag: "A4F2",
      sessionTokenHash: new Uint8Array([1, 2, 3]),
      vulnerability: "general" as const,
      consentGivenAt: new Date("2026-12-12T00:00:00Z"),
      pushEndpoint: "https://push.example.test/prisma-1",
      pushP256dh: "p256dh-key",
      pushAuth: "auth-key",
      nearestVolcanoCode: "SMR",
      lat: -8.14,
      lng: 112.95,
      accuracyM: 10,
      distanceKm: 4.5,
      bearingDeg: 135,
      sectorName: "tenggara",
      insidePrimaryZone: true,
      inSectorWarning: true,
      gridKey: "-8.140,112.950",
      locationUpdatedAt: new Date("2026-12-12T00:00:00Z"),
      lastSeenAt: new Date("2026-12-12T00:00:00Z"),
      createdAt: new Date("2026-12-12T00:00:00Z"),
    };

    const mockPrisma = {
      citizenDevice: {
        async findUnique(args: unknown) {
          calls.push({ op: "findUnique", args });
          return mockRow;
        },
        async update(args: unknown) {
          calls.push({ op: "update", args });
          return mockRow;
        },
        async updateMany(args: unknown) {
          calls.push({ op: "updateMany", args });
          return { count: 1 };
        },
        async findMany(args: unknown) {
          calls.push({ op: "findMany", args });
          return [mockRow];
        },
      },
    };

    const prismaStore = createPrismaCitizenStore(mockPrisma as never);
    const saved = await prismaStore.savePushSubscription(
      "dev-1",
      {
        endpoint: "https://push.example.test/prisma-1",
        p256dh: "p256dh-key",
        auth: "auth-key",
      },
      new Date("2026-12-12T01:00:00Z"),
    );
    expect(saved?.pushEndpoint).toBe("https://push.example.test/prisma-1");

    const subs = await prismaStore.listPushSubscribersByVolcano("SMR");
    expect(subs).toHaveLength(1);
    expect(subs[0]).toEqual({
      deviceId: "dev-1",
      publicTag: "A4F2",
      nearestVolcanoCode: "SMR",
      distanceKm: 4.5,
      pushEndpoint: "https://push.example.test/prisma-1",
      pushP256dh: "p256dh-key",
      pushAuth: "auth-key",
    });

    await prismaStore.clearPushSubscription("dev-1");
    const updateManyCall = calls.find((c) => c.op === "updateMany");
    expect(updateManyCall?.args).toEqual({
      where: { id: "dev-1" },
      data: {
        pushEndpoint: null,
        pushP256dh: null,
        pushAuth: null,
      },
    });
  });

  it("integrasi POST /api/operator/drills memicu createDrillEmergencyPushHandler ke perangkat warga sasaran", async () => {
    const keys = generateVAPIDKeys();
    const vapidConfig: VapidConfig = {
      subject: "mailto:tim@example.id",
      publicKey: keys.publicKey,
      privateKey: keys.privateKey,
    };

    const citizenStore = createMemoryCitizenStore({
      volcanoes: [
        createVolcanoFixture("SMR", "Semeru", -8.108, 112.922, 3),
        createVolcanoFixture("MER", "Merapi", -7.541, 110.446, 2),
      ],
    });
    const authStore = createMemoryOperatorAuthStore();
    const radarStore = createMemoryOperatorRadarStore();
    radarStore.seedVolcano({
      code: "SMR",
      name: "Semeru",
      lat: -8.108,
      lng: 112.922,
      statusLevel: 3,
      statusLabel: "Level III (Siaga)",
    });
    radarStore.seedVolcano({
      code: "MER",
      name: "Merapi",
      lat: -7.541,
      lng: 110.446,
      statusLevel: 2,
      statusLabel: "Level II (Waspada)",
    });

    await authStore.createOperator({
      username: "admin_drill",
      displayName: "Admin Drill",
      role: "admin",
      passwordHash: await hashOperatorPassword("AdminDrillPass#2026"),
    });

    const delivered: Array<{ endpoint: string; payload: EmergencyPushPayload }> = [];
    const sender = createEmergencyPushSender({
      store: citizenStore,
      vapidConfig,
      transport: {
        async sendNotification(sub, rawPayload) {
          delivered.push({
            endpoint: sub.endpoint,
            payload: JSON.parse(rawPayload) as EmergencyPushPayload,
          });
          return { statusCode: 201, body: "", headers: {} };
        },
      },
    });

    const app = new Hono();
    app.use("*", securityHeaders());
    app.use("/api/*", csrfOriginGuard({ appOrigin: TEST_ORIGIN }));
    app.route(
      "/api/citizen",
      createCitizenRoutes({
        store: citizenStore,
        isProd: false,
        vapidConfig,
      }),
    );
    app.route(
      "/api/operator/auth",
      createOperatorAuthRoutes({ store: authStore, isProd: false }),
    );
    app.route(
      "/api/operator/drills",
      createOperatorDrillsRoutes({
        store: authStore,
        radarStore,
        isProd: false,
        onEmergencyAlert: createDrillEmergencyPushHandler(sender),
      }),
    );

    // Daftarkan 1 warga di Semeru dan 1 warga di Merapi dengan Web Push subscription
    async function subscribeCitizen(lat: number, lng: number, endpoint: string) {
      const pRes = await app.request("/api/citizen/profile", {
        method: "POST",
        headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify({ consent: true, vulnerability: "pregnant" }),
      });
      expect(pRes.status).toBe(201);
      const cookie = extractCookiePair(pRes, "dev_citizen");

      const lRes = await app.request("/api/citizen/location", {
        method: "POST",
        headers: {
          Origin: TEST_ORIGIN,
          Cookie: cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ lat, lng, accuracy_m: 15 }),
      });
      expect(lRes.status).toBe(200);

      const sRes = await app.request("/api/citizen/push-subscribe", {
        method: "POST",
        headers: {
          Origin: TEST_ORIGIN,
          Cookie: cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          endpoint,
          expirationTime: null,
          keys: generateBrowserPushKeys(),
        }),
      });
      expect(sRes.status).toBe(200);
    }

    await subscribeCitizen(-8.14, 112.95, "https://push.example.test/e2e-smr");
    await subscribeCitizen(-7.55, 110.45, "https://push.example.test/e2e-mer");

    // Admin login dan memicu Simulasi Drill Level IV di Semeru
    const loginRes = await app.request("/api/operator/auth/login", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "admin_drill",
        password: "AdminDrillPass#2026",
      }),
    });
    expect(loginRes.status).toBe(200);
    const opCookie = extractCookiePair(loginRes, "dev_operator");

    const drillRes = await app.request("/api/operator/drills", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: opCookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ volcano_code: "SMR", duration_minutes: 10 }),
    });
    expect(drillRes.status).toBe(201);
    const drillJson = (await drillRes.json()) as {
      drill: { id: string; incident_ref: string; is_drill: boolean };
      official_volcano: { official_status_level: number };
    };
    expect(drillJson.drill.is_drill).toBe(true);
    expect(drillJson.official_volcano.official_status_level).toBe(3);

    expect(delivered).toHaveLength(1);
    expect(delivered[0]!.endpoint).toBe("https://push.example.test/e2e-smr");
    expect(delivered[0]!.payload.requireInteraction).toBe(true);
    expect(delivered[0]!.payload.title).toContain("[SIMULASI LATIHAN]");
    expect(delivered[0]!.payload.data.drill_id).toBe(drillJson.drill.id);
    expect(delivered[0]!.payload.data.incident_ref).toBe(
      drillJson.drill.incident_ref,
    );
    expect(delivered[0]!.payload.data.official_status_level).toBe(3);
  });

  it("mendukung registrasi token native Android FCM (fcm://) dan pengiriman FCM HTTP v1 serta cleanup UNREGISTERED", async () => {
    expect(readFcmConfigFromEnv({})).toBeNull();
    expect(
      readFcmConfigFromEnv({
        FCM_PROJECT_ID: "vulkas-test",
        FCM_CLIENT_EMAIL: "fcm@vulkas-test.iam.gserviceaccount.com",
        FCM_PRIVATE_KEY: "not-a-pem",
      }),
    ).toBeNull();

    const parsedFcm = readFcmConfigFromEnv({
      FCM_PROJECT_ID: "vulkas-test",
      FCM_CLIENT_EMAIL: "fcm@vulkas-test.iam.gserviceaccount.com",
      FCM_PRIVATE_KEY:
        "-----BEGIN PRIVATE KEY-----\\nFAKEKEY\\n-----END PRIVATE KEY-----\\n",
    });
    expect(parsedFcm).not.toBeNull();
    expect(parsedFcm!.privateKey).toContain("\nFAKEKEY\n");

    const store = createMemoryCitizenStore({
      volcanoes: [createVolcanoFixture("SMR", "Semeru", -8.108, 112.922, 3)],
    });

    const app = new Hono();
    app.use("*", securityHeaders());
    app.use("/api/*", csrfOriginGuard({ appOrigin: TEST_ORIGIN }));
    app.route("/api/citizen", createCitizenRoutes({ store, isProd: false }));

    const profileRes = await app.request("/api/citizen/profile", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ consent: true, vulnerability: "general" }),
    });
    expect(profileRes.status).toBe(201);
    const cookie = extractCookiePair(profileRes, "dev_citizen");

    const locRes = await app.request("/api/citizen/location", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ lat: -8.14, lng: 112.95, accuracy_m: 12 }),
    });
    expect(locRes.status).toBe(200);

    // 1) Daftar token FCM Android via /api/citizen/push-subscribe
    const fakeToken = "fcm_android_token_sample_1234567890abcdef";
    const subRes = await app.request("/api/citizen/push-subscribe", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        platform: "android_fcm",
        fcm_token: fakeToken,
      }),
    });
    expect(subRes.status).toBe(200);

    const subscribers = await store.listPushSubscribersByVolcano("SMR");
    expect(subscribers).toHaveLength(1);
    expect(subscribers[0]!.pushEndpoint).toBe(
      `${FCM_ENDPOINT_PREFIX}${fakeToken}`,
    );

    // 2) Kirim alert ke subscriber fcm:// tanpa VAPID (FCM-only) -> sukses
    const fcmDeliveries: Array<{ token: string; title: string }> = [];
    const fcmConfig: FcmConfig = {
      projectId: "vulkas-test",
      clientEmail: "fcm@vulkas-test.iam.gserviceaccount.com",
      privateKey: "-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----\n",
    };

    const sender = createEmergencyPushSender({
      store,
      vapidConfig: null,
      fcmConfig,
      fcmTransport: {
        async sendEmergencyDataMessage(_cfg, token, payload) {
          fcmDeliveries.push({ token, title: payload.title });
          return "sent";
        },
      },
    });
    expect(sender.isConfigured()).toBe(true);

    const res = await sender.sendEmergencyAlert({
      volcanoCode: "SMR",
      volcanoName: "Semeru",
      officialStatusLevel: 3,
      isDrill: true,
      incidentRef: "DRILL-SMR-FCM-1",
    });
    expect(res.skipped).toBe(false);
    expect(res.sent).toBe(1);
    expect(fcmDeliveries).toHaveLength(1);
    expect(fcmDeliveries[0]!.token).toBe(fakeToken);
    expect(fcmDeliveries[0]!.title).toContain("[SIMULASI LATIHAN]");

    // 3) Token UNREGISTERED ("cleaned") otomatis dihapus dari store
    const cleanupSender = createEmergencyPushSender({
      store,
      vapidConfig: null,
      fcmConfig,
      fcmTransport: {
        async sendEmergencyDataMessage() {
          return "cleaned";
        },
      },
    });
    const cleanupRes = await cleanupSender.sendEmergencyAlert({
      volcanoCode: "SMR",
      volcanoName: "Semeru",
      officialStatusLevel: 3,
      isDrill: true,
      incidentRef: "DRILL-SMR-FCM-2",
    });
    expect(cleanupRes.cleanedUp).toBe(1);
    expect(await store.listPushSubscribersByVolcano("SMR")).toHaveLength(0);
  });
});
