import { describe, expect, it } from "bun:test";
import { destination, haversineKm } from "@vulkas/shared";
import { Hono } from "hono";
import { csrfOriginGuard, securityHeaders } from "../../middleware";
import {
  classifyOperatorBucket,
  classifySignalFreshness,
  createCitizenRoutes,
  createMemoryCitizenStore,
  evaluateEmergencyMobility,
  type VolcanoCacheRecord,
} from "./index";

const TEST_ORIGIN = "http://localhost:4321";
const SEMERU_SUMMIT: readonly [number, number] = [112.922, -8.108];

function extractCookiePair(res: Response, name: string): string {
  const cookies = res.headers.getSetCookie();
  const match = cookies.find((c) => c.startsWith(`${name}=`));
  if (!match) throw new Error(`Cookie ${name} tidak ditemukan`);
  return match.split(";")[0]!;
}

describe("RADAR-02: evaluateEmergencyMobility & 5 bucket prioritas operator", () => {
  // Titik jangkar 3.5 km ke arah barat (di luar sektor tenggara, di dalam radius 5 km)
  const [anchorLng, anchorLat] = destination(SEMERU_SUMMIT, 3.5, 270);

  it("skenario warga diam (pindah < 300 m) -> stationary & bucket need_help_active", () => {
    const [newLng, newLat] = destination([anchorLng, anchorLat], 0.05, 270);
    const newDistanceKm = haversineKm(SEMERU_SUMMIT, [newLng, newLat]);

    const mob = evaluateEmergencyMobility({
      reportedStatus: "need_help",
      anchorLat,
      anchorLng,
      anchorDistanceKm: 3.5,
      newLat,
      newLng,
      newDistanceKm,
      primaryRadiusKm: 5,
      inSectorWarning: false,
    });

    expect(mob.mobilityState).toBe("stationary");
    expect(mob.displacementM).toBeLessThan(300);
    expect(mob.promptReconfirm).toBeNull();

    const bucket = classifyOperatorBucket({
      activeIncidentRef: "DRILL-1",
      emergencyState: {
        incidentRef: "DRILL-1",
        reportedStatus: "need_help",
        mobilityState: mob.mobilityState,
      },
      freshness: "live",
    });
    expect(bucket).toBe("need_help_active");
  });

  it("skenario warga bergerak menjauh 450 m (masih dalam radius 5 km) -> moving_away & bucket moving_or_evacuating", () => {
    // Bergerak 450 m ke barat (menjauh dari kawah: 3.5 km -> 3.95 km)
    const [newLng, newLat] = destination(SEMERU_SUMMIT, 3.95, 270);
    const newDistanceKm = haversineKm(SEMERU_SUMMIT, [newLng, newLat]);

    const mob = evaluateEmergencyMobility({
      reportedStatus: "need_help",
      anchorLat,
      anchorLng,
      anchorDistanceKm: 3.5,
      newLat,
      newLng,
      newDistanceKm,
      primaryRadiusKm: 5,
      inSectorWarning: false,
    });

    expect(mob.mobilityState).toBe("moving_away");
    expect(mob.displacementM).toBeGreaterThanOrEqual(440);
    expect(mob.radialGainM).toBeGreaterThanOrEqual(440);
    expect(mob.promptReconfirm).toBeNull();

    const bucket = classifyOperatorBucket({
      activeIncidentRef: "DRILL-1",
      emergencyState: {
        incidentRef: "DRILL-1",
        reportedStatus: "need_help",
        mobilityState: mob.mobilityState,
      },
      freshness: "live",
    });
    expect(bucket).toBe("moving_or_evacuating");
  });

  it("skenario otomatis keluar radius 5 km (di luar sektor bahaya) -> auto_exited_zone, prompt_reconfirm='exited_zone', & bucket safe_or_exited", () => {
    // 5.4 km ke barat (keluar dari radius 5 km & bukan sektor tenggara)
    const [newLng, newLat] = destination(SEMERU_SUMMIT, 5.4, 270);
    const newDistanceKm = haversineKm(SEMERU_SUMMIT, [newLng, newLat]);

    const mob = evaluateEmergencyMobility({
      reportedStatus: "need_help",
      anchorLat,
      anchorLng,
      anchorDistanceKm: 3.5,
      newLat,
      newLng,
      newDistanceKm,
      primaryRadiusKm: 5,
      inSectorWarning: false,
    });

    expect(mob.mobilityState).toBe("auto_exited_zone");
    expect(mob.promptReconfirm).toBe("exited_zone");

    const bucket = classifyOperatorBucket({
      activeIncidentRef: "DRILL-1",
      emergencyState: {
        incidentRef: "DRILL-1",
        reportedStatus: "need_help",
        mobilityState: mob.mobilityState,
      },
      freshness: "live",
    });
    expect(bucket).toBe("safe_or_exited");
  });

  it("skenario warga berstatus evacuating keluar radius 5 km (di luar sektor bahaya) -> auto_exited_zone & prompt_reconfirm='exited_zone'", () => {
    const [newLng, newLat] = destination(SEMERU_SUMMIT, 5.4, 270);
    const newDistanceKm = haversineKm(SEMERU_SUMMIT, [newLng, newLat]);

    const mob = evaluateEmergencyMobility({
      reportedStatus: "evacuating",
      anchorLat: null,
      anchorLng: null,
      anchorDistanceKm: null,
      newLat,
      newLng,
      newDistanceKm,
      primaryRadiusKm: 5,
      inSectorWarning: false,
    });

    expect(mob.mobilityState).toBe("auto_exited_zone");
    expect(mob.promptReconfirm).toBe("exited_zone");
  });

  it("skenario sinyal kedaluwarsa > 15 menit (16 mnt) -> freshness='stale' & bucket need_help_stale, plus unresponsive", () => {
    const now = new Date("2026-12-12T04:00:00Z");
    const liveAt = new Date(now.getTime() - 10 * 60_000); // 10 menit lalu
    const staleAt = new Date(now.getTime() - 16 * 60_000); // 16 menit lalu

    expect(classifySignalFreshness(liveAt, now).freshness).toBe("live");
    const staleInfo = classifySignalFreshness(staleAt, now);
    expect(staleInfo.freshness).toBe("stale");
    expect(staleInfo.ageSeconds).toBe(960);

    expect(
      classifyOperatorBucket({
        activeIncidentRef: "DRILL-1",
        emergencyState: {
          incidentRef: "DRILL-1",
          reportedStatus: "need_help",
          mobilityState: "stationary",
        },
        freshness: staleInfo.freshness,
      }),
    ).toBe("need_help_stale");

    expect(
      classifyOperatorBucket({
        activeIncidentRef: "DRILL-1",
        emergencyState: null,
        freshness: "live",
      }),
    ).toBe("unresponsive");
  });
});

