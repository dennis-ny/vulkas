import { createPostmanSyncDataProvider, loadPostmanEndpointList } from "../worker/postman.fixture";
import { describe, expect, it } from "bun:test";
import {
  createLlmClient,
  createMemoryLlmUsageStore,
  type LlmLogger,
} from "../llm";
import { AGENCY_SEEDS } from "../seed/agencies";
import {
  cleanRecommendationText,
  computeEarthquakePriority,
  computeGroundMovementPriority,
  computeRecommendationHash,
  computeSlaTarget,
  computeVarPriority,
  computeVenPriority,
  createMagmaSyncWorker,
  createMemorySyncStorage,
  extractRecommendationPoints,
  mapEarthquakeToRecommendation,
  mapGroundMovementToRecommendation,
  mapVarToRecommendation,
  mapVenToRecommendation,
  type SyncDataProvider,
  type SyncWorkerLogger,
} from "../worker";
import {
  assignLocally,
  proposeAssignments,
  type PicAgency,
  type PicAssignmentCandidate,
} from "./assignment-engine";

function getSeededAgencies(): PicAgency[] {
  return AGENCY_SEEDS.map((a) => ({
    id: a.id,
    name: a.name,
    role: a.role,
    division: a.division ?? null,
    keywords: Array.isArray(a.keywords)
      ? a.keywords.filter((k): k is string => typeof k === "string")
      : [],
    regionFocus: a.regionFocus ?? null,
    maxCapacity: a.maxCapacity,
    active: true,
  }));
}

function createSilentLlmLogger(): LlmLogger {
  return { warn: () => {}, error: () => {} };
}

function createSilentWorkerLogger(): SyncWorkerLogger {
  return { info: () => {}, warn: () => {}, error: () => {} };
}

