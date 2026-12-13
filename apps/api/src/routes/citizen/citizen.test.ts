import { describe, expect, it } from "bun:test";
import { sourcesSchema } from "@vulkas/shared";
import { Hono } from "hono";
import { csrfOriginGuard, securityHeaders } from "../../middleware";
import {
  createCitizenRoutes,
  createMemoryCitizenStore,
  type VolcanoCacheRecord,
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

function createSemeruFixture(): VolcanoCacheRecord {
  return {
    code: "SMR",
    name: "Semeru",
    nameNorm: "semeru",
    lat: -8.108,
    lng: 112.922,
    statusLevel: 3,
    statusLabel: "Level III (Siaga)",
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
          },
        ],
      },
      extractionStatus: "heuristic",
    },
  };
}

describe("RADAR-01: /api/citizen/* (profile, me, location, rate-limit, delete)", () => {
  it("warga baru dapat menyimpan kerentanan tanpa akun, mengirim koordinat, menerima jarak faktual + drill aktif + sources, lalu menghapus datanya", async () => {
    let currentTime = Date.UTC(2026, 11, 12, 3, 0, 0);

    const store = createMemoryCitizenStore({
      volcanoes: [createSemeruFixture()],
      drills: [
        {
          id: "drill-1",
          volcanoCode: "SMR",
          startedAt: new Date(currentTime - 60_000),
          expiresAt: new Date(currentTime + 9 * 60_000),
          stoppedAt: null,
        },
      ],
      geohazardCache: new Map([
        [
          "-8.140,112.950",
          {
            volcano: { namobj: "G. Semeru", indga: "III" },
            ground_movement: { unsur: "Menengah" },
            earthquake: { kelas: "Tinggi" },
          },
        ],
      ]),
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
      }),
    );

    // 1) Anonim: GET /me -> registered: false
    const anonMe = await app.request("/api/citizen/me");
    expect(anonMe.status).toBe(200);
    const anonBody = (await anonMe.json()) as {
      registered: boolean;
      sources: unknown;
    };
    expect(anonBody.registered).toBe(false);
    expect(sourcesSchema.safeParse(anonBody.sources).success).toBe(true);

    // 2) POST /profile tanpa consent:true -> 400
    const badProfile = await app.request("/api/citizen/profile", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ consent: false, vulnerability: "elderly" }),
    });
    expect(badProfile.status).toBe(400);

    // 3) POST /profile sah -> 201 + cookie HttpOnly + public_tag 4 karakter
    const createProfile = await app.request("/api/citizen/profile", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ consent: true, vulnerability: "elderly" }),
    });
    expect(createProfile.status).toBe(201);
    const cookie = extractCookiePair(createProfile, "dev_citizen");
    const rawToken = cookie.split("=")[1]!;
    const createText = await createProfile.text();
    expect(createText).not.toContain(rawToken);

    const profileJson = JSON.parse(createText) as {
      device: { public_tag: string; vulnerability: string };
      sources: unknown;
    };
    expect(profileJson.device.public_tag).toHaveLength(4);
    expect(profileJson.device.vulnerability).toBe("elderly");
    expect(sourcesSchema.safeParse(profileJson.sources).success).toBe(true);

    // 4) POST /location di lereng tenggara Semeru (~4.7 km dari puncak)
    const locRes = await app.request("/api/citizen/location", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ lat: -8.14, lng: 112.95, accuracy_m: 15 }),
    });
    expect(locRes.status).toBe(200);
    const locJson = (await locRes.json()) as {
      risk_profile: {
        within_volcano_area: boolean;
        volcano: {
          code: string;
          status_level: number;
          status_label: string;
          distance_km: number;
          sector_name: string;
        };
        exclusion: {
          primary_radius_km: number;
          inside_primary_zone: boolean;
          in_sector_warning: boolean;
        };
        geohazard: { available: boolean; krb_level: string; landslide_class: string };
        factual_summary: string;
      };
      active_emergency: {
        incident_ref: string;
        is_drill: boolean;
        volcano: { status_level: number; status_label: string };
      };
      sources: unknown;
    };

    expect(locJson.risk_profile.within_volcano_area).toBe(true);
    expect(locJson.risk_profile.volcano.code).toBe("SMR");
    expect(locJson.risk_profile.volcano.distance_km).toBeGreaterThan(4);
    expect(locJson.risk_profile.volcano.distance_km).toBeLessThan(5);
    expect(locJson.risk_profile.volcano.sector_name).toBe("tenggara");
    expect(locJson.risk_profile.exclusion.primary_radius_km).toBe(5);
    expect(locJson.risk_profile.exclusion.inside_primary_zone).toBe(true);
    expect(locJson.risk_profile.exclusion.in_sector_warning).toBe(true);
    expect(locJson.risk_profile.geohazard.krb_level).toBe("KRB III");
    expect(locJson.risk_profile.geohazard.landslide_class).toBe("Menengah");

    // Pastikan tidak ada vonis sistem terlarang
    const summaryLower = locJson.risk_profile.factual_summary.toLowerCase();
    expect(summaryLower).not.toContain("zona aman");
    expect(summaryLower).not.toContain("zona merah");
    expect(summaryLower).not.toContain("bahaya");

    // Drill aktif terdeteksi, namun status resmi gunung TETAP Level III (tidak diubah jadi Level IV)
    expect(locJson.active_emergency.is_drill).toBe(true);
    expect(locJson.active_emergency.incident_ref).toBe("DRILL-drill-1");
    expect(locJson.active_emergency.volcano.status_level).toBe(3);
    expect(locJson.active_emergency.volcano.status_label).toBe(
      "Level III (Siaga)",
    );
    expect(sourcesSchema.safeParse(locJson.sources).success).toBe(true);

    // 5) Rate limit 1 kiriman/15 dtk -> 5 detik kemudian ditolak 429
    currentTime += 5_000;
    const rateLimited = await app.request("/api/citizen/location", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ lat: -8.141, lng: 112.951 }),
    });
    expect(rateLimited.status).toBe(429);
    expect(Number(rateLimited.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);

    // 11 detik kemudian (total 16 dtk) -> lolos 200
    currentTime += 11_000;
    const secondLoc = await app.request("/api/citizen/location", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ lat: -8.141, lng: 112.951 }),
    });
    expect(secondLoc.status).toBe(200);

    // 6) Koordinat di luar Indonesia -> ditolak 400
    const outsideId = await app.request("/api/citizen/location", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ lat: 35.676, lng: 139.65 }),
    });
    expect(outsideId.status).toBe(400);

    // 7) DELETE /data menghapus perangkat & mencabut sesi -> GET /me menjadi registered: false
    const delRes = await app.request("/api/citizen/data", {
      method: "DELETE",
      headers: { Origin: TEST_ORIGIN, Cookie: cookie },
    });
    expect(delRes.status).toBe(204);
    expect(store.devices.size).toBe(0);

    const afterDelMe = await app.request("/api/citizen/me", {
      headers: { Cookie: cookie },
    });
    expect(
      ((await afterDelMe.json()) as { registered: boolean }).registered,
    ).toBe(false);
  });

  it("hanya mengembalikan active_emergency untuk warga di dalam radius atau sektor bahaya (bukan yang di luar zona walau < 40 km)", async () => {
    const currentTime = Date.UTC(2026, 11, 13, 10, 0, 0);
    const store = createMemoryCitizenStore({
      volcanoes: [createSemeruFixture()],
      drills: [
        {
          id: "drill-zone-test",
          volcanoCode: "SMR",
          startedAt: new Date(currentTime - 60_000),
          expiresAt: new Date(currentTime + 9 * 60_000),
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
      }),
    );

    // 1) Warga di 13.4 km Barat Semeru (< 40 km, DI LUAR radius 5 km & sektor tenggara 13 km)
    const pOut = await app.request("/api/citizen/profile", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ consent: true, vulnerability: "general" }),
    });
    const cookieOut = extractCookiePair(pOut, "dev_citizen");
    const locOut = await app.request("/api/citizen/location", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookieOut,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ lat: -8.10, lng: 112.80, accuracy_m: 15 }),
    });
    expect(locOut.status).toBe(200);
    const jsonOut = (await locOut.json()) as {
      risk_profile: { within_volcano_area: boolean; exclusion: { inside_primary_zone: boolean; in_sector_warning: boolean } };
      active_emergency: unknown;
    };
    expect(jsonOut.risk_profile.within_volcano_area).toBe(true);
    expect(jsonOut.risk_profile.exclusion.inside_primary_zone).toBe(false);
    expect(jsonOut.risk_profile.exclusion.in_sector_warning).toBe(false);
    expect(jsonOut.active_emergency).toBeNull();

    const meOut = await app.request("/api/citizen/me", {
      headers: { Cookie: cookieOut },
    });
    expect(((await meOut.json()) as { active_emergency: unknown }).active_emergency).toBeNull();

    // 2) Warga di ~7.8 km Tenggara Semeru (di luar radius 5 km, tapi MASUK sektor tenggara 13 km)
    const pSector = await app.request("/api/citizen/profile", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ consent: true, vulnerability: "elderly" }),
    });
    const cookieSector = extractCookiePair(pSector, "dev_citizen");
    const locSector = await app.request("/api/citizen/location", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: cookieSector,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ lat: -8.16, lng: 112.97, accuracy_m: 12 }),
    });
    expect(locSector.status).toBe(200);
    const jsonSector = (await locSector.json()) as {
      risk_profile: { exclusion: { inside_primary_zone: boolean; in_sector_warning: boolean } };
      active_emergency: { incident_ref: string } | null;
    };
    expect(jsonSector.risk_profile.exclusion.inside_primary_zone).toBe(false);
    expect(jsonSector.risk_profile.exclusion.in_sector_warning).toBe(true);
    expect(jsonSector.active_emergency?.incident_ref).toBe("DRILL-drill-zone-test");
  });
});
