import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { createLlmClient } from "../llm";
import { createMagmaClient, createMemoryMagmaAuthStore, MagmaError, type MagmaClient } from "../magma";
import { getPostmanSnapshot } from "../magma/snapshot";
import {
  ashFromIndonesian,
  ashFromVona,
  createVolcano3dRoutes,
  createVolcano3dService,
  totalOf,
} from "./index";

function createSnapshotOnlyMagma(): MagmaClient {
  return createMagmaClient({
    appId: "",
    secretKey: "",
    store: createMemoryMagmaAuthStore(),
  });
}

function createTestApp(
  magma?: MagmaClient,
  weatherFetch?: (
    input: string | URL | Request,
    init?: RequestInit,
  ) => Promise<Response>,
) {
  const service = createVolcano3dService({
    magma: magma ?? createSnapshotOnlyMagma(),
    snapshot: getPostmanSnapshot(),
    llm: createLlmClient({ provider: "none" }),
    weatherFetch,
    logger: { warn: () => {} },
  });
  const testApp = new Hono();
  testApp.route("/api/volcano3d", createVolcano3dRoutes(service));
  return testApp;
}

describe("volcano3d normalizers", () => {
  test("ashFromIndonesian mengekstrak tinggi & arah kolom abu", () => {
    const text =
      "Terjadi erupsi dengan tinggi kolom abu teramati ± 1.200 m di atas puncak (± 4.876 m di atas permukaan laut). Kolom abu condong ke arah tenggara dan selatan.";
    const ash = ashFromIndonesian(text);
    expect(ash).not.toBeNull();
    expect(ash!.above_summit_m).toBe(1200);
    expect(ash!.asl_m).toBe(4876);
    expect(ash!.directions).toEqual(["tenggara", "selatan"]);
    expect(ash!.bearings).toEqual([135, 180]);
  });

  test("ashFromVona mengekstrak description resmi & menangani gotcha vch_asl", () => {
    // Kasus 1: description resmi
    const fromDesc = ashFromVona(
      {
        description:
          "Volcanic ash cloud was observed with height 1500 ft ( 500 M ) above summit or 13700 ft ( 4176 M ) above sea level, moving southeast.",
        vch_other: "Ash cloud moving to southeast",
      },
      3676,
    );
    expect(fromDesc).not.toBeNull();
    expect(fromDesc!.above_summit_m).toBe(500);
    expect(fromDesc!.asl_m).toBe(4176);
    expect(fromDesc!.directions).toEqual(["tenggara"]);

    // Kasus 2: gotcha vch_asl (vch_asl = tinggi di atas puncak, vch_summit = elevasi - vch_asl)
    const fromGotcha = ashFromVona(
      {
        description: "Volcanic ash observed moving north.",
        vch_asl: 800,
        vch_summit: 2876, // 3676 - 800
      },
      3676,
    );
    expect(fromGotcha).not.toBeNull();
    expect(fromGotcha!.above_summit_m).toBe(800);
    expect(fromGotcha!.asl_m).toBe(4476);
    expect(fromGotcha!.directions).toEqual(["utara"]);

    // Kasus 3: not observed -> null
    expect(
      ashFromVona(
        { description: "Volcanic ash was not observed.", vch_asl: 0 },
        3676,
      ),
    ).toBeNull();
  });

  test("totalOf menangani Laravel flat paginator dan meta.total", () => {
    expect(totalOf({ total: 42, data: [{}, {}] })).toBe(42);
    expect(totalOf({ meta: { total: 15 }, data: [{}] })).toBe(15);
    expect(totalOf({ data: [{}, {}, {}] })).toBe(3);
  });
});

