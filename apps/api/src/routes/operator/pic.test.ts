import { describe, expect, it } from "bun:test";
import { sourcesSchema } from "@vulkas/shared";
import { Hono } from "hono";
import { csrfOriginGuard, securityHeaders } from "../../middleware";
import { createOperatorAuthRoutes } from "./auth";
import { hashOperatorPassword } from "./password";
import {
  createOperatorAssignmentsRoutes,
  createOperatorProposalsRoutes,
  createOperatorRecommendationsRoutes,
} from "./pic";
import { createMemoryOperatorPicStore } from "./pic-store";
import { createMemoryOperatorAuthStore } from "./store";

const APP_ORIGIN = "http://localhost:4321";

function createTestHarness(opts?: {
  now?: () => number;
  proposalsRateLimit?: number;
}) {
  const authStore = createMemoryOperatorAuthStore();
  const picStore = createMemoryOperatorPicStore();
  const now = opts?.now ?? (() => Date.UTC(2026, 11, 12, 6, 0, 0));

  const app = new Hono();
  app.use("*", securityHeaders());
  app.use("/api/*", csrfOriginGuard({ appOrigin: APP_ORIGIN }));
  app.route(
    "/api/operator/auth",
    createOperatorAuthRoutes({ store: authStore, isProd: false, now }),
  );
  app.route(
    "/api/operator/recommendations",
    createOperatorRecommendationsRoutes({
      store: authStore,
      picStore,
      isProd: false,
      now,
    }),
  );
  app.route(
    "/api/operator/assignments",
    createOperatorAssignmentsRoutes({
      store: authStore,
      picStore,
      isProd: false,
      now,
    }),
  );
  app.route(
    "/api/operator/proposals",
    createOperatorProposalsRoutes({
      store: authStore,
      picStore,
      isProd: false,
      now,
      proposalsRateLimit: opts?.proposalsRateLimit ?? 10,
    }),
  );

  return { app, authStore, picStore };
}

async function seedAndLoginOperator(
  app: Hono,
  authStore: ReturnType<typeof createMemoryOperatorAuthStore>,
  picStore: ReturnType<typeof createMemoryOperatorPicStore>,
  username: string,
  displayName: string,
  role: "admin" | "operator" = "operator",
): Promise<{ id: string; cookie: string }> {
  const password = "PusdalopsPassword!2026";
  const passwordHash = await hashOperatorPassword(password);
  const op = await authStore.createOperator({
    username,
    displayName,
    passwordHash,
    role,
  });
  picStore.operators.set(op.id, {
    id: op.id,
    username: op.username,
    displayName: op.displayName,
    role: op.role,
  });

  const loginRes = await app.request("/api/operator/auth/login", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: APP_ORIGIN,
    },
    body: JSON.stringify({ username, password }),
  });
  expect(loginRes.status).toBe(200);
  const setCookie = loginRes.headers.get("set-cookie") ?? "";
  const cookiePair = setCookie.split(";")[0] ?? "";
  expect(cookiePair).toContain("dev_operator=");
  return { id: op.id, cookie: cookiePair };
}

