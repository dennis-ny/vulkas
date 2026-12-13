import { describe, expect, it } from "bun:test";
import { gridKey, sourcesSchema } from "@vulkas/shared";
import { Hono } from "hono";
import { csrfOriginGuard, getSessionCookieName } from "../../middleware";
import {
  createGeohazardCacheManager,
  createMemoryGeohazardCacheStore,
  type RiskVolcanoRecord,
} from "../../risk";
import type { SyncActivityEvent, SyncEventListener } from "../../worker";
import {
  attachCircleEmergencyListener,
  createCircleRoutes,
  createGeohazardPurgeScheduler,
  createHistoryPurgeScheduler,
  createMemoryCircleStateStore,
  createMemoryCircleStore,
} from "./index";

const ORIGIN = "http://localhost:4321";
const COOKIE = getSessionCookieName("circle", false);

const SEMERU: RiskVolcanoRecord = {
  code: "SMR",
  name: "Semeru",
  nameNorm: "semeru",
  lat: -8.108,
  lng: 112.922,
  statusLevel: 3,
  statusLabel: "Level III (Siaga)",
  statusSince: new Date("2026-07-15T00:00:00.000Z"),
  fetchedAt: new Date("2026-12-12T08:00:00.000Z"),
  latestRecommendation: {
    source: "VAR",
    sourceRef: "VAR-SMR-1",
    publishedAt: new Date("2026-12-12T06:00:00.000Z"),
    recommendation: "Radius 5 km dari puncak G. Semeru.",
    extractionStatus: "ok",
    extracted: {
      zones: [
        {
          radius_km: 5,
          reference: "puncak",
          sectors: null,
          along: null,
          quote: "Radius 5 km dari puncak",
        },
      ],
    },
  },
};