describe("RADAR-02: Alur HTTP /api/citizen/emergency-response & integrasi /api/citizen/location", () => {
  it("mencatat titik jangkar need_help, mendeteksi moving_away & auto_exited_zone lewat update lokasi, serta memanggil hook SSE", async () => {
    let currentTime = Date.UTC(2026, 11, 12, 4, 0, 0);
    const pinUpdates: Array<{ volcanoCode: string; reason: string }> = [];

    const semeru: VolcanoCacheRecord = {
      code: "SMR",
      name: "Semeru",
      nameNorm: "semeru",
      lat: SEMERU_SUMMIT[1],
      lng: SEMERU_SUMMIT[0],
      statusLevel: 3,
      statusLabel: "Level III (Siaga)",
      statusSince: new Date("2026-07-15T00:00:00Z"),
      fetchedAt: new Date(currentTime),
      latestRecommendation: {
        source: "VAR",
        sourceRef: "202612120000",
        publishedAt: new Date(currentTime),
        recommendation: "1. Sektor tenggara 13 km. 2. Radius 5 km dari puncak.",
        extracted: {
          main_radius_km: 5,
          zones: [
            { type: "circle", radius_km: 5 },
            {
              type: "sector",
              radius_km: 13,
              directions: ["tenggara"],
              arcs: [{ from: 112.5, to: 157.5 }],
            },
          ],
        },
        extractionStatus: "heuristic",
      },
    };

    const store = createMemoryCitizenStore({
      volcanoes: [semeru],
      drills: [
        {
          id: "drill-99",
          volcanoCode: "SMR",
          startedAt: new Date(currentTime - 60_000),
          expiresAt: new Date(currentTime + 14 * 60_000),
          stoppedAt: null,
        },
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
        now: () => currentTime,
        onPinUpdated: (ev) => {
          pinUpdates.push({ volcanoCode: ev.volcanoCode, reason: ev.reason });
        },
      }),
    );

    // 1) Daftar profil warga
    const profRes = await app.request("/api/citizen/profile", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ consent: true, vulnerability: "disability" }),
    });
    const cookie = extractCookiePair(profRes, "dev_citizen");

    // 2) Lapor need_help di jarak 3.5 km arah barat -> catat anchor_*
    const [p1Lng, p1Lat] = destination(SEMERU_SUMMIT, 3.5, 270);
    const resp1 = await app.request("/api/citizen/emergency-response", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        incident_ref: "DRILL-drill-99",
        status: "need_help",
        lat: p1Lat,
        lng: p1Lng,
        accuracy_m: 12,
      }),
    });
    expect(resp1.status).toBe(200);
    const resp1Json = (await resp1.json()) as {
      emergency_state: {
        reported_status: string;
        anchor_lat: number;
        anchor_lng: number;
        anchor_distance_km: number;
        mobility_state: string;
      };
    };
    expect(resp1Json.emergency_state.reported_status).toBe("need_help");
    expect(resp1Json.emergency_state.anchor_lat).toBeCloseTo(p1Lat, 5);
    expect(resp1Json.emergency_state.anchor_distance_km).toBeCloseTo(3.5, 1);
    expect(resp1Json.emergency_state.mobility_state).toBe("stationary");

    // 3) 20 detik kemudian pindah 450 m menjauhi kawah (3.95 km) -> moving_away
    currentTime += 20_000;
    const [p2Lng, p2Lat] = destination(SEMERU_SUMMIT, 3.95, 270);
    const loc2 = await app.request("/api/citizen/location", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ lat: p2Lat, lng: p2Lng }),
    });
    expect(loc2.status).toBe(200);
    const loc2Json = (await loc2.json()) as {
      active_emergency: {
        my_state: { mobility_state: string; displacement_m: number };
        prompt_reconfirm: string | null;
      };
    };
    expect(loc2Json.active_emergency.my_state.mobility_state).toBe("moving_away");
    expect(loc2Json.active_emergency.my_state.displacement_m).toBeGreaterThanOrEqual(
      440,
    );
    expect(loc2Json.active_emergency.prompt_reconfirm).toBeNull();

    // 4) 20 detik kemudian keluar dari radius 5 km (5.4 km barat) -> auto_exited_zone + prompt_reconfirm
    currentTime += 20_000;
    const [p3Lng, p3Lat] = destination(SEMERU_SUMMIT, 5.4, 270);
    const loc3 = await app.request("/api/citizen/location", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ lat: p3Lat, lng: p3Lng }),
    });
    expect(loc3.status).toBe(200);
    const loc3Json = (await loc3.json()) as {
      active_emergency: {
        my_state: { mobility_state: string };
        prompt_reconfirm: string | null;
      };
    };
    expect(loc3Json.active_emergency.my_state.mobility_state).toBe(
      "auto_exited_zone",
    );
    expect(loc3Json.active_emergency.prompt_reconfirm).toBe("exited_zone");
    expect(pinUpdates.length).toBeGreaterThanOrEqual(3);

    // 5) Warga memilih "Masih Butuh Bantuan di Sini" dari W-04 -> heartbeat GPS berikutnya di luar zona
    //    TIDAK boleh menimpa statusnya kembali menjadi auto_exited_zone
    currentTime += 20_000;
    const reconfirmRes = await app.request("/api/citizen/emergency-response", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        incident_ref: "DRILL-drill-99",
        status: "need_help",
        lat: p3Lat,
        lng: p3Lng,
      }),
    });
    expect(reconfirmRes.status).toBe(200);
    const reconfirmJson = (await reconfirmRes.json()) as {
      emergency_state: { mobility_state: string };
    };
    expect(reconfirmJson.emergency_state.mobility_state).toBe("stationary");

    currentTime += 20_000;
    const [p4Lng, p4Lat] = destination(SEMERU_SUMMIT, 5.45, 270);
    const loc4 = await app.request("/api/citizen/location", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ lat: p4Lat, lng: p4Lng }),
    });
    expect(loc4.status).toBe(200);
    const loc4Json = (await loc4.json()) as {
      active_emergency: {
        my_state: { mobility_state: string; reported_status: string };
        prompt_reconfirm: string | null;
      };
    };
    expect(loc4Json.active_emergency.my_state.reported_status).toBe("need_help");
    expect(loc4Json.active_emergency.my_state.mobility_state).toBe("stationary");
    expect(loc4Json.active_emergency.prompt_reconfirm).toBeNull();
  });

  it("broadcast_all di Merapi membandingkan jarak keluar zona ke Merapi (bukan Semeru terdekat)", async () => {
    let currentTime = Date.UTC(2026, 11, 13, 14, 0, 0);
    const semeru: VolcanoCacheRecord = {
      code: "SMR",
      name: "Semeru",
      nameNorm: "semeru",
      lat: -8.108,
      lng: 112.922,
      statusLevel: 3,
      statusLabel: "Level III (Siaga)",
      statusSince: null,
      fetchedAt: new Date(currentTime),
      latestRecommendation: {
        source: "VAR",
        sourceRef: "202612130001",
        publishedAt: new Date(currentTime),
        recommendation: "1. Radius 5 km dari puncak.",
        extracted: { main_radius_km: 5, zones: [{ type: "circle", radius_km: 5 }] },
        extractionStatus: "heuristic",
      },
    };
    const merapi: VolcanoCacheRecord = {
      code: "MER",
      name: "Merapi",
      nameNorm: "merapi",
      lat: -7.541,
      lng: 110.446,
      statusLevel: 3,
      statusLabel: "Level III (Siaga)",
      statusSince: null,
      fetchedAt: new Date(currentTime),
      latestRecommendation: {
        source: "VAR",
        sourceRef: "202612130002",
        publishedAt: new Date(currentTime),
        recommendation: "1. Radius 3 km dari puncak.",
        extracted: { main_radius_km: 3, zones: [{ type: "circle", radius_km: 3 }] },
        extractionStatus: "heuristic",
      },
    };

    const baseStore = createMemoryCitizenStore({ volcanoes: [semeru, merapi] });
    const storeWithBroadcast = {
      ...baseStore,
      async getActiveBroadcastDrill() {
        return {
          incident_ref: "DRILL-broadcast-merapi",
          is_drill: true,
          drill_id: "broadcast-merapi",
          drill_expires_at: new Date(currentTime + 10 * 60_000).toISOString(),
          volcano: {
            code: "MER",
            name: "Merapi",
            status_level: 3,
            status_label: "Level III (Siaga)",
          },
          my_state: null,
          prompt_reconfirm: null,
        };
      },
    };

    const app = new Hono();
    app.use("*", securityHeaders());
    app.use("/api/*", csrfOriginGuard({ appOrigin: TEST_ORIGIN }));
    app.route(
      "/api/citizen",
      createCitizenRoutes({
        store: storeWithBroadcast,
        isProd: false,
        now: () => currentTime,
      }),
    );

    const profRes = await app.request("/api/citizen/profile", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ consent: true, vulnerability: "general" }),
    });
    const cookie = extractCookiePair(profRes, "dev_citizen");

    // Warga berada 3.5 km dari Semeru (di dalam radius Semeru!), TAPI insiden broadcast_all ada di Merapi (~275 km)
    const [smrLng, smrLat] = destination(SEMERU_SUMMIT, 3.5, 270);
    const resp = await app.request("/api/citizen/emergency-response", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        incident_ref: "DRILL-broadcast-merapi",
        status: "need_help",
        lat: smrLat,
        lng: smrLng,
      }),
    });
    expect(resp.status).toBe(200);
    const respJson = (await resp.json()) as {
      emergency_state: { volcano_code: string; anchor_distance_km: number };
    };
    expect(respJson.emergency_state.volcano_code).toBe("MER");
    expect(respJson.emergency_state.anchor_distance_km).toBeGreaterThan(200);

    // Saat update lokasi masih di dekat Semeru (3.6 km), deteksi keluar zona menilai jarak ke Merapi (> 3 km -> exited)
    currentTime += 20_000;
    const [smrLng2, smrLat2] = destination(SEMERU_SUMMIT, 3.6, 270);
    const locRes = await app.request("/api/citizen/location", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ lat: smrLat2, lng: smrLng2 }),
    });
    expect(locRes.status).toBe(200);
    const locJson = (await locRes.json()) as {
      active_emergency: {
        my_state: { mobility_state: string };
        prompt_reconfirm: string | null;
      };
    };
    expect(locJson.active_emergency.my_state.mobility_state).toBe(
      "auto_exited_zone",
    );
    expect(locJson.active_emergency.prompt_reconfirm).toBe("exited_zone");
  });
});