describe("volcano3d API routes (snapshot mode)", () => {
  const testApp = createTestApp();

  test("GET /api/volcano3d/status mengembalikan mode & engine tanpa rahasia", async () => {
    const res = await testApp.request("/api/volcano3d/status");
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.source).toBe("MAGMA Indonesia, PVMBG");
    expect(body.default_mode).toBe("SNAPSHOT LOKAL");
    expect(body.credentials_configured).toBe(false);
    expect(body.rekomendasi_engine).toBe("heuristik deterministik");
    expect(JSON.stringify(body)).not.toContain("SECRET");
  });

  test("GET /api/volcano3d/volcanoes mengembalikan 69 gunung urut Level IV -> I", async () => {
    const res = await testApp.request("/api/volcano3d/volcanoes");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: Array<{ code: string; level: number; since_date: string | null }>;
      meta: { mode: string; source: string };
    };
    expect(body.meta.mode).toBe("SNAPSHOT LOKAL");
    expect(body.meta.source).toBe("MAGMA Indonesia, PVMBG");
    expect(body.data.length).toBeGreaterThanOrEqual(65);
    for (let i = 1; i < body.data.length; i++) {
      expect(body.data[i - 1]!.level).toBeGreaterThanOrEqual(
        body.data[i]!.level,
      );
    }
    const smr = body.data.find((v) => v.code === "SMR");
    expect(smr).toBeDefined();
    expect(smr!.since_date).toBeTruthy();
  });

  test("GET /api/volcano3d/volcano/SMR memuat teks rekomendasi utuh + zona lingkaran/sektor", async () => {
    const res = await testApp.request("/api/volcano3d/volcano/SMR");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        volcano: { code: string; name: string };
        var_latest: { type: string; rekomendasi: string } | null;
        vona_latest: { type: string } | null;
        rekomendasi: {
          text: string;
          zones: Array<{ type: string; radius_km: number }>;
          main_radius_km: number | null;
          max_extent_km: number | null;
          hazards: string[];
          sha256: string;
        };
      };
      meta: { parts: { status: unknown; var: unknown; vona: unknown } };
    };
    expect(body.data.volcano.code).toBe("SMR");
    expect(body.data.var_latest).not.toBeNull();
    expect(body.data.rekomendasi.text).toBe(body.data.var_latest!.rekomendasi);
    expect(body.data.rekomendasi.text.length).toBeGreaterThan(20);
    expect(
      body.data.rekomendasi.zones.some((z) => z.type === "circle"),
    ).toBe(true);
    expect(
      body.data.rekomendasi.zones.some((z) => z.type === "sector"),
    ).toBe(true);
    expect(body.data.rekomendasi.main_radius_km).toBe(5);
    expect(body.data.rekomendasi.max_extent_km).toBeGreaterThanOrEqual(13);
    expect(body.data.rekomendasi.hazards.length).toBeGreaterThan(0);
    expect(body.data.rekomendasi.sha256).toHaveLength(64);
    expect(body.meta.parts.status).toBeDefined();
  });

  test("GET /api/volcano3d/volcano/:code menolak kode invalid (400) dan tidak ditemukan (404)", async () => {
    const bad = await testApp.request("/api/volcano3d/volcano/smr!");
    expect(bad.status).toBe(400);

    const missing = await testApp.request("/api/volcano3d/volcano/ZZZZ");
    expect(missing.status).toBe(404);
  });

  test("GET /api/volcano3d/history/SMR mengembalikan urutan waktu naik & parameter abu", async () => {
    const res = await testApp.request("/api/volcano3d/history/SMR");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        volcano_code: string;
        counts: Array<{ type: string; shown: number; total: number }>;
        events: Array<{
          type: string;
          time_utc: string;
          ash: { above_summit_m: number } | null;
        }>;
      };
      meta: { mode: string };
    };
    expect(body.data.volcano_code).toBe("SMR");
    expect(body.data.events.length).toBeGreaterThan(0);
    expect(body.data.counts).toHaveLength(3);
    for (let i = 1; i < body.data.events.length; i++) {
      expect(
        body.data.events[i - 1]!.time_utc <= body.data.events[i]!.time_utc,
      ).toBe(true);
    }
    const withAsh = body.data.events.filter((e) => e.ash !== null);
    expect(withAsh.length).toBeGreaterThan(0);
    expect(withAsh[0]!.ash!.above_summit_m).toBeGreaterThan(0);
  });

  test("GET /api/volcano3d/history/:code menolak rentang tanggal invalid (400)", async () => {
    const tooOld = await testApp.request(
      "/api/volcano3d/history/SMR?start_date=2010-01-01",
    );
    expect(tooOld.status).toBe(400);

    const reversed = await testApp.request(
      "/api/volcano3d/history/SMR?start_date=2025-05-10&end_date=2025-05-01",
    );
    expect(reversed.status).toBe(400);
  });

  test("GET /api/volcano3d/history/SMR jatuh bersih ke Snapshot bila semua panggilan live gagal", async () => {
    const failingLiveMagma: MagmaClient = {
      getConfigStatus: () => ({
        baseUrl: "https://vsi.esdm.go.id/data",
        hasCredentials: true,
        credentialsProblem: null,
      }),
      tokenStatus: async () => ({
        valid: true,
        expires_at: null,
        last_login_at: null,
        next_login_allowed_at: null,
      }),
      getBearerToken: async () => "fake-token",
      invalidateToken: async () => {},
      apiV2: async () => {
        throw new MagmaError("NETWORK", "upstream timeout", 502);
      },
      publicJson: async () => {
        throw new MagmaError("NETWORK", "upstream timeout", 502);
      },
      publicImage: async () => {
        throw new MagmaError("NETWORK", "upstream timeout", 502);
      },
    };

    const appWithFailingLive = createTestApp(failingLiveMagma);
    const res = await appWithFailingLive.request("/api/volcano3d/history/SMR");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { events: unknown[]; warnings: string[] };
      meta: { mode: string; reason: string | null };
    };
    expect(body.meta.mode).toBe("SNAPSHOT LOKAL");
    expect(body.meta.reason).toContain("tidak dapat dihubungi");
    expect(body.data.events.length).toBeGreaterThan(0);
    expect(body.data.warnings).toEqual([]);
  });
});