function buildHarness(initialNowMs = Date.parse("2026-12-12T10:00:00.000Z")) {
  let nowMs = initialNowMs;
  let geoFetchCalls = 0;

  const store = createMemoryCircleStore();
  const stateStore = createMemoryCircleStateStore();
  stateStore.seedVolcanoes([SEMERU]);

  const geoCacheStore = createMemoryGeohazardCacheStore();
  const geohazardCache = createGeohazardCacheManager({
    store: geoCacheStore,
    now: () => nowMs,
    fetcher: async (lat, lng) => {
      geoFetchCalls += 1;
      const payload = {
        provinsi: "Jawa Timur",
        kab_kota: "Lumajang",
        volcano: { namobj: "Semeru", indga: 2 },
        ground_movement: { unsur: "Rendah" },
      };
      stateStore.seedGeohazard(gridKey(lat, lng), payload, new Date(nowMs));
      return payload;
    },
  });

  const app = new Hono();
  app.use("/api/*", csrfOriginGuard({ appOrigin: ORIGIN }));
  app.route(
    "/api/circles",
    createCircleRoutes({
      store,
      stateStore,
      geohazardCache,
      isProd: false,
      appOrigin: ORIGIN,
      now: () => nowMs,
      createRateLimit: { limit: 100, windowMs: 60_000 },
      joinRateLimit: { limit: 100, windowMs: 60_000 },
      adminRateLimit: { limit: 100, windowMs: 60_000 },
      locationRateLimitMs: 0, // Nonaktifkan throttle 20s agar skenario outbox & history teruji cepat
    }),
  );

  function device() {
    let cookie = "";
    async function call(method: string, path: string, body?: unknown) {
      const res = await app.request(`/api/circles${path === "/" ? "" : path}`, {
        method,
        headers: {
          Origin: ORIGIN,
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const set = res.headers.get("set-cookie") ?? "";
      const m = set.match(new RegExp(`${COOKIE}=([^;]*)`));
      if (m) cookie = m[1] ? `${COOKIE}=${m[1]}` : "";
      const text = await res.text();
      return {
        status: res.status,
        text,
        json: text ? JSON.parse(text) : null,
        set,
      };
    }
    return { call };
  }

  return {
    app,
    store,
    stateStore,
    device,
    getGeoFetchCalls: () => geoFetchCalls,
    resetGeoFetchCalls: () => {
      geoFetchCalls = 0;
    },
    getNow: () => new Date(nowMs),
    advanceMs: (ms: number) => {
      nowMs += ms;
    },
  };
}

describe("CIRCLE-03: Lokasi, Check-in, Status Keselamatan, Pin Tetap, State, & Share Text", () => {
  it("outbox lama tidak menimpa posisi baru, mencatat history hanya bila pindah >= 50m / >= 5 mnt, dan mendukung check-in pin", async () => {
    const h = buildHarness();

    // Buat lingkar + anggota Ayah (admin) & Ibu (member)
    const ayah = h.device();
    const created = await ayah.call("POST", "/", {
      circle_name: "Keluarga Suryo",
      nickname: "Ayah",
      consent: true,
    });
    const circleId = created.json.circle.id as string;
    const ayahId = created.json.member.id as string;
    const rawCode = (created.json.circle.code as string).replace("-", "");

    h.stateStore.seedCircle({
      id: circleId,
      name: "Keluarga Suryo",
      code: rawCode,
    });
    h.stateStore.seedMember({
      id: ayahId,
      circleId,
      nickname: "Ayah",
      role: "admin",
      lastSeenAt: h.getNow(),
    });

    const ibu = h.device();
    const joined = await ibu.call("POST", "/join", {
      code: rawCode,
      nickname: "Ibu",
      type: "new",
      consent: true,
    });
    const ibuId = joined.json.member.id as string;
    h.stateStore.seedMember({
      id: ibuId,
      circleId,
      nickname: "Ibu",
      role: "member",
      lastSeenAt: h.getNow(),
    });

    // 1. Kirim lokasi terbaru Ayah (10:00)
    const tNew = h.getNow();
    const res1 = await ayah.call("POST", "/location", {
      lat: -8.151,
      lng: 112.965,
      accuracy_m: 15,
      recorded_at: tNew.toISOString(),
    });
    expect(res1.status).toBe(204);
    expect(h.stateStore.getLastLocation(ayahId)?.lat).toBe(-8.151);
    expect(h.stateStore.getHistory(ayahId)).toHaveLength(1);

    // 2. AC: Kiriman outbox lama (09:50) TIDAK menimpa posisi baru (10:00)!
    const tOld = new Date(tNew.getTime() - 10 * 60_000);
    const resOld = await ayah.call("POST", "/location", {
      lat: -8.2,
      lng: 112.99,
      accuracy_m: 20,
      recorded_at: tOld.toISOString(),
    });
    expect(resOld.status).toBe(204);
    expect(h.stateStore.getLastLocation(ayahId)?.lat).toBe(-8.151);
    expect(h.stateStore.getLastLocation(ayahId)?.recordedAt.getTime()).toBe(
      tNew.getTime(),
    );

    // 3. Pindah sangat kecil (~10 m) dalam 1 menit -> last_location terbarui, tapi history TIDAK bertambah
    h.advanceMs(60_000);
    const resTiny = await ayah.call("POST", "/location", {
      lat: -8.15108,
      lng: 112.965,
      accuracy_m: 10,
      recorded_at: h.getNow().toISOString(),
    });
    expect(resTiny.status).toBe(204);
    expect(h.stateStore.getLastLocation(ayahId)?.lat).toBe(-8.15108);
    expect(h.stateStore.getHistory(ayahId)).toHaveLength(1);

    // 4. Pindah >= 50 m (~220 m) -> history bertambah
    h.advanceMs(30_000);
    const resMoved = await ayah.call("POST", "/location", {
      lat: -8.153,
      lng: 112.965,
      accuracy_m: 10,
      recorded_at: h.getNow().toISOString(),
    });
    expect(resMoved.status).toBe(204);
    expect(h.stateStore.getHistory(ayahId)).toHaveLength(2);

    // 5. recorded_at terlalu lama (> 24 jam) -> 400
    const resAncient = await ayah.call("POST", "/location", {
      lat: -8.153,
      lng: 112.965,
      recorded_at: new Date(h.getNow().getTime() - 26 * 60 * 60_000).toISOString(),
    });
    expect(resAncient.status).toBe(400);

    // 6. Buat pin tetap & check-in dengan pin + safety-status
    const pinRes = await ayah.call("POST", "/pins", {
      label: "Ladang Kopi",
      lat: -8.155,
      lng: 112.97,
    });
    expect(pinRes.status).toBe(201);
    const pinId = pinRes.json.pin.id as string;

    // Ibu check-in di pin Ladang Kopi
    expect(
      (await ibu.call("POST", "/checkin", { type: "pin", pin_id: pinId })).status,
    ).toBe(204);

    // Ibu melapor status keselamatan "safe" untuk dirinya sendiri
    const safetyRes = await ibu.call("POST", "/safety-status", {
      member_id: ibuId,
      status: "safe",
    });
    expect(safetyRes.status).toBe(200);
    expect(safetyRes.json.label).toBe("Aman");

    // Seed pending device_change untuk cek old_device_active_recently di GET /state
    h.stateStore.seedPendingRequest({
      id: "req-dc-1",
      circleId,
      type: "device_change",
      nickname: "Ayah",
      verificationCode: "47",
      deviceLabel: "Android · Chrome",
      createdAt: h.getNow(),
      oldDeviceActiveRecently: true,
      oldDeviceLastSeenAt: new Date(h.getNow().getTime() - 5 * 60_000),
    });

    // 7. AC: GET /api/circles/state 100% cache-only (ZERO panggilan HTTP eksternal!)
    h.resetGeoFetchCalls();
    const stateAdmin = await ayah.call("GET", "/state");
    expect(stateAdmin.status).toBe(200);
    expect(h.getGeoFetchCalls()).toBe(0);
    expect(sourcesSchema.safeParse(stateAdmin.json.sources).success).toBe(true);
    expect(stateAdmin.json.pending_requests).toHaveLength(1);
    expect(stateAdmin.json.pending_requests[0].old_device_active_recently).toBe(
      true,
    );

    const ibuRow = stateAdmin.json.members.find(
      (m: { id: string }) => m.id === ibuId,
    );
    expect(ibuRow.location.source).toBe("pin");
    expect(ibuRow.location.pin_label).toBe("Ladang Kopi");

    // Anggota biasa tidak menerima pending_requests atau kode lingkar
    const stateMember = await ibu.call("GET", "/state");
    expect(stateMember.status).toBe(200);
    expect(stateMember.json.pending_requests).toBeUndefined();
    expect(stateMember.json.circle.code).toBeUndefined();

    // 8. AC: GET /api/circles/share-text bebas koordinat mentah lat/lng!
    const share = await ayah.call("GET", "/share-text");
    expect(share.status).toBe(200);
    const shareText = share.json.text as string;
    expect(shareText).toContain("Lingkar Aman — Keluarga Suryo");
    expect(shareText).toContain("Ibu — Aman");
    expect(shareText).toContain("Sumber: MAGMA Indonesia, PVMBG");
    expect(shareText).toContain("bukan merupakan kanal peringatan resmi PVMBG");
    expect(shareText).not.toContain("-8.15");
    expect(shareText).not.toContain("112.96");
    expect(shareText).not.toContain("112.97");
  });

  it("CRUD fixed_pins (maks 10, patch, delete) & isolasi lintas lingkar 404", async () => {
    const h = buildHarness();
    const adminA = h.device();
    const cA = await adminA.call("POST", "/", {
      circle_name: "Lingkar A",
      nickname: "Ayah",
      consent: true,
    });
    h.stateStore.seedCircle({
      id: cA.json.circle.id,
      name: "Lingkar A",
      code: cA.json.circle.code.replace("-", ""),
    });
    h.stateStore.seedMember({
      id: cA.json.member.id,
      circleId: cA.json.circle.id,
      nickname: "Ayah",
      role: "admin",
    });

    const adminB = h.device();
    const cB = await adminB.call("POST", "/", {
      circle_name: "Lingkar B",
      nickname: "Budi",
      consent: true,
    });
    h.stateStore.seedCircle({
      id: cB.json.circle.id,
      name: "Lingkar B",
      code: cB.json.circle.code.replace("-", ""),
    });
    h.stateStore.seedMember({
      id: cB.json.member.id,
      circleId: cB.json.circle.id,
      nickname: "Budi",
      role: "admin",
    });

    // Buat 10 pin di Lingkar A
    let firstPinId = "";
    for (let i = 1; i <= 10; i++) {
      const r = await adminA.call("POST", "/pins", {
        label: `Titik ${i}`,
        lat: -8.15 - i * 0.001,
        lng: 112.96,
      });
      expect(r.status).toBe(201);
      if (i === 1) firstPinId = r.json.pin.id;
    }

    // Pin ke-11 ditolak 409 PINS_LIMIT_REACHED
    const eleventh = await adminA.call("POST", "/pins", {
      label: "Titik 11",
      lat: -8.17,
      lng: 112.96,
    });
    expect(eleventh.status).toBe(409);
    expect(eleventh.json.error).toBe("PINS_LIMIT_REACHED");

    // Patch & list
    const patched = await adminA.call("PATCH", `/pins/${firstPinId}`, {
      label: "Rumah Utama",
    });
    expect(patched.status).toBe(200);
    expect(patched.json.pin.label).toBe("Rumah Utama");

    // Lingkar B mencoba akses/hapus pin milik Lingkar A -> 404
    expect(
      (await adminB.call("PATCH", `/pins/${firstPinId}`, { label: "Hack" })).status,
    ).toBe(404);
    expect((await adminB.call("DELETE", `/pins/${firstPinId}`)).status).toBe(404);

    // Delete di Lingkar A -> 200
    expect((await adminA.call("DELETE", `/pins/${firstPinId}`)).status).toBe(200);
    expect((await adminA.call("GET", "/pins")).json.pins).toHaveLength(9);
  });

  it("pemicu Mode Darurat (<= 30 km) mengaktifkan banner & membekukan purge location_history > 24 jam (J5)", async () => {
    const h = buildHarness();

    // Lingkar 1 dekat Semeru (~6.8 km)
    const d1 = h.device();
    const c1 = await d1.call("POST", "/", {
      circle_name: "Dekat Semeru",
      nickname: "Ayah",
      consent: true,
    });
    h.stateStore.seedCircle({
      id: c1.json.circle.id,
      name: "Dekat Semeru",
      code: c1.json.circle.code.replace("-", ""),
    });
    h.stateStore.seedMember({
      id: c1.json.member.id,
      circleId: c1.json.circle.id,
      nickname: "Ayah",
      role: "admin",
    });
    await d1.call("POST", "/location", {
      lat: -8.151,
      lng: 112.965,
      recorded_at: h.getNow().toISOString(),
    });

    // Lingkar 2 jauh di Jakarta (> 600 km dari Semeru)
    const d2 = h.device();
    const c2 = await d2.call("POST", "/", {
      circle_name: "Jauh Jakarta",
      nickname: "Budi",
      consent: true,
    });
    h.stateStore.seedCircle({
      id: c2.json.circle.id,
      name: "Jauh Jakarta",
      code: c2.json.circle.code.replace("-", ""),
    });
    h.stateStore.seedMember({
      id: c2.json.member.id,
      circleId: c2.json.circle.id,
      nickname: "Budi",
      role: "admin",
    });
    await d2.call("POST", "/location", {
      lat: -6.2,
      lng: 106.8,
      recorded_at: h.getNow().toISOString(),
    });

    // Picu Mode Darurat untuk Semeru -> hanya Lingkar 1 yang terdampak!
    h.stateStore.seedVolcanoes([{
      ...SEMERU,
      statusLevel: 4,
      statusLabel: "Level IV (Awas)",
      statusSince: h.getNow(),
    }]);
    const triggered = await h.stateStore.triggerCircleEmergencyMode({
      volcanoCode: "SMR",
      volcanoLat: SEMERU.lat,
      volcanoLng: SEMERU.lng,
      reason: "Status naik ke Level IV (Awas)",
      now: h.getNow(),
    });
    expect(triggered.affectedCircleIds).toEqual([c1.json.circle.id]);

    const state1 = await d1.call("GET", "/state");
    expect(state1.json.emergency.active).toBe(true);
    expect(state1.json.emergency.volcano_code).toBe("SMR");
    expect(state1.json.emergency.radar_incident_ref).toBe("LIVE-L4-SMR-2026-12-12");
    expect(state1.json.emergency.banner_text).toContain("G. Semeru");

    const state2 = await d2.call("GET", "/state");
    expect(state2.json.emergency.active).toBe(false);

    // Maju 25 jam -> J5 purge menghapus history Lingkar 2 (normal), TAPI membekukan history Lingkar 1 (darurat)!
    h.advanceMs(25 * 60 * 60_000);
    const purgeJob = createHistoryPurgeScheduler({
      stateStore: h.stateStore,
      now: () => h.getNow().getTime(),
    });
    const deletedNormal = await purgeJob.runOnce();
    expect(deletedNormal).toBe(1);
    expect(h.stateStore.getHistory(c1.json.member.id)).toHaveLength(1); // Dibekukan!
    expect(h.stateStore.getHistory(c2.json.member.id)).toHaveLength(0); // Dihapus!

    // Maju 8 hari (Mode Darurat 7 hari berakhir) -> history Lingkar 1 kini dibersihkan
    h.advanceMs(8 * 24 * 60 * 60_000);
    const deletedAfterEmergency = await purgeJob.runOnce();
    expect(deletedAfterEmergency).toBe(1);
    expect(h.stateStore.getHistory(c1.json.member.id)).toHaveLength(0);
  });

  it("attachCircleEmergencyListener memicu Mode Darurat dari event sync worker & J8 membersihkan geohazard_cache > 7 hari", async () => {
    const h = buildHarness();
    const d1 = h.device();
    const c1 = await d1.call("POST", "/", {
      circle_name: "Keluarga Lereng",
      nickname: "Ibu",
      consent: true,
    });
    h.stateStore.seedCircle({
      id: c1.json.circle.id,
      name: "Keluarga Lereng",
      code: (c1.json.circle.code as string).replace("-", ""),
    });
    h.stateStore.seedMember({
      id: c1.json.member.id,
      circleId: c1.json.circle.id,
      nickname: "Ibu",
      role: "admin",
    });
    await d1.call("POST", "/location", {
      lat: -8.17,
      lng: 112.96,
      recorded_at: h.getNow().toISOString(),
    });

    const listeners = new Set<SyncEventListener>();
    const fakeWorker = {
      onEvent(fn: SyncEventListener) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    };
    const emit = async (ev: SyncActivityEvent) => {
      for (const fn of listeners) await fn(ev);
    };

    const unsubscribe = attachCircleEmergencyListener(fakeWorker, {
      stateStore: h.stateStore,
      getVolcanoCoords: async (code) =>
        code === "SMR" ? { lat: SEMERU.lat, lng: SEMERU.lng } : null,
      logger: { info: () => {}, warn: () => {} },
    });

    await emit({
      type: "new_ven",
      venId: "ven-999",
      volcanoCode: "SMR",
      publishedAt: h.getNow(),
      detectedAt: h.getNow(),
    });
    unsubscribe();

    const state = await d1.call("GET", "/state");
    expect(state.json.emergency.active).toBe(true);
    expect(state.json.emergency.volcano_code).toBe("SMR");
    expect(state.json.emergency.reason).toContain("Informasi Letusan");
    expect(state.json.emergency.radar_incident_ref).toBeNull();

    // Uji J8: purge geohazard_cache > 7 hari
    const geoStore = createMemoryGeohazardCacheStore();
    geoStore.seed("-8.170,112.960", { provinsi: "Jawa Timur" }, h.getNow());
    const geoPurge = createGeohazardPurgeScheduler({
      cacheStore: geoStore,
      now: () => h.getNow().getTime() + 8 * 24 * 60 * 60_000,
    });
    expect(await geoPurge.runOnce()).toBe(1);
    expect(geoStore.size()).toBe(0);
  });

  it("sliding cookie > 1 hari di /state, rate limiter /state (6/mnt) & /me (12/mnt), dan format sumber gunung di share-text", async () => {
    const h = buildHarness();
    const d1 = h.device();
    const c1 = await d1.call("POST", "/", {
      circle_name: "Keluarga Merapi",
      nickname: "Ayah",
      consent: true,
    });
    h.stateStore.seedCircle({
      id: c1.json.circle.id,
      name: "Keluarga Merapi",
      code: (c1.json.circle.code as string).replace("-", ""),
    });
    h.stateStore.seedMember({
      id: c1.json.member.id,
      circleId: c1.json.circle.id,
      nickname: "Ayah",
      role: "admin",
    });

    await d1.call("POST", "/location", {
      lat: -8.17,
      lng: 112.96,
      recorded_at: h.getNow().toISOString(),
    });

    // Verifikasi share-text menyertakan gunung, level resmi, tanggal sejak, & rekomendasi (Bagian 7.12)
    const share = await d1.call("GET", "/share-text");
    expect(share.status).toBe(200);
    expect(share.json.text).toContain("G. Semeru");
    expect(share.json.text).toContain("Level III (Siaga)");
    expect(share.json.text).toContain("sejak");
    expect(share.json.text).toContain("rekomendasi VAR");
    expect(share.json.text).not.toContain("-8.17");

    // Maju 25 jam -> GET /state memicu sliding cookie (Set-Cookie ulang)
    h.advanceMs(25 * 60 * 60_000);
    const afterDay = await d1.call("GET", "/state");
    expect(afterDay.status).toBe(200);
    expect(afterDay.set).toContain(`${COOKIE}=`);

    // Rate limit GET /state: 6 per menit per sesi (call 1 sudah dipakai di atas -> 5 lagi OK, ke-7 -> 429)
    for (let i = 0; i < 5; i++) {
      expect((await d1.call("GET", "/state")).status).toBe(200);
    }
    const seventhState = await d1.call("GET", "/state");
    expect(seventhState.status).toBe(429);
    expect(seventhState.json.error).toBe("RATE_LIMITED");

    // Rate limit GET /me: 12 per menit per sesi -> ke-13 -> 429
    for (let i = 0; i < 12; i++) {
      expect((await d1.call("GET", "/me")).status).toBe(200);
    }
    const thirteenthMe = await d1.call("GET", "/me");
    expect(thirteenthMe.status).toBe(429);
    expect(thirteenthMe.json.error).toBe("RATE_LIMITED");
  });
});