function seedSampleData(
  picStore: ReturnType<typeof createMemoryOperatorPicStore>,
) {
  const baseDate = new Date("2026-12-12T05:00:00Z");

  picStore.syncStates.push({
    job: "var",
    lastSuccessAt: new Date("2026-12-12T05:45:00Z"),
    consecutiveFails: 0,
  });

  picStore.recommendations.set("VAR-SMR", {
    id: "VAR-SMR",
    category: "VAR",
    sourceRef: "202612120600",
    title: "Laporan Aktivitas G. Semeru",
    location: "Lumajang, Jawa Timur",
    province: "Jawa Timur",
    lat: -8.108,
    lng: 112.922,
    officialStatus: "Level III (Siaga)",
    officialStatusSince: "2026-07-14",
    volcanoCode: "SMR",
    magnitude: null,
    depthKm: null,
    tsunamiPotential: null,
    publishedAt: new Date("2026-12-12T04:00:00Z"),
    publishedTz: "WIB",
    reporter: "Petugas Pos PGA",
    recommendationText:
      "1. Tidak beraktivitas dalam radius 5 km.\n2. Gunakan masker bila terjadi hujan abu.",
    recommendationPts: [
      "1. Tidak beraktivitas dalam radius 5 km.",
      "2. Gunakan masker bila terjadi hujan abu.",
    ],
    sourceUrl: "https://magma.esdm.go.id/var/smr",
    priority: "Tinggi",
    contentHash: "hash-smr-1",
    isCurrent: true,
    fetchedAt: baseDate,
  });
  picStore.assignments.set("VAR-SMR", {
    recommendationId: "VAR-SMR",
    status: "proposed",
    origin: "rules",
    model: null,
    basedOnHash: "hash-smr-1",
    primaryAgencyId: "pic-pvmbg",
    supportAgencyIds: ["pic-polri", "pic-kemenkes"],
    priority: "Tinggi",
    slaTarget: "Cepat (< 4 jam)",
    pointOwners: ["pic-polri", "pic-kemenkes"],
    extraActions: [],
    reason: "Dipetakan sesuai kata kunci mandat.",
    note: null,
    approvedSnapshot: null,
    version: 1,
    approvedBy: null,
    approvedAt: null,
    updatedBy: null,
    updatedAt: baseDate,
  });

  picStore.recommendations.set("VEN-001", {
    id: "VEN-001",
    category: "VEN",
    sourceRef: "001",
    title: "Informasi Letusan G. Lewotobi",
    location: "Flores Timur",
    province: "NTT",
    lat: -8.54,
    lng: 122.77,
    officialStatus: "Level IV (Awas)",
    officialStatusSince: null,
    volcanoCode: "LEW",
    magnitude: null,
    depthKm: null,
    tsunamiPotential: null,
    publishedAt: new Date("2026-12-12T05:30:00Z"),
    publishedTz: "WITA",
    reporter: "Pengamat Lewotobi",
    recommendationText: "1. Evakuasi warga di radius 7 km.",
    recommendationPts: ["1. Evakuasi warga di radius 7 km."],
    sourceUrl: null,
    priority: "Kritis",
    contentHash: "hash-ven-1",
    isCurrent: true,
    fetchedAt: baseDate,
  });
  picStore.assignments.set("VEN-001", {
    recommendationId: "VEN-001",
    status: "needs_review",
    origin: "operator",
    model: null,
    basedOnHash: "hash-ven-old",
    primaryAgencyId: "pic-basarnas",
    supportAgencyIds: ["pic-bpbd"],
    priority: "Kritis",
    slaTarget: "Segera (< 1 jam)",
    pointOwners: ["pic-basarnas"],
    extraActions: [],
    reason: "Evakuasi mendesak.",
    note: "Sudah koordinasi posko.",
    approvedSnapshot: {
      official_status: "Level IV (Awas)",
      recommendation_points: ["1. Evakuasi warga di radius 5 km."],
    },
    version: 2,
    approvedBy: null,
    approvedAt: new Date("2026-12-12T03:00:00Z"),
    updatedBy: null,
    updatedAt: baseDate,
  });

  picStore.recommendations.set("GEMPA-001", {
    id: "GEMPA-001",
    category: "GEMPA_BUMI",
    sourceRef: "g1",
    title: "Gempa Selatan Jawa",
    location: "Pacitan",
    province: "Jawa Timur",
    lat: -8.5,
    lng: 111.1,
    officialStatus: "Gempa M 5.8",
    officialStatusSince: null,
    volcanoCode: null,
    magnitude: 5.8,
    depthKm: 15,
    tsunamiPotential: false,
    publishedAt: new Date("2026-12-12T02:00:00Z"),
    publishedTz: "WIB",
    reporter: null,
    recommendationText: "1. Waspada gempa susulan.",
    recommendationPts: ["1. Waspada gempa susulan."],
    sourceUrl: null,
    priority: "Tinggi",
    contentHash: "hash-eq-1",
    isCurrent: true,
    fetchedAt: baseDate,
  });
  picStore.assignments.set("GEMPA-001", {
    recommendationId: "GEMPA-001",
    status: "approved",
    origin: "llm",
    model: "qwen2.5:7b",
    basedOnHash: "hash-eq-1",
    primaryAgencyId: "pic-bmkg",
    supportAgencyIds: ["pic-bpbd"],
    priority: "Tinggi",
    slaTarget: "Cepat (< 4 jam)",
    pointOwners: ["pic-bmkg"],
    extraActions: [],
    reason: "Pemantauan gempa susulan.",
    note: null,
    approvedSnapshot: {
      official_status: "Gempa M 5.8",
      recommendation_points: ["1. Waspada gempa susulan."],
    },
    version: 1,
    approvedBy: null,
    approvedAt: baseDate,
    updatedBy: null,
    updatedAt: baseDate,
  });

  // Item baru tanpa assignment (pending_proposal)
  picStore.recommendations.set("GT-001", {
    id: "GT-001",
    category: "GERAKAN_TANAH",
    sourceRef: "gt1",
    title: "Gerakan Tanah Cianjur",
    location: "Cianjur",
    province: "Jawa Barat",
    lat: -6.8,
    lng: 107.1,
    officialStatus: "Tanggapan Gerakan Tanah",
    officialStatusSince: null,
    volcanoCode: null,
    magnitude: null,
    depthKm: null,
    tsunamiPotential: null,
    publishedAt: new Date("2026-12-12T01:00:00Z"),
    publishedTz: "WIB",
    reporter: null,
    recommendationText: "1. Siapkan relokasi warga.",
    recommendationPts: ["1. Siapkan relokasi warga."],
    sourceUrl: null,
    priority: "Tinggi",
    contentHash: "hash-gt-1",
    isCurrent: true,
    fetchedAt: baseDate,
  });

  // Item arsip (isCurrent = false)
  picStore.recommendations.set("GEMPA-OLD", {
    id: "GEMPA-OLD",
    category: "GEMPA_BUMI",
    sourceRef: "g-old",
    title: "Gempa Lama",
    location: "Maluku",
    province: "Maluku",
    lat: -7.0,
    lng: 130.0,
    officialStatus: "Gempa M 5.0",
    officialStatusSince: null,
    volcanoCode: null,
    magnitude: 5.0,
    depthKm: 100,
    tsunamiPotential: false,
    publishedAt: new Date("2026-10-01T00:00:00Z"),
    publishedTz: "WIT",
    reporter: null,
    recommendationText: "1. Tetap tenang.",
    recommendationPts: ["1. Tetap tenang."],
    sourceUrl: null,
    priority: "Sedang",
    contentHash: "hash-old",
    isCurrent: false,
    fetchedAt: baseDate,
  });
  picStore.assignments.set("GEMPA-OLD", {
    recommendationId: "GEMPA-OLD",
    status: "proposed",
    origin: "rules",
    model: null,
    basedOnHash: "hash-old",
    primaryAgencyId: "pic-bmkg",
    supportAgencyIds: [],
    priority: "Sedang",
    slaTarget: "Terjadwal (< 24 jam)",
    pointOwners: ["pic-bmkg"],
    extraActions: [],
    reason: "Arsip.",
    note: null,
    approvedSnapshot: null,
    version: 1,
    approvedBy: null,
    approvedAt: null,
    updatedBy: null,
    updatedAt: baseDate,
  });
}