describe("PIC-01: Normalisasi Lintas Domain (AC-01, AC-02, AC-03)", () => {
  it("AC-01: memetakan seluruh fixture Postman VAR, VEN, Gerakan Tanah, & Gempa Bumi termasuk R-ID, R-CLEAN, R-POINTS", () => {
    const now = new Date("2026-12-12T05:00:00Z");

    const rawVars = loadPostmanEndpointList("/api/v2/volcano/var");
    const mappedVars = rawVars
      .map((r) => mapVarToRecommendation(r, now))
      .filter((x): x is NonNullable<typeof x> => x !== null);
    expect(mappedVars).toHaveLength(69);

    const smrVar = mappedVars.find((v) => v.volcanoCode === "SMR");
    expect(smrVar).toBeDefined();
    expect(smrVar?.recommendation.id).toBe("VAR-SMR");
    expect(smrVar?.recommendation.isCurrent).toBe(true);
    expect(smrVar?.recommendation.recommendationPts).toHaveLength(3);
    expect(smrVar?.recommendation.recommendationPts[0]).toMatch(/^1\.\s+Tidak melakukan/);

    const rawVens = loadPostmanEndpointList("/api/v2/volcano/ven");
    const mappedVens = rawVens
      .map((r) => mapVenToRecommendation(r, now))
      .filter((x): x is NonNullable<typeof x> => x !== null);
    expect(mappedVens.length).toBeGreaterThan(0);
    expect(mappedVens[0]!.recommendation.id).toMatch(/^VEN-/);

    const rawGts = loadPostmanEndpointList("/api/v2/ground-movement");
    const mappedGts = rawGts
      .map((r) => mapGroundMovementToRecommendation(r, now))
      .filter((x): x is NonNullable<typeof x> => x !== null);
    expect(mappedGts.length).toBeGreaterThan(0);
    expect(mappedGts[0]!.id).toMatch(/^GT-/);

    const rawEqs = loadPostmanEndpointList("/api/v2/earthquake-tsunami");
    const mappedEqs = rawEqs
      .map((r) => mapEarthquakeToRecommendation(r, now))
      .filter((x): x is NonNullable<typeof x> => x !== null);
    expect(mappedEqs.length).toBeGreaterThan(0);
    expect(mappedEqs[0]!.id).toMatch(/^GEMPA-/);
    // Gempa tanpa iso_datetime memakai time_zone WIB (+07:00): 07:53:11 WIB = 00:53:11Z
    expect(mappedEqs[0]!.publishedAt.toISOString()).toBe("2026-11-02T00:53:11.000Z");

    // R-CLEAN & R-POINTS tidak mengubah isi teks dan membuang header 'Rekomendasi'
    const cleaned = cleanRecommendationText(
      "<!--komentar--><p>Rekomendasi</p><p>1. Jauhi radius 5&ndash;7 km &amp; suhu 30&deg;C.</p><p>2. Ikuti arahan BPBD.</p>",
    );
    expect(cleaned).not.toContain("<p>");
    expect(cleaned).toContain("5–7 km & suhu 30°C");
    const pts = extractRecommendationPoints(cleaned);
    expect(pts).toEqual([
      "1. Jauhi radius 5–7 km & suhu 30°C.",
      "2. Ikuti arahan BPBD.",
    ]);
  });

  it("AC-02: R-HASH identik meski noticenumber & tanggal VAR berubah, namun berubah jika status/teks berubah", () => {
    const fetchedAt = new Date("2026-12-12T05:00:00Z");
    const baseRaw = {
      gunung_api: {
        code: "SMR",
        nama: "Semeru",
        kabupaten: "Lumajang",
        status: 3,
      },
      laporan_terakhir: {
        noticenumber: "202612042400",
        tanggal: "2026-12-04",
        rekomendasi: "1. Tidak beraktivitas dalam radius 5 km.",
      },
    };
    const nextNoticeSameBody = {
      ...baseRaw,
      laporan_terakhir: {
        noticenumber: "202612050600",
        tanggal: "2026-12-05",
        rekomendasi: "1. Tidak beraktivitas dalam radius 5 km.",
      },
    };
    const changedText = {
      ...baseRaw,
      laporan_terakhir: {
        noticenumber: "202612051200",
        tanggal: "2026-12-05",
        rekomendasi: "1. Tidak beraktivitas dalam radius 8 km.",
      },
    };
    const changedStatus = {
      ...baseRaw,
      gunung_api: { ...baseRaw.gunung_api, status: 4 },
    };

    const r1 = mapVarToRecommendation(baseRaw, fetchedAt)!;
    const r2 = mapVarToRecommendation(nextNoticeSameBody, fetchedAt)!;
    const r3 = mapVarToRecommendation(changedText, fetchedAt)!;
    const r4 = mapVarToRecommendation(changedStatus, fetchedAt)!;

    expect(r1.recommendation.contentHash).toBe(r2.recommendation.contentHash);
    expect(r1.recommendation.contentHash).toHaveLength(16);
    expect(r3.recommendation.contentHash).not.toBe(r1.recommendation.contentHash);
    expect(r4.recommendation.contentHash).not.toBe(r1.recommendation.contentHash);

    expect(
      computeRecommendationHash({
        category: "VAR",
        officialStatus: "Level III (Siaga)",
        title: "Laporan Aktivitas G. Semeru",
        location: "Lumajang",
        recommendationText: "1. Tidak beraktivitas dalam radius 5 km.",
      }),
    ).toBe(r1.recommendation.contentHash);
  });

  it("AC-03: R-PRIORITY & R-SLA deterministik termasuk seluruh batas magnitudo gempa", () => {
    expect(computeVarPriority(4)).toBe("Kritis");
    expect(computeVarPriority(3)).toBe("Tinggi");
    expect(computeVarPriority(2)).toBe("Sedang");
    expect(computeVarPriority(1)).toBe("Rendah");

    expect(computeVenPriority("Level IV (Awas)")).toBe("Kritis");
    expect(computeVenPriority("Level III (Siaga)")).toBe("Tinggi");

    expect(computeEarthquakePriority(4.4, false)).toBe("Rendah");
    expect(computeEarthquakePriority(4.5, false)).toBe("Sedang");
    expect(computeEarthquakePriority(5.5, false)).toBe("Tinggi");
    expect(computeEarthquakePriority(6.5, false)).toBe("Kritis");
    expect(computeEarthquakePriority(4.1, true)).toBe("Kritis");

    expect(computeGroundMovementPriority("Segera siapkan relokasi warga.")).toBe(
      "Tinggi",
    );
    expect(computeGroundMovementPriority("Pantau retakan tanah di lereng.")).toBe(
      "Sedang",
    );

    expect(computeSlaTarget("Kritis")).toBe("Segera (< 1 jam)");
    expect(computeSlaTarget("Tinggi")).toBe("Cepat (< 4 jam)");
    expect(computeSlaTarget("Sedang")).toBe("Terjadwal (< 24 jam)");
    expect(computeSlaTarget("Rendah")).toBe("Pemantauan rutin");
  });
});

