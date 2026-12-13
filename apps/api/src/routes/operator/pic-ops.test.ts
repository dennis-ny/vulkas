import { describe, expect, it } from "bun:test";
import { Hono } from "hono";
import { app as realApp } from "../../app";
import { csrfOriginGuard, securityHeaders } from "../../middleware";
import { createPublicRecommendationsRoutes } from "../public";
import {
  buildExportCsv,
  createMemoryOperatorAuthStore,
  createMemoryPicOpsStore,
  createOperatorAgenciesRoutes,
  createOperatorAuthRoutes,
  createOperatorExportRoutes,
  createOperatorSystemStatusRoutes,
  createOperatorWorkloadRoutes,
  hashOperatorPassword,
  PUBLIC_RECOMMENDATIONS_PAGE_SIZE,
  sanitizeCsvCell,
  type MemoryPicOpsStore,
  type PicOpsAgencyRecord,
  type PicOpsAssignmentRecord,
  type PicOpsRecommendationRecord,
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

function makeAgencies(): PicOpsAgencyRecord[] {
  const now = new Date("2026-12-10T00:00:00Z");
  return [
    {
      id: "pic-polri",
      name: "Polri (Kepolisian)",
      role: "Pengamanan Zona Bahaya & Penyekatan",
      division: null,
      keywords: ["radius bahaya", "penyekatan", "pengamanan"],
      regionFocus: "Nasional",
      maxCapacity: 2,
      active: true,
      updatedAt: now,
    },
    {
      id: "pic-bpbd",
      name: "BNPB / BPBD",
      role: "Koordinasi Pengungsian & Logistik",
      division: "Kedaruratan",
      keywords: ["evakuasi", "pengungsian", "logistik"],
      regionFocus: "Nasional",
      maxCapacity: 5,
      active: true,
      updatedAt: now,
    },
    {
      id: "pic-arsip",
      name: "Instansi Nonaktif Lama",
      role: "Peran Lama",
      division: null,
      keywords: ["lama"],
      regionFocus: null,
      maxCapacity: 5,
      active: false,
      updatedAt: now,
    },
  ];
}

function makeRec(
  overrides: Partial<PicOpsRecommendationRecord> & { id: string },
): PicOpsRecommendationRecord {
  const base: PicOpsRecommendationRecord = {
    id: overrides.id,
    category: "VAR",
    sourceRef: "202612110001",
    title: "Laporan Aktivitas G. Semeru",
    location: "G. Semeru, Lumajang",
    province: "Jawa Timur",
    lat: -8.108,
    lng: 112.922,
    officialStatus: "Level III (Siaga)",
    officialStatusSince: "2026-12-01",
    volcanoCode: "SMR",
    magnitude: null,
    depthKm: null,
    tsunamiPotential: null,
    publishedAt: new Date("2026-12-11T03:00:00Z"),
    publishedTz: "WIB",
    reporter: "Pos PGA Semeru",
    recommendationText: "1. Masyarakat tidak beraktivitas di radius 5 km.",
    recommendationPts: ["Masyarakat tidak beraktivitas di radius 5 km."],
    sourceUrl: "https://magma.esdm.go.id/v1/gunung-api/laporan/1",
    priority: "Kritis",
    contentHash: "hash001",
    isCurrent: true,
    fetchedAt: new Date("2026-12-11T03:05:00Z"),
  };
  return { ...base, ...overrides };
}

function makeAssignment(
  overrides: Partial<PicOpsAssignmentRecord> & { recommendationId: string },
): PicOpsAssignmentRecord {
  return {
    status: "approved",
    origin: "operator",
    model: null,
    basedOnHash: "hash001",
    primaryAgencyId: "pic-polri",
    supportAgencyIds: ["pic-bpbd"],
    priority: "Kritis",
    slaTarget: "Segera (< 1 jam)",
    pointOwners: ["pic-polri"],
    extraActions: [
      {
        agency_id: "pic-bpbd",
        text: "Siapkan posko darurat.",
        added_by: "00000000-0000-4000-8000-000000000002",
      },
    ],
    reason: "Alasan internal operator: tingkat aktivitas tinggi.",
    note: "Catatan rahasia rapat internal Pusdalops.",
    approvedSnapshot: {
      official_status: "Level III (Siaga)",
      recommendation_points: ["Masyarakat tidak beraktivitas di radius 5 km."],
    },
    version: 2,
    approvedBy: "00000000-0000-4000-8000-000000000002",
    approvedAt: new Date("2026-12-11T03:30:00Z"),
    updatedBy: "00000000-0000-4000-8000-000000000002",
    updatedAt: new Date("2026-12-11T03:30:00Z"),
    ...overrides,
  };
}

async function setupPicOpsTestEnv(options?: {
  nowMs?: number;
  publicRateLimit?: number;
  env?: Record<string, string | undefined>;
}) {
  let currentNow = options?.nowMs ?? Date.parse("2026-12-11T04:00:00Z");
  const now = () => currentNow;

  const adminHash = await hashOperatorPassword("AdminSandiKuat123!");
  const opHash = await hashOperatorPassword("OperatorSandi123!");

  const authStore = createMemoryOperatorAuthStore([
    {
      id: "00000000-0000-4000-8000-000000000001",
      username: "admin1",
      displayName: "Admin Pusdalops Rahasia",
      passwordHash: adminHash,
      role: "admin",
      disabledAt: null,
      lastSeenAt: null,
      createdAt: new Date("2026-12-01T00:00:00Z"),
    },
    {
      id: "00000000-0000-4000-8000-000000000002",
      username: "operator1",
      displayName: "Budi Santoso",
      passwordHash: opHash,
      role: "operator",
      disabledAt: null,
      lastSeenAt: null,
      createdAt: new Date("2026-12-01T00:00:00Z"),
    },
  ]);

  const picOpsStore: MemoryPicOpsStore = createMemoryPicOpsStore(
    options?.env ?? {
      LLM_PROVIDER: "ollama",
      LLM_BASE_URL: "http://localhost:11434",
      LLM_MODEL: "gemma3",
      LLM_DAILY_REQUEST_LIMIT: "200",
    },
  );
  picOpsStore.seedAgencies(makeAgencies());
  picOpsStore.seedOperatorName(
    "00000000-0000-4000-8000-000000000001",
    "Admin Pusdalops Rahasia",
  );
  picOpsStore.seedOperatorName(
    "00000000-0000-4000-8000-000000000002",
    "Budi Santoso",
  );

  const authOpts = {
    store: authStore,
    isProd: false,
    trustProxy: false,
    getDirectIp: () => "127.0.0.1",
    now,
  };

  const picOpsOpts = {
    ...authOpts,
    picOpsStore,
  };

  const app = new Hono();
  app.use("*", securityHeaders());
  app.use("/api/*", csrfOriginGuard({ appOrigin: TEST_ORIGIN }));
  app.route("/api/operator/auth", createOperatorAuthRoutes(authOpts));
  app.route("/api/operator/workload", createOperatorWorkloadRoutes(picOpsOpts));
  app.route("/api/operator/agencies", createOperatorAgenciesRoutes(picOpsOpts));
  app.route(
    "/api/operator/system-status",
    createOperatorSystemStatusRoutes(picOpsOpts),
  );
  app.route("/api/operator", createOperatorExportRoutes(picOpsOpts));
  app.route(
    "/api/public/recommendations",
    createPublicRecommendationsRoutes({
      store: picOpsStore,
      now,
      rateLimit: {
        limit: options?.publicRateLimit ?? 60,
        windowMs: 60_000,
        trustProxy: false,
        getDirectIp: () => "127.0.0.1",
      },
    }),
  );

  async function loginAs(username: string, password: string): Promise<string> {
    const res = await app.request("/api/operator/auth/login", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ username, password }),
    });
    expect(res.status).toBe(200);
    return extractCookiePair(res, "dev_operator");
  }

  return {
    app,
    picOpsStore,
    loginAs,
    setNow(ms: number) {
      currentNow = ms;
    },
  };
}