describe("PIC-02: Endpoint Antrean Rekomendasi, Detail Audit, Persetujuan, & Edit Penugasan", () => {
  it("AC-08 & AC-10: menolak akses tanpa sesi operator (401), cookie warga (401), dan Origin asing (403)", async () => {
    const { app, picStore } = createTestHarness();
    seedSampleData(picStore);

    const anonHeaders = { cookie: "dev_citizen=fake-citizen; dev_circle=fake-circle" };
    expect(
      (await app.request("/api/operator/recommendations", { headers: anonHeaders })).status,
    ).toBe(401);
    expect(
      (await app.request("/api/operator/recommendations/VAR-SMR", { headers: anonHeaders })).status,
    ).toBe(401);
    expect(
      (
        await app.request("/api/operator/assignments/VAR-SMR/approve", {
          method: "POST",
          headers: { ...anonHeaders, origin: APP_ORIGIN, "content-type": "application/json" },
          body: JSON.stringify({ version: 1 }),
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await app.request("/api/operator/proposals", {
          method: "POST",
          headers: { ...anonHeaders, origin: APP_ORIGIN, "content-type": "application/json" },
          body: JSON.stringify({ recommendation_ids: ["VAR-SMR"] }),
        })
      ).status,
    ).toBe(401);

    // Foreign Origin -> 403 CSRF
    const badOrigin = await app.request("/api/operator/assignments/VAR-SMR/approve", {
      method: "POST",
      headers: { origin: "https://evil.example", "content-type": "application/json" },
      body: JSON.stringify({ version: 1 }),
    });
    expect(badOrigin.status).toBe(403);
  });

  it("GET /api/operator/recommendations: menyaring queue/multi-category/priority/agency/q/archived, mengurutkan antrean, & hitung ringkasan", async () => {
    const { app, authStore, picStore } = createTestHarness();
    seedSampleData(picStore);
    const { cookie } = await seedAndLoginOperator(app, authStore, picStore, "op1", "Operator 1");

    // Default active list: urut needs_review (VEN-001) -> proposed (VAR-SMR) -> pending_proposal (GT-001) -> approved (GEMPA-001)
    const listRes = await app.request("/api/operator/recommendations", {
      headers: { cookie },
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      items: Array<{
        id: string;
        depth_km: number | null;
        recommendation_snippet: string;
        assignment: { approved_by_name: string | null; approved_at: string | null } | null;
      }>;
      counts: {
        by_queue: Record<string, number>;
        by_category: Record<string, number>;
        proposed_critical_high: number;
      };
      total: number;
      sources: unknown;
    };
    expect(listBody.total).toBe(4);
    expect(listBody.items.map((i) => i.id)).toEqual([
      "VEN-001",
      "VAR-SMR",
      "GT-001",
      "GEMPA-001",
    ]);
    expect(listBody.items[1]?.recommendation_snippet).toContain(
      "Tidak beraktivitas dalam radius 5 km",
    );
    expect(listBody.items[3]?.depth_km).toBe(15);
    expect(listBody.counts.by_queue).toEqual({
      needs_review: 1,
      proposed: 1,
      pending_proposal: 1,
      approved: 1,
      all: 4,
    });
    expect(listBody.counts.by_category).toEqual({
      VAR: 1,
      VEN: 1,
      GERAKAN_TANAH: 1,
      GEMPA_BUMI: 1,
    });
    expect(listBody.counts.proposed_critical_high).toBe(1);
    expect(sourcesSchema.safeParse(listBody.sources).success).toBe(true);

    // Multi-category + agency + q filter
    const filteredRes = await app.request(
      "/api/operator/recommendations?category=VAR,VEN&priority=Tinggi&agency=pic-pvmbg&q=Semeru",
      { headers: { cookie } },
    );
    expect(filteredRes.status).toBe(200);
    const filteredBody = (await filteredRes.json()) as { items: Array<{ id: string }> };
    expect(filteredBody.items.map((i) => i.id)).toEqual(["VAR-SMR"]);

    // Archived=1 hanya mengembalikan arsip
    const archRes = await app.request("/api/operator/recommendations?archived=1", {
      headers: { cookie },
    });
    const archBody = (await archRes.json()) as { items: Array<{ id: string }> };
    expect(archBody.items.map((i) => i.id)).toEqual(["GEMPA-OLD"]);

    // Invalid enum query -> 400
    const badQueue = await app.request("/api/operator/recommendations?queue=invalid", {
      headers: { cookie },
    });
    expect(badQueue.status).toBe(400);
  });

  it("GET /api/operator/recommendations/:id: mengembalikan detail lengkap, beban PIC utama, & maksimal 20 audit_logs", async () => {
    const { app, authStore, picStore } = createTestHarness();
    seedSampleData(picStore);
    const { cookie } = await seedAndLoginOperator(app, authStore, picStore, "op1", "Operator 1");

    // Tambahkan 25 entri audit log untuk VAR-SMR -> hanya 20 terbaru yang kembali
    for (let i = 1; i <= 25; i += 1) {
      picStore.auditLogs.push({
        id: String(i),
        at: new Date(Date.UTC(2026, 11, 12, 0, i, 0)),
        operatorId: null,
        operatorName: "Sistem",
        action: "propose",
        target: "VAR-SMR",
        detail: { seq: i },
      });
    }

    const res = await app.request("/api/operator/recommendations/VAR-SMR", {
      headers: { cookie },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      recommendation: { id: string; recommendation_points: string[] };
      assignment: { primary_agency_id: string; point_owners_resolved: Array<{ agency_id: string | null }> };
      primary_workload: { agency_id: string; active_count: number; max_capacity: number };
      history: Array<{ detail: { seq: number } }>;
      sources: unknown;
    };
    expect(body.recommendation.id).toBe("VAR-SMR");
    expect(body.recommendation.recommendation_points).toHaveLength(2);
    expect(body.assignment.point_owners_resolved[0]?.agency_id).toBe("pic-polri");
    expect(body.primary_workload).toMatchObject({
      agency_id: "pic-pvmbg",
      active_count: 1,
      max_capacity: 25,
    });
    expect(body.history).toHaveLength(20);
    expect(body.history[0]?.detail.seq).toBe(25);
    expect(sourcesSchema.safeParse(body.sources).success).toBe(true);

    expect(
      (await app.request("/api/operator/recommendations/INVALID!", { headers: { cookie } })).status,
    ).toBe(400);
    expect(
      (await app.request("/api/operator/recommendations/VAR-NOPE", { headers: { cookie } })).status,
    ).toBe(404);
  });

  it("AC-14 & PUT/approve: dua penyimpanan memakai version lama ditolak 409 VERSION_CONFLICT beserta info pengubah & seluruh aksi tercatat di audit_logs", async () => {
    const { app, authStore, picStore } = createTestHarness();
    seedSampleData(picStore);
    const opA = await seedAndLoginOperator(app, authStore, picStore, "op-a", "Budi Pusdalops");
    const opB = await seedAndLoginOperator(app, authStore, picStore, "op-b", "Sari Pusdalops");

    // Nonaktifkan 1 instansi untuk menguji proteksi instansi nonaktif pada PUT
    const pupr = picStore.agencies.get("pic-pupr")!;
    picStore.agencies.set("pic-pupr", { ...pupr, active: false });

    // 1. Validasi point_owners length & instansi nonaktif baru -> 400
    const badLen = await app.request("/api/operator/assignments/VAR-SMR", {
      method: "PUT",
      headers: {
        cookie: opA.cookie,
        origin: APP_ORIGIN,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        version: 1,
        primary_agency_id: "pic-pvmbg",
        support_agency_ids: ["pic-polri"],
        priority: "Tinggi",
        sla_target: "Cepat (< 4 jam)",
        point_owners: ["pic-polri"], // seharusnya 2
        extra_actions: [],
        note: null,
      }),
    });
    expect(badLen.status).toBe(400);

    const inactiveAgencyPut = await app.request("/api/operator/assignments/VAR-SMR", {
      method: "PUT",
      headers: {
        cookie: opA.cookie,
        origin: APP_ORIGIN,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        version: 1,
        primary_agency_id: "pic-pupr",
        support_agency_ids: [],
        priority: "Tinggi",
        sla_target: "Cepat (< 4 jam)",
        point_owners: ["pic-polri", "pic-kemenkes"],
        extra_actions: [],
        note: null,
      }),
    });
    expect(inactiveAgencyPut.status).toBe(400);

    // 2. Simulasi dua operator membaca version=1 bersamaan lalu sama-sama menyimpan PUT
    const payload = (primary: string, note: string) =>
      JSON.stringify({
        version: 1,
        primary_agency_id: primary,
        support_agency_ids: ["pic-bpbd"],
        priority: "Kritis",
        sla_target: "Segera (< 1 jam)",
        point_owners: ["pic-polri", "pic-kemenkes"],
        extra_actions: [
          { agency_id: "pic-kemenkes", text: "Siapkan masker N95 di posko." },
        ],
        note,
      });

    const [resA, resB] = await Promise.all([
      app.request("/api/operator/assignments/VAR-SMR", {
        method: "PUT",
        headers: {
          cookie: opA.cookie,
          origin: APP_ORIGIN,
          "content-type": "application/json",
        },
        body: payload("pic-basarnas", "Disimpan Budi"),
      }),
      app.request("/api/operator/assignments/VAR-SMR", {
        method: "PUT",
        headers: {
          cookie: opB.cookie,
          origin: APP_ORIGIN,
          "content-type": "application/json",
        },
        body: payload("pic-tni", "Disimpan Sari"),
      }),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([200, 409]);

    const conflictRes = resA.status === 409 ? resA : resB;
    const winnerId = resA.status === 200 ? opA.id : opB.id;
    const winnerName = resA.status === 200 ? "Budi Pusdalops" : "Sari Pusdalops";

    const conflictBody = (await conflictRes.json()) as {
      error: string;
      current_version: number;
      updated_by: string;
      updated_by_name: string;
      updated_at: string;
    };
    expect(conflictBody.error).toBe("VERSION_CONFLICT");
    expect(conflictBody.current_version).toBe(2);
    expect(conflictBody.updated_by).toBe(winnerId);
    expect(conflictBody.updated_by_name).toBe(winnerName);
    expect(conflictBody.updated_at).toBeTruthy();

    // 3. Approve ulang dengan version lama=1 juga ditolak 409 VERSION_CONFLICT
    const staleApprove = await app.request("/api/operator/assignments/VAR-SMR/approve", {
      method: "POST",
      headers: {
        cookie: opB.cookie,
        origin: APP_ORIGIN,
        "content-type": "application/json",
      },
      body: JSON.stringify({ version: 1 }),
    });
    expect(staleApprove.status).toBe(409);

    // 4. Approve pada VEN-001 (needs_review, version 2) berhasil & update version -> 3
    const approveVen = await app.request("/api/operator/assignments/VEN-001/approve", {
      method: "POST",
      headers: {
        cookie: opA.cookie,
        origin: APP_ORIGIN,
        "content-type": "application/json",
      },
      body: JSON.stringify({ version: 2 }),
    });
    expect(approveVen.status).toBe(200);
    const approveBody = (await approveVen.json()) as {
      assignment: {
        status: string;
        version: number;
        approved_snapshot: { official_status: string };
      };
    };
    expect(approveBody.assignment.status).toBe("approved");
    expect(approveBody.assignment.version).toBe(3);
    expect(approveBody.assignment.approved_snapshot.official_status).toBe(
      "Level IV (Awas)",
    );

    // 5. Approve pada item arsip ditolak 409 ARCHIVED
    const archivedApprove = await app.request("/api/operator/assignments/GEMPA-OLD/approve", {
      method: "POST",
      headers: {
        cookie: opA.cookie,
        origin: APP_ORIGIN,
        "content-type": "application/json",
      },
      body: JSON.stringify({ version: 1 }),
    });
    expect(archivedApprove.status).toBe(409);
    expect(((await archivedApprove.json()) as { error: string }).error).toBe("ARCHIVED");

    // Cek audit_logs mencatat edit & approve
    expect(picStore.auditLogs.some((a) => a.target === "VAR-SMR" && a.action === "edit")).toBe(true);
    expect(picStore.auditLogs.some((a) => a.target === "VEN-001" && a.action === "approve")).toBe(true);
  });

  it("POST /api/operator/assignments/approve-bulk & POST /api/operator/proposals + rate limit", async () => {
    const { app, authStore, picStore } = createTestHarness({ proposalsRateLimit: 2 });
    seedSampleData(picStore);
    const { cookie } = await seedAndLoginOperator(app, authStore, picStore, "op1", "Operator 1");

    // approve-bulk hanya menyetujui 'proposed' dengan version cocok (VAR-SMR);
    // VEN-001 (needs_review), GEMPA-001 (approved), GEMPA-OLD (archived), VAR-NOPE (not found) masuk skipped
    const bulkRes = await app.request("/api/operator/assignments/approve-bulk", {
      method: "POST",
      headers: {
        cookie,
        origin: APP_ORIGIN,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        items: [
          { id: "VAR-SMR", version: 1 },
          { id: "VEN-001", version: 2 },
          { id: "GEMPA-001", version: 1 },
          { id: "GEMPA-OLD", version: 1 },
          { id: "VAR-NOPE", version: 1 },
        ],
      }),
    });
    expect(bulkRes.status).toBe(200);
    const bulkBody = (await bulkRes.json()) as {
      approved: string[];
      skipped: Array<{ id: string; error: string }>;
    };
    expect(bulkBody.approved).toEqual(["VAR-SMR"]);
    expect(bulkBody.skipped.map((s) => `${s.id}:${s.error}`)).toEqual([
      "VEN-001:INVALID_STATUS",
      "GEMPA-001:INVALID_STATUS",
      "GEMPA-OLD:ARCHIVED",
      "VAR-NOPE:NOT_FOUND",
    ]);

    // POST /api/operator/proposals: include_approved=false melewati VAR-SMR & GEMPA-001, mengantrekan GT-001
    const prop1 = await app.request("/api/operator/proposals", {
      method: "POST",
      headers: {
        cookie,
        origin: APP_ORIGIN,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        recommendation_ids: ["VAR-SMR", "GT-001", "GEMPA-OLD"],
        include_approved: false,
      }),
    });
    expect(prop1.status).toBe(202);
    expect(await prop1.json()).toEqual({ queued: 1, skipped: 2 });
    expect(picStore.proposalQueue.has("GT-001")).toBe(true);

    // include_approved=true ikut mengantrekan VAR-SMR
    const prop2 = await app.request("/api/operator/proposals", {
      method: "POST",
      headers: {
        cookie,
        origin: APP_ORIGIN,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        recommendation_ids: ["VAR-SMR"],
        include_approved: true,
      }),
    });
    expect(prop2.status).toBe(202);
    expect(await prop2.json()).toEqual({ queued: 1, skipped: 0 });

    // Panggilan ke-3 melebihi proposalsRateLimit=2 -> 429 RATE_LIMITED
    const prop3 = await app.request("/api/operator/proposals", {
      method: "POST",
      headers: {
        cookie,
        origin: APP_ORIGIN,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        recommendation_ids: ["GT-001"],
      }),
    });
    expect(prop3.status).toBe(429);
    expect(prop3.headers.get("retry-after")).toBeTruthy();
  });
});