describe("PIC-01: Mesin Usulan Lokal & AI Batch (AC-04, AC-05, AC-19)", () => {
  it("AC-05: aturan lokal deterministik, memperhitungkan beban instansi, dan memetakan point_owners", () => {
    const agencies = getSeededAgencies();
    const items: PicAssignmentCandidate[] = [
      {
        id: "VAR-SMR",
        category: "VAR",
        title: "Laporan Aktivitas G. Semeru",
        location: "Lumajang",
        province: "Jawa Timur",
        officialStatus: "Level III (Siaga)",
        recommendationText:
          "1. Masyarakat tidak beraktivitas dalam radius bahaya dan penyekatan zona bahaya.\n2. Gunakan masker untuk mencegah ISPA akibat abu vulkanik.\n3. Ikuti arahan BPBD menuju jalur evakuasi.",
        recommendationPts: [
          "1. Masyarakat tidak beraktivitas dalam radius bahaya dan penyekatan zona bahaya.",
          "2. Gunakan masker untuk mencegah ISPA akibat abu vulkanik.",
          "3. Ikuti arahan BPBD menuju jalur evakuasi.",
        ],
        priority: "Tinggi",
        contentHash: "hash-smr-1",
      },
      {
        id: "GEMPA-01",
        category: "GEMPA_BUMI",
        title: "Kajian Gempa M 6.0",
        location: "Pesisir Selatan",
        province: null,
        officialStatus: "Gempa M 6",
        recommendationText:
          "1. Waspada gempa susulan dan ikuti peringatan dini tsunami.\n2. Lakukan pemeriksaan mandiri bangunan tahan gempa.",
        recommendationPts: [
          "1. Waspada gempa susulan dan ikuti peringatan dini tsunami.",
          "2. Lakukan pemeriksaan mandiri bangunan tahan gempa.",
        ],
        priority: "Tinggi",
        contentHash: "hash-gempa-1",
      },
    ];

    const run1 = assignLocally(items, agencies);
    const run2 = assignLocally(items, agencies);
    expect(run1).toEqual(run2);

    const smr = run1[0]!;
    expect(smr.origin).toBe("rules");
    expect(smr.pointOwners).toHaveLength(3);
    expect(smr.pointOwners[0]).toBe("pic-polri");
    expect(smr.pointOwners[1]).toBe("pic-kemenkes");
    expect(smr.pointOwners[2]).toBe("pic-bpbd");

    const gempa = run1[1]!;
    expect(gempa.primaryAgencyId).toBe("pic-bmkg");
    expect(gempa.pointOwners[0]).toBe("pic-bmkg");
    expect(gempa.pointOwners[1]).toBe("pic-pupr");

    // Beban tinggi menggeser pemilihan PIC utama
    const heavyLoads = new Map<string, number>([["pic-bmkg", 60]]);
    const shifted = assignLocally([items[1]!], agencies, heavyLoads);
    expect(shifted[0]!.primaryAgencyId).not.toBe("pic-bmkg");
  });

  it("AC-04 & AC-19: AI batch maks 10, lewati Rendah (R-LLM-SCOPE), validasi ketat, & fallback mulus saat 429/JSON rusak", async () => {
    const agencies = getSeededAgencies();
    const candidates: PicAssignmentCandidate[] = Array.from(
      { length: 12 },
      (_, idx) => ({
        id: `VAR-G${idx}`,
        category: "VAR",
        title: `Gunung ${idx}`,
        location: "Jawa",
        province: "Jawa Tengah",
        officialStatus: idx === 11 ? "Level I (Normal)" : "Level III (Siaga)",
        recommendationText: "1. Tidak mendekati radius bahaya kawah.",
        recommendationPts: ["1. Tidak mendekati radius bahaya kawah."],
        // Item ke-12 berprioritas Rendah -> wajib tidak dikirim ke LLM
        priority: idx === 11 ? "Rendah" : "Tinggi",
        contentHash: `h-${idx}`,
      }),
    );

    const batchSizes: number[] = [];
    const sentIds: string[] = [];

    const llmClient = createLlmClient({
      baseUrl: "http://localhost:11434/v1",
      model: "qwen2.5:7b",
      usageStore: createMemoryLlmUsageStore(),
      logger: createSilentLlmLogger(),
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          messages: Array<{ content: string }>;
        };
        const userPayload = JSON.parse(body.messages[1]!.content) as {
          rekomendasi: Array<{ id: string }>;
        };
        batchSizes.push(userPayload.rekomendasi.length);
        for (const r of userPayload.rekomendasi) {
          sentIds.push(r.id);
        }

        // Batch 1: valid untuk item 0, tidak valid (instansi fiktif) untuk item 1
        // Batch 2: mengembalikan HTTP 429 -> fallback ke aturan lokal
        if (batchSizes.length === 2) {
          return new Response("Rate limit", {
            status: 429,
            headers: { "retry-after": "120" },
          });
        }

        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    assignments: [
                      {
                        item_id: "VAR-G0",
                        primary_agency_id: "pic-pvmbg",
                        support_agency_ids: ["pic-polri", "pic-pvmbg", "pic-fiktif"],
                        point_owners: [
                          { index: 0, agency_id: "pic-polri" },
                          { index: 9, agency_id: "pic-bpbd" },
                        ],
                        reason: "<b>Pemantauan</b> kawah aktif.",
                      },
                      {
                        item_id: "VAR-G1",
                        primary_agency_id: "pic-tidak-ada",
                        support_agency_ids: [],
                        point_owners: [],
                        reason: "Invalid primary",
                      },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });

    const proposals = await proposeAssignments(candidates, agencies, undefined, {
      llmClient,
    });

    expect(proposals).toHaveLength(12);
    // 11 item (Tinggi) -> dipecah menjadi batch 10 + 1; item Rendah tidak pernah dikirim
    expect(batchSizes).toEqual([10, 1]);
    expect(sentIds).not.toContain("VAR-G11");

    const g0 = proposals.find((p) => p.recommendationId === "VAR-G0")!;
    expect(g0.origin).toBe("llm");
    expect(g0.model).toBe("qwen2.5:7b");
    expect(g0.primaryAgencyId).toBe("pic-pvmbg");
    expect(g0.supportAgencyIds).toEqual(["pic-polri"]);
    expect(g0.pointOwners).toEqual(["pic-polri"]);
    expect(g0.reason).toBe("Pemantauan kawah aktif.");
    // Prioritas & SLA selalu deterministik dari worker, bukan LLM
    expect(g0.priority).toBe("Tinggi");
    expect(g0.slaTarget).toBe("Cepat (< 4 jam)");

    // VAR-G1 (invalid primary) + VAR-G2..G9 (hilang dari keluaran) + VAR-G10 (HTTP 429) + VAR-G11 (Rendah) -> rules
    for (let idx = 1; idx < 12; idx += 1) {
      const p = proposals.find((x) => x.recommendationId === `VAR-G${idx}`)!;
      expect(p.origin).toBe("rules");
      expect(p.model).toBeNull();
    }
  });
});

