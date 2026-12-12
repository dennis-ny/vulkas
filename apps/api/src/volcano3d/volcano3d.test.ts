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

function createTestApp(magma?: MagmaClient) {
  const service = createVolcano3dService({
    magma: magma ?? createSnapshotOnlyMagma(),
    snapshot: getPostmanSnapshot(),
    llm: createLlmClient({ provider: "none" }),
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