function collectObjectKeys(value: unknown, keys = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) collectObjectKeys(item, keys);
  } else if (typeof value === "object" && value !== null) {
    for (const [k, v] of Object.entries(value)) {
      keys.add(k);
      collectObjectKeys(v, keys);
    }
  }
  return keys;
}

describe("PIC-03: Workload, Agencies, System Status, CSV/WA Export, & Public Feed", () => {
  it("menegakkan 401 tanpa sesi, 403 non-admin untuk tulis instansi, 403 CSRF, dan tidak membocorkan auth di app utama", async () => {
    const { app, loginAs } = await setupPicOpsTestEnv();

    // Tanpa sesi -> semua endpoint operator wajib 401
    for (const path of [
      "/api/operator/workload",
      "/api/operator/agencies",
      "/api/operator/system-status",
      "/api/operator/export.csv",
      "/api/operator/export.json",
      "/api/operator/share-text",
    ]) {
      const res = await app.request(path);
      expect(res.status).toBe(401);
    }

    // Pastikan mount di realApp tidak mengganggu route publik / auth login
    const healthRes = await realApp.request("/api/health");
    expect(healthRes.status).toBe(200);
    const missingOriginLogin = await realApp.request("/api/operator/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "x", password: "y" }),
    });
    expect(missingOriginLogin.status).toBe(403);
    const badLogin = await realApp.request("/api/operator/auth/login", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(badLogin.status).toBe(400); // Bukan 401 dari middleware export!

    // Operator biasa boleh GET, tapi 403 saat POST/PATCH agencies
    const opCookie = await loginAs("operator1", "OperatorSandi123!");
    expect(
      (await app.request("/api/operator/agencies", { headers: { Cookie: opCookie } }))
        .status,
    ).toBe(200);
    expect(
      (await app.request("/api/operator/workload", { headers: { Cookie: opCookie } }))
        .status,
    ).toBe(200);

    const postAsOp = await app.request("/api/operator/agencies", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: opCookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "PMI",
        role: "Dapur umum dan bantuan kemanusiaan",
        keywords: ["dapur umum"],
        max_capacity: 10,
      }),
    });
    expect(postAsOp.status).toBe(403);

    const patchAsOp = await app.request("/api/operator/agencies/pic-polri", {
      method: "PATCH",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: opCookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ max_capacity: 10 }),
    });
    expect(patchAsOp.status).toBe(403);

    // CSRF origin asing -> 403
    const adminCookie = await loginAs("admin1", "AdminSandiKuat123!");
    const foreignOriginRes = await app.request("/api/operator/agencies", {
      method: "POST",
      headers: {
        Origin: "https://evil.example",
        Cookie: adminCookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "PMI",
        role: "Dapur umum",
        keywords: ["logistik"],
        max_capacity: 10,
      }),
    });
    expect(foreignOriginRes.status).toBe(403);

    // Route DELETE /api/operator/agencies/:id (khusus admin)
    const delRes = await app.request("/api/operator/agencies/pic-polri", {
      method: "DELETE",
      headers: { Origin: TEST_ORIGIN, Cookie: adminCookie },
    });
    expect(delRes.status).toBe(200);
    const delBody = (await delRes.json()) as { deleted: boolean };
    expect(typeof delBody.deleted).toBe("boolean");
  });

  it("GET /api/operator/workload menghitung active_count, critical_or_high_count, dan over_capacity hanya untuk is_current=1", async () => {
    const { app, picOpsStore, loginAs } = await setupPicOpsTestEnv();
    const opCookie = await loginAs("operator1", "OperatorSandi123!");

    // pic-polri punya maxCapacity = 2; beri 3 item current (2 Kritis/Tinggi, 1 Sedang) + 1 arsip
    picOpsStore.seedRecommendation(
      makeRec({ id: "VAR-SMR", priority: "Kritis", isCurrent: true }),
      makeAssignment({
        recommendationId: "VAR-SMR",
        primaryAgencyId: "pic-polri",
        priority: "Kritis",
        status: "approved",
      }),
    );
    picOpsStore.seedRecommendation(
      makeRec({ id: "VEN-1", category: "VEN", priority: "Tinggi", isCurrent: true }),
      makeAssignment({
        recommendationId: "VEN-1",
        primaryAgencyId: "pic-polri",
        priority: "Tinggi",
        status: "proposed",
      }),
    );
    picOpsStore.seedRecommendation(
      makeRec({ id: "VAR-BRM", priority: "Sedang", isCurrent: true }),
      makeAssignment({
        recommendationId: "VAR-BRM",
        primaryAgencyId: "pic-polri",
        priority: "Sedang",
        status: "needs_review",
      }),
    );
    picOpsStore.seedRecommendation(
      makeRec({ id: "VEN-ARSIP", category: "VEN", priority: "Kritis", isCurrent: false }),
      makeAssignment({
        recommendationId: "VEN-ARSIP",
        primaryAgencyId: "pic-polri",
        priority: "Kritis",
        status: "approved",
      }),
    );

    const res = await app.request("/api/operator/workload", {
      headers: { Cookie: opCookie },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      items: Array<{
        agency_id: string;
        active_count: number;
        critical_or_high_count: number;
        over_capacity: boolean;
      }>;
    };

    const polri = body.items.find((x) => x.agency_id === "pic-polri");
    expect(polri).toBeDefined();
    expect(polri?.active_count).toBe(3);
    expect(polri?.critical_or_high_count).toBe(2);
    expect(polri?.over_capacity).toBe(true);

    const bpbd = body.items.find((x) => x.agency_id === "pic-bpbd");
    expect(bpbd?.active_count).toBe(0);
    expect(bpbd?.over_capacity).toBe(false);
  });

  it("POST/PATCH /api/operator/agencies menegakkan validasi, duplikat nama 409, audit log, dan R-LAST-ACTIVE-AGENCY 409", async () => {
    const { app, picOpsStore, loginAs } = await setupPicOpsTestEnv();
    const adminCookie = await loginAs("admin1", "AdminSandiKuat123!");

    // Seed satu penugasan ke pic-bpbd agar membuktikan edit/nonaktif instansi tidak mengubah penugasan yang ada
    picOpsStore.seedRecommendation(
      makeRec({ id: "VAR-MRP" }),
      makeAssignment({
        recommendationId: "VAR-MRP",
        primaryAgencyId: "pic-bpbd",
        status: "approved",
      }),
    );

    // Create sukses
    const createRes = await app.request("/api/operator/agencies", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: adminCookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "PMI / Tagana Kemensos",
        role: "Layanan dapur umum, tenda pengungsian & psikososial",
        division: "Tanggap Darurat Sosial",
        region_focus: "Nasional",
        keywords: ["dapur umum", "pengungsi", "psikososial"],
        max_capacity: 15,
      }),
    });
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      agency: { id: string; name: string; active: boolean };
    };
    expect(createdBody.agency.id).toMatch(/^pic-pmi-tagana-kemensos-[a-z0-9]{4}$/);
    expect(createdBody.agency.active).toBe(true);

    // Duplikat nama case-insensitive -> 409
    const dupRes = await app.request("/api/operator/agencies", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: adminCookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "pmi / tagana kemensos",
        role: "Duplikat",
        keywords: ["logistik"],
        max_capacity: 5,
      }),
    });
    expect(dupRes.status).toBe(409);
    expect(((await dupRes.json()) as { error: string }).error).toBe(
      "AGENCY_NAME_TAKEN",
    );

    // Duplikat keyword -> 400
    const dupKwRes = await app.request("/api/operator/agencies", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: adminCookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Instansi Baru",
        role: "Peran Baru",
        keywords: ["SAR", "sar"],
        max_capacity: 5,
      }),
    });
    expect(dupKwRes.status).toBe(400);

    // Nonaktifkan pic-polri dan instansi baru masih boleh karena masih tersisa pic-bpbd
    for (const idToDeactivate of ["pic-polri", createdBody.agency.id]) {
      const r = await app.request(`/api/operator/agencies/${idToDeactivate}`, {
        method: "PATCH",
        headers: {
          Origin: TEST_ORIGIN,
          Cookie: adminCookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ active: false }),
      });
      expect(r.status).toBe(200);
    }

    // Sekarang tinggal pic-bpbd yang aktif -> menonaktifkannya wajib ditolak 409 LAST_ACTIVE_AGENCY
    const lastActiveRes = await app.request("/api/operator/agencies/pic-bpbd", {
      method: "PATCH",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: adminCookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ active: false }),
    });
    expect(lastActiveRes.status).toBe(409);
    expect(((await lastActiveRes.json()) as { error: string }).error).toBe(
      "LAST_ACTIVE_AGENCY",
    );

    // Audit log tercatat
    const logs = picOpsStore.getAuditLogs();
    expect(logs.some((l) => l.action === "agency_create")).toBe(true);
    expect(logs.some((l) => l.action === "agency_update")).toBe(true);
  });

  it("GET /api/operator/system-status menyembunyikan rahasia pada error dan melaporkan sync_state, llm, serta queue_length", async () => {
    const { app, picOpsStore, loginAs } = await setupPicOpsTestEnv({
      nowMs: Date.parse("2026-12-11T04:00:00Z"),
    });
    const opCookie = await loginAs("operator1", "OperatorSandi123!");

    picOpsStore.seedSyncStates([
      {
        job: "var",
        lastSuccessAt: new Date("2026-12-11T03:30:00Z"),
        lastAttemptAt: new Date("2026-12-11T03:30:00Z"),
        consecutiveFails: 0,
        lastError: null,
        notBefore: null,
      },
      {
        job: "ven",
        lastSuccessAt: new Date("2026-12-11T03:00:00Z"),
        lastAttemptAt: new Date("2026-12-11T03:55:00Z"),
        consecutiveFails: 3,
        lastError:
          "Gagal memanggil https://magma.vsi.esdm.go.id/api/login/stakeholder?secret_key=RAHASIA123 dengan Bearer abc.def",
        notBefore: new Date("2026-12-11T04:05:00Z"),
      },
    ]);
    picOpsStore.setLlmTodayRequests("2026-12-11", "ollama", 12);
    picOpsStore.seedRecommendation(makeRec({ id: "VAR-ANTRE" }), null, true);

    const res = await app.request("/api/operator/system-status", {
      headers: { Cookie: opCookie },
    });
    expect(res.status).toBe(200);
    const rawText = await res.text();
    expect(rawText).not.toContain("RAHASIA123");
    expect(rawText).not.toContain("abc.def");

    const body = JSON.parse(rawText) as {
      sync_state: Array<{ job: string; stale: boolean; consecutive_fails: number }>;
      llm: {
        provider: string;
        model: string | null;
        today_requests: number;
        daily_limit: number;
        available: boolean;
      };
      queue_length: number;
      sources: { stale: boolean; stale_sources: string[] };
    };

    expect(body.queue_length).toBe(1);
    expect(body.llm).toEqual({
      provider: "ollama",
      model: "gemma3",
      today_requests: 12,
      daily_limit: 200,
      available: true,
    });
    const venState = body.sync_state.find((s) => s.job === "ven");
    expect(venState?.stale).toBe(true);
    expect(venState?.consecutive_fails).toBe(3);
    expect(body.sources.stale).toBe(true);
    expect(body.sources.stale_sources).toContain("ven");
  });

  it("R-CSV (AC-06): meng-escape sel =SUM(A1), +, -, @, tab, CR dan menyertakan atribusi + disclaimer di export.csv/json/share-text", async () => {
    expect(sanitizeCsvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(sanitizeCsvCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(sanitizeCsvCell("-1+1")).toBe("'-1+1");
    expect(sanitizeCsvCell("@SUM(1+1)")).toBe("'@SUM(1+1)");
    expect(sanitizeCsvCell("\t=1")).toBe("'\t=1");

    const { app, picOpsStore, loginAs } = await setupPicOpsTestEnv();
    const opCookie = await loginAs("operator1", "OperatorSandi123!");

    picOpsStore.seedRecommendation(
      makeRec({
        id: "VAR-INJECT",
        title: "=SUM(A1)",
        location: "@evil",
        recommendationPts: ["+IMPORTXML(\"http://x\")"],
      }),
      makeAssignment({
        recommendationId: "VAR-INJECT",
        status: "approved",
        primaryAgencyId: "pic-polri",
        supportAgencyIds: ["pic-bpbd"],
      }),
    );
    picOpsStore.seedRecommendation(
      makeRec({
        id: "GEMPA-101",
        category: "GEMPA_BUMI",
        title: "Gempa Bumi Kab. Cianjur",
        location: "Kab. Cianjur",
        officialStatus: "M 5,6",
        magnitude: 5.6,
        tsunamiPotential: false,
        priority: "Tinggi",
      }),
      makeAssignment({
        recommendationId: "GEMPA-101",
        status: "proposed",
        origin: "rules",
        primaryAgencyId: "pic-bpbd",
        supportAgencyIds: [],
        priority: "Tinggi",
        slaTarget: "Cepat (< 4 jam)",
        approvedBy: null,
        approvedAt: null,
        approvedSnapshot: null,
      }),
    );

    // Default include_proposed=0 -> hanya VAR-INJECT yang approved
    const csvRes = await app.request("/api/operator/export.csv", {
      headers: { Cookie: opCookie },
    });
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");
    const csvText = await csvRes.text();
    const lines = csvText.trim().split("\n");
    expect(lines[0]).toContain("ID,Judul,Kategori,Lokasi");
    expect(lines[1]).toContain("MAGMA Indonesia, PVMBG");
    expect(lines[1]).toContain("bukan merupakan kanal peringatan resmi PVMBG");
    expect(lines).toHaveLength(3);
    expect(csvText).toContain("'=SUM(A1)");
    expect(csvText).toContain("'@evil");
    expect(csvText).not.toContain("GEMPA-101");

    // Helper buildExportCsv juga aman
    const csvDirect = buildExportCsv([], {
      provider: "MAGMA Indonesia, PVMBG",
      mode: "SNAPSHOT LOKAL",
      updated_at: "2026-12-11T03:50:00.000Z",
      stale: false,
      stale_sources: [],
      disclaimer: "Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG.",
      pic_disclaimer:
        "Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut.",
    });
    expect(csvDirect.split("\n")[1]).toContain("MAGMA Indonesia, PVMBG");

    // include_proposed=1 pada export.json & share-text -> GEMPA-101 ikut dan ditandai "(usulan, belum disetujui)"
    const jsonRes = await app.request(
      "/api/operator/export.json?include_proposed=1",
      { headers: { Cookie: opCookie } },
    );
    expect(jsonRes.status).toBe(200);
    const jsonBody = (await jsonRes.json()) as {
      total: number;
      items: Array<{ id: string }>;
      sources: { provider: string };
    };
    expect(jsonBody.total).toBe(2);
    expect(jsonBody.sources.provider).toBe("MAGMA Indonesia, PVMBG");

    const waRes = await app.request(
      "/api/operator/share-text?include_proposed=1",
      { headers: { Cookie: opCookie } },
    );
    expect(waRes.status).toBe(200);
    const waBody = (await waRes.json()) as {
      text: string;
      included: number;
      total: number;
      truncated: boolean;
    };
    expect(waBody.total).toBe(2);
    expect(waBody.truncated).toBe(false);
    expect(waBody.text).toContain("*Pembagian PIC — VULKAS*");
    expect(waBody.text).toContain("(usulan, belum disetujui)");
    expect(waBody.text).toContain("Disetujui — Budi Santoso");
    expect(waBody.text).toContain("M 5,6");

    // Uji batas 20 item pada share-text
    for (let i = 1; i <= 22; i += 1) {
      picOpsStore.seedRecommendation(
        makeRec({ id: `VEN-BATCH-${i}`, category: "VEN" }),
        makeAssignment({
          recommendationId: `VEN-BATCH-${i}`,
          status: "approved",
        }),
      );
    }
    const waBulkRes = await app.request("/api/operator/share-text", {
      headers: { Cookie: opCookie },
    });
    const waBulk = (await waBulkRes.json()) as {
      text: string;
      included: number;
      total: number;
      truncated: boolean;
    };
    expect(waBulk.included).toBe(20);
    expect(waBulk.total).toBe(23);
    expect(waBulk.truncated).toBe(true);
    expect(waBulk.text).toContain("…dan 3 lainnya. Lihat dasbor untuk daftar lengkap.");
  });

  it("AC-11 & AC-12: GET /api/public/recommendations* murni baca DB (tanpa fetch), hanya ekspos approved/needs_review, dan bersih dari field internal", async () => {
    const { app, picOpsStore } = await setupPicOpsTestEnv({
      publicRateLimit: 100,
    });

    // Item 1: approved
    picOpsStore.seedRecommendation(
      makeRec({
        id: "VAR-SMR",
        category: "VAR",
        publishedAt: new Date("2026-12-11T03:00:00Z"),
      }),
      makeAssignment({
        recommendationId: "VAR-SMR",
        status: "approved",
        primaryAgencyId: "pic-polri",
        supportAgencyIds: ["pic-bpbd"],
        reason: "RAHASIA_REASON",
        note: "RAHASIA_NOTE",
      }),
    );

    // Item 2: proposed (usulan mesin -> TIDAK BOLEH tampil ke publik)
    picOpsStore.seedRecommendation(
      makeRec({
        id: "VEN-PROPOSED",
        category: "VEN",
        publishedAt: new Date("2026-12-11T03:10:00Z"),
      }),
      makeAssignment({
        recommendationId: "VEN-PROPOSED",
        status: "proposed",
        origin: "llm",
        model: "gemma3",
        primaryAgencyId: "pic-polri",
        approvedBy: null,
        approvedAt: null,
        approvedSnapshot: null,
      }),
    );

    // Item 3: needs_review -> tampilkan snapshot terakhir disetujui + under_review: true
    picOpsStore.seedRecommendation(
      makeRec({
        id: "GT-REVIEW",
        category: "GERAKAN_TANAH",
        recommendationPts: ["Poin baru 1", "Poin baru 2"],
        publishedAt: new Date("2026-12-11T03:20:00Z"),
      }),
      makeAssignment({
        recommendationId: "GT-REVIEW",
        status: "needs_review",
        primaryAgencyId: "pic-bpbd",
        supportAgencyIds: ["pic-polri"],
        pointOwners: ["pic-bpbd"],
        extraActions: [],
        approvedSnapshot: {
          official_status: "Tanggapan Gerakan Tanah",
          recommendation_points: ["Poin lama yang disetujui"],
        },
      }),
    );

    // Item 4: arsip -> tidak muncul di list
    picOpsStore.seedRecommendation(
      makeRec({ id: "VEN-OLD", category: "VEN", isCurrent: false }),
      makeAssignment({ recommendationId: "VEN-OLD", status: "approved" }),
    );

    // AC-11: stub global fetch untuk memastikan endpoint publik tidak pernah memanggil keluar
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error("Endpoint publik dilarang melakukan request keluar!");
    }) as unknown as typeof fetch;

    try {
      const listRes = await app.request(
        "/api/public/recommendations?category=VAR,VEN,GERAKAN_TANAH",
      );
      expect(listRes.status).toBe(200);
      const rawJson = await listRes.text();
      const parsed = JSON.parse(rawJson) as {
        items: Array<{
          id: string;
          assignment: {
            primary_agency: { name: string; role: string };
            support_agencies: string[];
            actions: string[];
            approved_on: string | null;
            under_review: boolean;
          } | null;
        }>;
        page_size: number;
        total: number;
        sources: { provider: string; pic_disclaimer: string };
      };

      expect(parsed.page_size).toBe(PUBLIC_RECOMMENDATIONS_PAGE_SIZE);
      expect(parsed.total).toBe(3);
      expect(parsed.items.map((i) => i.id)).toEqual([
        "GT-REVIEW",
        "VEN-PROPOSED",
        "VAR-SMR",
      ]);

      const proposedItem = parsed.items.find((i) => i.id === "VEN-PROPOSED");
      expect(proposedItem?.assignment).toBeNull();

      const reviewItem = parsed.items.find((i) => i.id === "GT-REVIEW");
      expect(reviewItem?.assignment?.under_review).toBe(true);
      expect(reviewItem?.assignment?.actions).toEqual([
        "[BNPB / BPBD] Poin lama yang disetujui",
      ]);

      const approvedItem = parsed.items.find((i) => i.id === "VAR-SMR");
      expect(approvedItem?.assignment?.under_review).toBe(false);
      expect(approvedItem?.assignment?.approved_on).toBe("2026-12-11");
      expect(approvedItem?.assignment?.actions).toEqual([
        "[Polri (Kepolisian)] Masyarakat tidak beraktivitas di radius 5 km.",
        "[BNPB / BPBD] Siapkan posko darurat.",
      ]);

      // Detail endpoint
      const detailRes = await app.request("/api/public/recommendations/VAR-SMR");
      expect(detailRes.status).toBe(200);
      const detailRaw = await detailRes.text();
      const detailObj = JSON.parse(detailRaw) as {
        recommendation: Record<string, unknown>;
      };

      // AC-12: Verifikasi nol kebocoran field & nilai internal operator
      for (const payload of [parsed, detailObj]) {
        const keys = collectObjectKeys(payload);
        for (const forbidden of [
          "priority",
          "sla",
          "sla_target",
          "reason",
          "note",
          "origin",
          "model",
          "approved_by",
          "updated_by",
          "added_by",
          "operator",
          "operator_name",
          "content_hash",
          "pending_in_queue",
          "version",
          "based_on_hash",
          "approved_snapshot",
        ]) {
          expect(keys.has(forbidden)).toBe(false);
        }
      }

      for (const text of [rawJson, detailRaw]) {
        expect(text).not.toContain("RAHASIA_REASON");
        expect(text).not.toContain("RAHASIA_NOTE");
        expect(text).not.toContain("Budi Santoso");
        expect(text).not.toContain("Admin Pusdalops Rahasia");
        expect(text).not.toContain("Segera (< 1 jam)");
      }
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("GET /api/public/recommendations menegakkan paginasi 30 item & rate limit 429", async () => {
    const { app, picOpsStore } = await setupPicOpsTestEnv({
      publicRateLimit: 3,
    });

    for (let i = 1; i <= 35; i += 1) {
      picOpsStore.seedRecommendation(
        makeRec({
          id: `GEMPA-${String(i).padStart(2, "0")}`,
          category: "GEMPA_BUMI",
          publishedAt: new Date(Date.parse("2026-12-11T00:00:00Z") + i * 60_000),
        }),
      );
    }

    const p1 = await app.request("/api/public/recommendations?page=1");
    expect(p1.status).toBe(200);
    const b1 = (await p1.json()) as {
      items: unknown[];
      total: number;
      total_pages: number;
    };
    expect(b1.total).toBe(35);
    expect(b1.total_pages).toBe(2);
    expect(b1.items).toHaveLength(30);

    const p2 = await app.request("/api/public/recommendations?page=2");
    expect(p2.status).toBe(200);
    expect(((await p2.json()) as { items: unknown[] }).items).toHaveLength(5);

    // Request ke-3 masih boleh (limit=3)
    expect((await app.request("/api/public/recommendations?page=1")).status).toBe(
      200,
    );
    // Request ke-4 melebihi batas -> 429
    const limited = await app.request("/api/public/recommendations?page=1");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
  });
});