describe("PIC-01: Aturan R-CHANGE, J6 processProposals, J7 R-CURRENT, & official_status_since (AC-13)", () => {
  it("AC-13: menerapkan R-CHANGE, tidak menimpa penugasan approved saat teks berubah, & memulihkan approved bila hash kembali sama", async () => {
    const storage = createMemorySyncStorage();
    let notice = "202612042400";
    let statusLevel = 3;
    let recText = "1. Tidak beraktivitas dalam radius 5 km.";

    const provider: SyncDataProvider = {
      ...createPostmanSyncDataProvider(),
      fetchVolcanoList: async () => [
        {
          ga_code: "SMR",
          ga_nama_gapi: "Semeru",
          ga_lat_gapi: -8.108,
          ga_lon_gapi: 112.922,
          ga_status: statusLevel,
          since: { date: "2026-07-14", timezone: "Asia/Jakarta" },
        },
      ],
      fetchVarAll: async () => [
        {
          gunung_api: {
            code: "SMR",
            nama: "Semeru",
            kabupaten: "Lumajang",
            status: statusLevel,
          },
          laporan_terakhir: {
            noticenumber: notice,
            tanggal: "2026-12-05",
            rekomendasi: recText,
          },
        },
      ],
    };

    const worker = createMagmaSyncWorker({
      storage,
      provider,
      minCallDelayMs: 0,
      logger: createSilentWorkerLogger(),
      now: () => Date.UTC(2026, 11, 12, 5, 0, 0),
    });

    // 1. Seed gunung + VAR -> official_status_since terisi & VAR-SMR masuk antrean -> J6 buat usulan
    await worker.syncVolcanoes();
    await worker.syncVAR();
    expect(storage.recommendations.get("VAR-SMR")?.officialStatusSince).toBe(
      "2026-07-14",
    );
    expect(storage.proposalQueue.has("VAR-SMR")).toBe(true);

    const j6First = await worker.processProposals();
    expect(j6First.proposed).toBe(1);
    expect(storage.proposalQueue.has("VAR-SMR")).toBe(false);

    const initialAssignment = storage.assignments.get("VAR-SMR")!;
    expect(initialAssignment.status).toBe("proposed");

    // 2. VAR baru terbit dengan noticenumber baru namun isi sama -> R-HASH sama -> tidak masuk antrean ulang
    notice = "202612050600";
    await worker.syncVAR();
    expect(storage.proposalQueue.has("VAR-SMR")).toBe(false);

    // 3. Operator menyetujui & mengubah PIC utama secara manual
    storage.assignments.set("VAR-SMR", {
      ...initialAssignment,
      status: "approved",
      origin: "operator",
      primaryAgencyId: "pic-tni",
      note: "Koordinasi Kodim Lumajang",
      approvedBy: "op-1",
      approvedAt: new Date("2026-12-12T05:10:00Z"),
      version: 2,
    });

    // 4. Isi rekomendasi berubah -> R-CHANGE mengubah status menjadi 'needs_review' TANPA menimpa isi & tanpa masuk antrean
    const originalText = recText;
    recText = "1. Tidak beraktivitas dalam radius 8 km dan siapkan evakuasi.";
    await worker.syncVAR();

    const afterChange = storage.assignments.get("VAR-SMR")!;
    expect(afterChange.status).toBe("needs_review");
    expect(afterChange.primaryAgencyId).toBe("pic-tni");
    expect(afterChange.note).toBe("Koordinasi Kodim Lumajang");
    expect(afterChange.approvedBy).toBe("op-1");
    expect(storage.proposalQueue.has("VAR-SMR")).toBe(false);

    // J6 tidak menimpa item needs_review
    await worker.processProposals();
    expect(storage.assignments.get("VAR-SMR")?.status).toBe("needs_review");
    expect(storage.assignments.get("VAR-SMR")?.primaryAgencyId).toBe("pic-tni");

    // 5. Jika hash kembali sama dengan basedOnHash -> pulih otomatis menjadi approved
    recText = originalText;
    await worker.syncVAR();
    expect(storage.assignments.get("VAR-SMR")?.status).toBe("approved");
  });

  it("J7 refreshCurrentFlags mengarsipkan non-VAR > 30 hari namun mempertahankan VAR tetap aktif", async () => {
    const storage = createMemorySyncStorage();
    const nowMs = Date.UTC(2026, 11, 12, 5, 0, 0);

    const worker = createMagmaSyncWorker({
      storage,
      provider: createPostmanSyncDataProvider(),
      minCallDelayMs: 0,
      logger: createSilentWorkerLogger(),
      now: () => nowMs,
    });

    await worker.syncVAR();
    await worker.syncEarthquake();

    // Simulasikan ada gempa lama (> 30 hari) yang sempat ditandai isCurrent=true
    const oldEqId = Array.from(storage.recommendations.keys()).find((k) =>
      k.startsWith("GEMPA-"),
    )!;
    const oldEq = storage.recommendations.get(oldEqId)!;
    oldEq.publishedAt = new Date(nowMs - 45 * 24 * 60 * 60 * 1000);
    oldEq.isCurrent = true;

    const refreshed = await worker.refreshCurrentFlags();
    expect(refreshed.archived).toBeGreaterThanOrEqual(1);
    expect(storage.recommendations.get(oldEqId)?.isCurrent).toBe(false);
    expect(storage.recommendations.get("VAR-SMR")?.isCurrent).toBe(true);
  });
});