describe("volcano3d SIM-02 observatory, weather, location, & WMS routes", () => {
  const snapshot = getPostmanSnapshot();

  test("GET /api/volcano3d/visual/:code dan /helicorder/:code mengembalikan data + metadata sumber", async () => {
    const testApp = createTestApp();

    // Kode huruf kecil ditolak 400
    const badCode = await testApp.request("/api/volcano3d/visual/smr");
    expect(badCode.status).toBe(400);

    const visRes = await testApp.request("/api/volcano3d/visual/KRA");
    expect(visRes.status).toBe(200);
    const visBody = (await visRes.json()) as {
      data: { total: number; cameras: Array<{ image: string | null }> };
      meta: { source: string; mode: string };
    };
    expect(visBody.meta.source).toBe("MAGMA Indonesia, PVMBG");
    for (const cam of visBody.data.cameras) {
      if (cam.image !== null) {
        expect(cam.image.startsWith("https://")).toBe(true);
      }
    }

    const heliRes = await testApp.request("/api/volcano3d/helicorder/AGU");
    expect(heliRes.status).toBe(200);
    const heliBody = (await heliRes.json()) as {
      data: { total: number; stations: Array<{ scnl: string }> };
      meta: { source: string };
    };
    expect(heliBody.meta.source).toBe("MAGMA Indonesia, PVMBG");
  });

  test("GET /api/volcano3d/helicorder-detail/:scnl menolak path traversal / invalid (400) dan 404 bila tak ada", async () => {
    const testApp = createTestApp();

    const traversal = await testApp.request(
      "/api/volcano3d/helicorder-detail/..%2Fetc",
    );
    expect(traversal.status).toBe(400);

    const missing = await testApp.request(
      "/api/volcano3d/helicorder-detail/NO_SUCH_SCNL",
    );
    expect(missing.status).toBe(404);
  });

  test("GET /api/volcano3d/location memvalidasi koordinat dan jatuh ke snapshot untuk koordinat contoh Postman", async () => {
    const offlineMagma: MagmaClient = {
      ...createSnapshotOnlyMagma(),
      publicJson: async () => {
        throw new MagmaError("NETWORK", "offline", 502);
      },
    };
    const testApp = createTestApp(offlineMagma);

    // Invalid / di luar Indonesia -> 400
    expect(
      (await testApp.request("/api/volcano3d/location?lat=1e2&lng=110")).status,
    ).toBe(400);
    expect(
      (await testApp.request("/api/volcano3d/location?lat=35.6&lng=139.7"))
        .status,
    ).toBe(400);

    // Koordinat contoh Postman (-7.542, 110.446) -> fallback snapshot 200
    const ok = await testApp.request(
      "/api/volcano3d/location?lat=-7.542&lng=110.446",
    );
    expect(ok.status).toBe(200);
    const okBody = (await ok.json()) as {
      data: Record<string, unknown>;
      meta: { mode: string; source: string };
    };
    expect(okBody.meta.mode).toBe("SNAPSHOT LOKAL");
    expect(okBody.meta.source).toBe("MAGMA Indonesia, PVMBG");

    // Koordinat Indonesia lain saat offline -> 503
    const unavail = await testApp.request(
      "/api/volcano3d/location?lat=-8.108&lng=112.92",
    );
    expect(unavail.status).toBe(503);
  });

  test("GET /api/volcano3d/weather/:code meneruskan elevasi puncak ke Open-Meteo dan mengembalikan current + hourly 700hPa", async () => {
    let requestedUrl = "";
    const mockWeatherFetch = async (input: string | URL | Request) => {
      requestedUrl = String(input);
      return new Response(
        JSON.stringify({
          timezone: "Asia/Jakarta",
          timezone_abbreviation: "WIB",
          elevation: 3676,
          current: { temperature_2m: 8.5, wind_speed_10m: 14.2 },
          hourly: {
            time: ["2026-12-12T06:00", "2026-12-12T07:00"],
            precipitation: [0.2, 1.4],
            precipitation_probability: [20, 60],
            wind_speed_700hPa: [22.5, 25.0],
            wind_direction_700hPa: [135, 140],
            geopotential_height_700hPa: [3140, 3145],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const testApp = createTestApp(undefined, mockWeatherFetch);
    const res = await testApp.request("/api/volcano3d/weather/SMR");
    expect(res.status).toBe(200);
    expect(requestedUrl).toContain("api.open-meteo.com/v1/forecast");
    expect(requestedUrl).toContain("elevation=3676");
    expect(requestedUrl).toContain("wind_speed_700hPa");

    const body = (await res.json()) as {
      data: {
        timezone: string;
        elevation: number;
        hourly: Array<{ wind_speed_700hPa: number }>;
      };
      meta: { source: string; mode: string };
    };
    expect(body.data.timezone).toBe("WIB");
    expect(body.data.elevation).toBe(3676);
    expect(body.data.hourly).toHaveLength(2);
    expect(body.data.hourly[0]!.wind_speed_700hPa).toBe(22.5);
    expect(body.meta.source).toBe("Open-Meteo.com (CC BY 4.0)");
  });

  test("GET /api/volcano3d/wms memvalidasi workspace & bbox EPSG:3857 dan mengembalikan PNG ber-cache", async () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const mockMagma: MagmaClient = {
      ...createSnapshotOnlyMagma(),
      publicJson: async <T = unknown>() =>
        ({
          data: snapshot.mapLayers(),
        }) as T,
      publicImage: async () => ({
        contentType: "image/png",
        buffer: pngBytes,
      }),
    };

    const testApp = createTestApp(mockMagma);
    const validBbox = "12523442.71,-939258.20,12601714.23,-860986.68";

    // Bbox rusak -> 400
    expect(
      (
        await testApp.request(
          "/api/volcano3d/wms?layers=stakeholder_pvmbg:test&bbox=1,2,3",
        )
      ).status,
    ).toBe(400);
    // Bbox minx >= maxx -> 400
    expect(
      (
        await testApp.request(
          "/api/volcano3d/wms?layers=stakeholder_pvmbg:test&bbox=100,0,50,100",
        )
      ).status,
    ).toBe(400);
    // Workspace asing -> 400
    expect(
      (
        await testApp.request(
          `/api/volcano3d/wms?layers=evil_ws:layer&bbox=${validBbox}`,
        )
      ).status,
    ).toBe(400);
    // Path traversal pada layer -> 400
    expect(
      (
        await testApp.request(
          `/api/volcano3d/wms?layers=ws:../secret&bbox=${validBbox}`,
        )
      ).status,
    ).toBe(400);

    // Ambil workspace resmi pertama dari snapshot untuk uji sukses 200
    const firstWsRaw = snapshot.mapLayers().workspaces[0];
    const wsName =
      typeof firstWsRaw === "string"
        ? firstWsRaw
        : String((firstWsRaw as { name?: string })?.name ?? "");
    if (wsName) {
      const ok = await testApp.request(
        `/api/volcano3d/wms?layers=${wsName}:sample_layer&bbox=${validBbox}`,
      );
      expect(ok.status).toBe(200);
      expect(ok.headers.get("content-type")).toBe("image/png");
      expect(ok.headers.get("cache-control")).toBe("public, max-age=3600");
      const arr = new Uint8Array(await ok.arrayBuffer());
      expect(arr.length).toBe(pngBytes.length);
    }
  });
});
