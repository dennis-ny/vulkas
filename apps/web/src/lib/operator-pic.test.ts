import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  addKeywordChip,
  buildExportQueryString,
  buildOperatorExportDownloadUrl,
  buildPicDashboardBanners,
  buildRecommendationsQueryString,
  buildSingleItemShareText,
  DEFAULT_PIC_FILTERS,
  extractSnapshotComparison,
  extractVolcanoLevelFromStatus,
  formatAssignmentOriginText,
  formatAssignmentStatusText,
  formatAuditActionLabel,
  formatEarthquakeStatusText,
  formatSyncJobLabel,
  getWorkloadRatioPercent,
  type PicRecommendationDetailResponse,
  type PicRecommendationListItem,
  PRIORITY_TAG_META,
  reconcileRecommendationsWithPinnedSelection,
  sanitizeExternalHttpUrl,
  validateAgencyFormInput,
  validateEditAssignmentDraft,
} from "./operator-pic";
import { buildOperatorLoginUrl, sanitizeNextPath } from "./operator-radar";

function makeRecItem(
  overrides: Partial<PicRecommendationListItem> & { id: string },
): PicRecommendationListItem {
  const { id, assignment, ...rest } = overrides;
  return {
    id,
    category: "VAR",
    source_ref: "ref-1",
    title: `G. ${id}`,
    location: "Lumajang, Jawa Timur",
    province: "Jawa Timur",
    official_status: "Level III (Siaga)",
    official_status_since: "2026-07-15",
    volcano_code: "SMR",
    magnitude: null,
    depth_km: null,
    tsunami_potential: null,
    published_at: "2026-12-11T02:30:00.000Z",
    published_tz: "WIB",
    recommendation_snippet: "1. Tidak beraktivitas dalam radius 5 km.",
    priority: "Tinggi",
    is_current: true,
    fetched_at: "2026-12-11T03:42:00.000Z",
    pending_in_queue: false,
    ...rest,
    assignment:
      assignment === undefined
        ? {
            status: "proposed",
            origin: "llm",
            model: "gemma3",
            primary_agency_id: "pic-pvmbg",
            primary_agency_name: "PVMBG / Badan Geologi",
            support_agency_ids: ["pic-bpbd"],
            support_agency_names: ["BNPB / BPBD"],
            priority: "Tinggi",
            sla_target: "Cepat (< 4 jam)",
            point_count: 3,
            assigned_point_count: 3,
            extra_action_count: 0,
            version: 1,
            approved_by_name: null,
            approved_at: null,
            updated_at: "2026-12-11T02:40:00.000Z",
          }
        : assignment,
  };
}

describe("PIC-04: Validasi Redirect S-01 & Helper Dasbor Antrean S-02", () => {
  it("S-01: sanitizeNextPath menolak open-redirect dan mencegah loop ke /operator/masuk", () => {
    expect(sanitizeNextPath("/operator?tab=disposisi")).toBe(
      "/operator?tab=disposisi",
    );
    expect(sanitizeNextPath("/operator")).toBe("/operator");
    expect(sanitizeNextPath("https://evil.example/steal")).toBe("/operator");
    expect(sanitizeNextPath("//evil.example/steal")).toBe("/operator");
    expect(sanitizeNextPath("/\\evil.example")).toBe("/operator");
    expect(sanitizeNextPath("/%2f/evil.example")).toBe("/operator");
    expect(sanitizeNextPath("javascript:alert(1)")).toBe("/operator");
    expect(sanitizeNextPath("/operator/masuk?next=/operator")).toBe(
      "/operator",
    );
    expect(sanitizeNextPath("")).toBe("/operator");
    expect(buildOperatorLoginUrl("/operator?tab=disposisi")).toBe(
      "/operator/masuk?next=%2Foperator%3Ftab%3Ddisposisi",
    );
  });

  it("S-02 Bagian 6: menyusun banner prioritas 1..5 sesuai urutan baku", () => {
    const banners = buildPicDashboardBanners({
      counts: {
        by_queue: {
          proposed: 8,
          needs_review: 2,
          approved: 63,
          pending_proposal: 0,
          all: 73,
        },
        by_category: {
          VAR: 69,
          VEN: 2,
          GERAKAN_TANAH: 1,
          GEMPA_BUMI: 1,
        },
        proposed_critical_high: 3,
      },
      sources: {
        provider: "MAGMA Indonesia, PVMBG",
        mode: "LIVE API",
        updated_at: "2026-12-11T01:10:00.000Z",
        stale: true,
        stale_sources: ["ven"],
        disclaimer: "Aplikasi ini bukan kanal peringatan resmi PVMBG.",
      },
      workload: [
        {
          agency_id: "pic-basarnas",
          name: "Basarnas",
          role: "SAR",
          active: true,
          max_capacity: 20,
          active_count: 21,
          critical_or_high_count: 4,
          over_capacity: true,
        },
      ],
      systemStatus: {
        mode: "LIVE API",
        sync_state: [
          {
            job: "ven",
            last_success_at: "2026-12-11T01:10:00.000Z",
            last_attempt_at: "2026-12-11T03:40:00.000Z",
            consecutive_fails: 3,
            stale: true,
            last_error: "Timeout",
            not_before: null,
          },
        ],
        llm: {
          provider: "ollama",
          model: "gemma3",
          today_requests: 200,
          daily_limit: 200,
          available: false,
        },
        queue_length: 0,
        sources: {
          provider: "MAGMA Indonesia, PVMBG",
          mode: "LIVE API",
          updated_at: "2026-12-11T01:10:00.000Z",
          stale: true,
          stale_sources: ["ven"],
          disclaimer: "Aplikasi ini bukan kanal peringatan resmi PVMBG.",
          pic_disclaimer: "Alat bantu koordinasi.",
        },
      },
    });

    expect(banners.map((b) => b.priority)).toEqual([1, 2, 3, 4, 5]);
    expect(banners[0]?.text).toContain("Informasi letusan (VEN)");
    expect(banners[0]?.actionType).toBe("open_system_status");
    expect(banners[1]?.text).toContain("2 penugasan perlu ditinjau ulang");
    expect(banners[1]?.actionType).toBe("filter_needs_review");
    expect(banners[2]?.text).toContain(
      "3 usulan prioritas Kritis/Tinggi menunggu persetujuan",
    );
    expect(banners[2]?.actionType).toBe("filter_critical_proposed");
    expect(banners[3]?.text).toContain("Basarnas menangani 21 dari 20");
    expect(banners[3]?.actionType).toBe("open_workload");
    expect(banners[4]?.text).toContain("kuota harian habis");
  });

  it("S-02 Auto-refresh: mempertahankan posisi & keberadaan kartu yang sedang dicentang", () => {
    const a = makeRecItem({ id: "VAR-A" });
    const b = makeRecItem({ id: "VAR-B", title: "Semeru Lama" });
    const c = makeRecItem({ id: "VAR-C" });
    const d = makeRecItem({ id: "VAR-D" });

    const bUpdated = makeRecItem({ id: "VAR-B", title: "Semeru Terbaru" });
    const xNew = makeRecItem({ id: "VEN-X" });

    // Operator mencentang VAR-B (index 1) dan VAR-C (index 2).
    // Saat polling 60 detik datang: VEN-X baru muncul di atas, VAR-B pindah urutan, VAR-C hilang dari filter.
    const reconciled = reconcileRecommendationsWithPinnedSelection(
      [a, b, c, d],
      [xNew, d, bUpdated],
      new Set(["VAR-B", "VAR-C"]),
    );

    expect(reconciled.map((item) => item.id)).toEqual([
      "VEN-X",
      "VAR-B",
      "VAR-C",
      "VAR-D",
    ]);
    // Data VAR-B ikut terbarui tanpa bergeser dari indeks 1
    expect(reconciled[1]?.title).toBe("Semeru Terbaru");
    // Data VAR-C tidak menghilang karena sedang dicentang
    expect(reconciled[2]?.id).toBe("VAR-C");
  });

  it("S-02 Formatter: membedakan tag Prioritas internal, status resmi gempa, dan teks status penugasan", () => {
    expect(PRIORITY_TAG_META.Kritis.label).toBe("Prioritas Kritis");
    expect(PRIORITY_TAG_META.Tinggi.label).toBe("Prioritas Tinggi");
    expect(extractVolcanoLevelFromStatus("Level III (Siaga)")).toBe(3);
    expect(extractVolcanoLevelFromStatus("Level IV (Awas)")).toBe(4);

    expect(
      formatEarthquakeStatusText({
        magnitude: 5.6,
        depth_km: 10,
        tsunami_potential: false,
        official_status: "Gempa M 5.6",
      }),
    ).toBe("M 5,6 · kedalaman 10 km · Tidak berpotensi tsunami");

    expect(
      formatAssignmentStatusText(
        makeRecItem({
          id: "VAR-1",
          pending_in_queue: true,
          assignment: null,
        }),
      ),
    ).toBe("Usulan sedang disiapkan…");

    const proposed = makeRecItem({ id: "VAR-3" });
    for (const origin of ["llm", "rules", "operator"] as const) {
      expect(formatAssignmentStatusText({
        ...proposed,
        assignment: { ...proposed.assignment!, origin },
      })).toBe("Menunggu persetujuan");
    }

    expect(
      formatAssignmentStatusText(
        makeRecItem({
          id: "VAR-2",
          assignment: {
            ...makeRecItem({ id: "VAR-2" }).assignment!,
            status: "approved",
            approved_by_name: "Budi",
            approved_at: "2026-12-11T03:03:00.000Z",
          },
        }),
      ),
    ).toBe("Disetujui — Budi, 10.03");

    expect(
      buildRecommendationsQueryString(
        {
          ...DEFAULT_PIC_FILTERS,
          queue: "proposed",
          priority: "Kritis,Tinggi",
          q: "Semeru",
        },
        1,
      ),
    ).toBe("queue=proposed&priority=Kritis%2CTinggi&q=Semeru&archived=0&page=1");
  });
});

describe("PIC-05: Detail Rekomendasi & Penugasan S-03 (anti-XSS, snapshot, share text)", () => {
  it("sanitizeExternalHttpUrl hanya menerima http/https dan menolak javascript:/data:", () => {
    expect(sanitizeExternalHttpUrl("https://magma.esdm.go.id/v1/gunung-api")).toBe(
      "https://magma.esdm.go.id/v1/gunung-api",
    );
    expect(sanitizeExternalHttpUrl("http://localhost:4321/test")).toBe(
      "http://localhost:4321/test",
    );
    expect(sanitizeExternalHttpUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeExternalHttpUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(sanitizeExternalHttpUrl("  ")).toBeNull();
  });

  it("formatAssignmentOriginText & formatAuditActionLabel memformat asal usulan dan riwayat", () => {
    expect(
      formatAssignmentOriginText("llm", "gemma3", "2026-12-11T02:40:00.000Z"),
    ).toBe("Usulan AI · 09.40");
    expect(
      formatAssignmentOriginText("rules", null, "2026-12-11T02:40:00.000Z"),
    ).toBe("Usulan otomatis (aturan lokal) · 09.40");
    expect(
      formatAssignmentOriginText("operator", null, "2026-12-11T03:02:00.000Z"),
    ).toBe("Diubah operator · 10.02");

    expect(
      formatAuditActionLabel({
        id: "h-1",
        at: "2026-12-11T03:03:00.000Z",
        operator_id: "op-1",
        operator_name: "Budi",
        action: "approve",
        target: "VAR-SMR",
        detail: null,
      }),
    ).toBe("Disetujui Budi 10.03");
  });

  it("menampilkan asal usulan dari detail audit tanpa nama model atau kode aksi", () => {
    const entry = {
      id: "h-2", at: "2026-12-11T02:40:00.000Z", operator_id: null,
      operator_name: "Sistem", action: "propose", target: "VAR-WUR", detail: null,
    };
    expect(formatAuditActionLabel({ ...entry, detail: { origin: "llm", model: "gemma3" } }))
      .toBe("Diusulkan AI 09.40");
    expect(formatAuditActionLabel({ ...entry, detail: { origin: "rules" } }))
      .toBe("Diusulkan aturan lokal 09.40");
    expect(formatAuditActionLabel(entry)).toBe("Usulan dibuat 09.40");
    expect(formatAuditActionLabel({ ...entry, action: "auto_restored_approved" }))
      .toBe("Persetujuan dipulihkan otomatis 09.40");
  });

  it("extractSnapshotComparison & buildSingleItemShareText menyusun pembanding dan ringkasan WA", () => {
    const detail: PicRecommendationDetailResponse = {
      recommendation: {
        id: "VAR-SMR",
        category: "VAR",
        source_ref: "var-1",
        title: "G. Semeru (SMR)",
        location: "Lumajang",
        province: "Jawa Timur",
        lat: -8.108,
        lng: 112.922,
        official_status: "Level III (Siaga)",
        official_status_since: "2026-07-15",
        volcano_code: "SMR",
        magnitude: null,
        depth_km: null,
        tsunami_potential: null,
        published_at: "2026-12-11T02:30:00.000Z",
        published_tz: "WIB",
        reporter: "Pos Pengamatan PVMBG",
        recommendation_text: "1. Tidak beraktivitas radius 5 km.",
        recommendation_points: [
          "Tidak beraktivitas radius 5 km.",
          "Waspadai lahar Besuk Kobokan.",
        ],
        source_url: "https://magma.esdm.go.id/",
        priority: "Tinggi",
        content_hash: "hash-new",
        is_current: true,
        fetched_at: "2026-12-11T03:00:00.000Z",
        pending_in_queue: false,
      },
      assignment: {
        recommendation_id: "VAR-SMR",
        status: "needs_review",
        origin: "llm",
        model: "gemma3",
        based_on_hash: "hash-old",
        primary_agency_id: "pvmbg",
        primary_agency: {
          id: "pvmbg",
          name: "PVMBG / Badan Geologi",
          role: "Pemantauan Aktivitas Geologi",
          max_capacity: 25,
          active: true,
        },
        support_agency_ids: ["polri"],
        support_agencies: [
          {
            id: "polri",
            name: "Polri (Kepolisian)",
            role: "Sterilisasi zona",
            active: true,
          },
        ],
        priority: "Tinggi",
        sla_target: "Cepat (< 4 jam)",
        point_owners: ["polri", "pvmbg"],
        point_owners_resolved: [
          {
            index: 1,
            text: "Tidak beraktivitas radius 5 km.",
            agency_id: "polri",
            agency_name: "Polri (Kepolisian)",
          },
          {
            index: 2,
            text: "Waspadai lahar Besuk Kobokan.",
            agency_id: "pvmbg",
            agency_name: "PVMBG / Badan Geologi",
          },
        ],
        extra_actions: [
          {
            agency_id: "dinkes",
            agency_name: "Kemenkes / Dinas Kesehatan",
            text: "Siapkan masker di posko.",
            added_by: "Budi",
          },
        ],
        reason: "Radius 5 km perlu sterilisasi.",
        note: null,
        approved_snapshot: {
          official_status: "Level III (Siaga)",
          recommendation_points: ["Tidak beraktivitas radius 3 km."],
        },
        version: 2,
        approved_by: "op-1",
        approved_by_name: "Budi",
        approved_at: "2026-12-10T03:00:00.000Z",
        updated_by: "op-1",
        updated_by_name: "Budi",
        updated_at: "2026-12-11T02:40:00.000Z",
      },
      primary_workload: {
        agency_id: "pvmbg",
        name: "PVMBG / Badan Geologi",
        max_capacity: 25,
        active_count: 26,
        over_capacity: true,
      },
      history: [],
      sources: {
        provider: "MAGMA Indonesia, PVMBG",
        mode: "SNAPSHOT LOKAL",
        updated_at: "2026-12-11T03:00:00.000Z",
        stale: false,
        stale_sources: [],
        disclaimer: "Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG.",
        pic_disclaimer:
          "Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan perintah resmi dari instansi yang disebut.",
      },
    };

    const snap = extractSnapshotComparison(detail.assignment);
    expect(snap).not.toBeNull();
    expect(snap?.oldPoints).toEqual(["Tidak beraktivitas radius 3 km."]);

    const shareText = buildSingleItemShareText(detail);
    expect(shareText).toContain("*G. Semeru (SMR)*");
    expect(shareText).toContain("(usulan, belum disetujui)");
    expect(shareText).toContain("1. [Polri (Kepolisian)] Tidak beraktivitas radius 5 km.");
    expect(shareText).toContain("Sumber: MAGMA Indonesia, PVMBG");
  });

  it("AC: OperatorPicDetailView merender teks resmi tanpa innerHTML/dangerouslySetInnerHTML maupun line-clamp", () => {
    const src = readFileSync(
      join(import.meta.dir, "../components/operator/OperatorPicDetailView.tsx"),
      "utf8",
    );
    expect(src).not.toContain("dangerouslySetInnerHTML");
    expect(src).not.toMatch(/\.innerHTML\s*=/);
    expect(src).not.toContain("line-clamp");
  });
});

describe("PIC-06: Form Ubah Penugasan S-05, Modal Usulan Ulang S-04, & Ekspor S-09", () => {
  it("validateEditAssignmentDraft menegakkan batas pendukung, SLA, tindak lanjut tambahan, anti-HTML, dan catatan", () => {
    const valid = {
      primary_agency_id: "pvmbg",
      support_agency_ids: ["polri", "bpbd"],
      priority: "Tinggi" as const,
      sla_target: "Cepat (< 4 jam)",
      point_owners: ["polri", "pvmbg"],
      extra_actions: [{ agency_id: "dinkes", text: "Siapkan masker di posko." }],
      note: "Koordinasi Lumajang.",
    };
    expect(validateEditAssignmentDraft(valid)).toBeNull();

    expect(
      validateEditAssignmentDraft({
        ...valid,
        support_agency_ids: ["pvmbg"],
      }),
    ).toBe("Instansi pendukung tidak boleh sama dengan PIC utama.");

    expect(
      validateEditAssignmentDraft({
        ...valid,
        support_agency_ids: ["a", "b", "c", "d"],
      }),
    ).toBe("Instansi pendukung maksimal 3.");

    expect(
      validateEditAssignmentDraft({
        ...valid,
        sla_target: "x".repeat(41),
      }),
    ).toBe("Target SLA maksimal 40 karakter.");

    expect(
      validateEditAssignmentDraft({
        ...valid,
        extra_actions: Array.from({ length: 6 }, () => ({
          agency_id: "dinkes",
          text: "Aksi",
        })),
      }),
    ).toBe("Tindak lanjut tambahan maksimal 5.");

    expect(
      validateEditAssignmentDraft({
        ...valid,
        extra_actions: [{ agency_id: "dinkes", text: "<script>alert(1)</script>" }],
      }),
    ).toBe("Teks tindak lanjut tidak boleh mengandung tag HTML.");

    expect(
      validateEditAssignmentDraft({
        ...valid,
        note: "n".repeat(501),
      }),
    ).toBe("Catatan maksimal 500 karakter.");
  });

  it("buildExportQueryString & buildOperatorExportDownloadUrl menyusun parameter cakupan filter vs terpilih", () => {
    expect(
      buildExportQueryString({
        scope: "filtered",
        selectedIds: ["VAR-SMR"],
        filters: {
          ...DEFAULT_PIC_FILTERS,
          queue: "approved",
          priority: "Kritis",
          q: "Semeru",
        },
        includeProposed: false,
      }),
    ).toBe("queue=approved&priority=Kritis&q=Semeru&archived=0&include_proposed=0");

    expect(
      buildOperatorExportDownloadUrl("csv", {
        scope: "selected",
        selectedIds: ["VAR-SMR", "VEN-001"],
        filters: DEFAULT_PIC_FILTERS,
        includeProposed: true,
      }),
    ).toBe("/api/operator/export.csv?ids=VAR-SMR%2CVEN-001&include_proposed=1");

    expect(
      buildOperatorExportDownloadUrl("json", {
        scope: "selected",
        selectedIds: ["VAR-SMR"],
        filters: DEFAULT_PIC_FILTERS,
        includeProposed: false,
      }),
    ).toBe("/api/operator/export.json?ids=VAR-SMR&include_proposed=0");
  });

  it("AC: OperatorPicEditAssignmentForm menunggu konfirmasi server dan mempertahankan form saat error/409", () => {
    const src = readFileSync(
      join(
        import.meta.dir,
        "../components/operator/OperatorPicEditAssignmentForm.tsx",
      ),
      "utf8",
    );
    expect(src).toContain("VERSION_CONFLICT");
    expect(src).toContain("if (!res.ok)");
    expect(src).toContain("setSubmitError(res.message)");
  });
});

describe("PIC-07: Beban Kerja S-06, Instansi S-07/S-08, Status Sistem S-10, & Operator S-11", () => {
  it("getWorkloadRatioPercent dan formatSyncJobLabel menghitung persentase kapasitas & label sumber", () => {
    expect(getWorkloadRatioPercent(0, 20)).toBe(0);
    expect(getWorkloadRatioPercent(12, 20)).toBe(60);
    expect(getWorkloadRatioPercent(25, 20)).toBe(100);
    expect(getWorkloadRatioPercent(5, 0)).toBe(0);
    expect(formatSyncJobLabel("ground_movement")).toBe("Gerakan Tanah");
    expect(formatSyncJobLabel("var")).toBe("Laporan Aktivitas Gunung Api (VAR)");
  });

  it("addKeywordChip menegakkan batas kosong, duplikat case-insensitive, maks 40 karakter, dan maks 20 item", () => {
    expect(addKeywordChip([], "   ").ok).toBe(false);
    expect(addKeywordChip([], "a".repeat(41)).ok).toBe(false);

    const added = addKeywordChip(["evakuasi"], "Evakuasi");
    expect(added.ok).toBe(false);

    const twenty = Array.from({ length: 20 }, (_, i) => `kw-${i}`);
    expect(addKeywordChip(twenty, "baru").ok).toBe(false);

    const ok = addKeywordChip(["dapur umum"], "logistik");
    expect(ok).toEqual({ ok: true, keywords: ["dapur umum", "logistik"] });
  });

  it("validateAgencyFormInput memvalidasi nama, mandat, kata kunci 1-20, dan kapasitas 1-100", () => {
    expect(
      validateAgencyFormInput({
        name: "PMI / Tagana",
        role: "Dapur umum dan logistik pengungsian",
        division: "Sosial",
        region_focus: "Nasional",
        keywords: ["dapur umum", "logistik"],
        max_capacity: 20,
      }).ok,
    ).toBe(true);

    expect(
      validateAgencyFormInput({
        name: "",
        role: "Mandat",
        division: "",
        region_focus: "",
        keywords: ["a"],
        max_capacity: 10,
      }).ok,
    ).toBe(false);

    expect(
      validateAgencyFormInput({
        name: "PMI",
        role: "Mandat",
        division: "",
        region_focus: "",
        keywords: [],
        max_capacity: 10,
      }).ok,
    ).toBe(false);

    expect(
      validateAgencyFormInput({
        name: "PMI",
        role: "Mandat",
        division: "",
        region_focus: "",
        keywords: ["a"],
        max_capacity: 101,
      }).ok,
    ).toBe(false);
  });

  it("AC: S-07 menyembunyikan aksi tulis dari non-admin, S-10 tanpa input kunci API, dan S-11 khusus Admin", () => {
    const agenciesSrc = readFileSync(
      join(import.meta.dir, "../components/operator/OperatorPicAgenciesView.tsx"),
      "utf8",
    );
    expect(agenciesSrc).toContain("{isAdmin && (");
    expect(agenciesSrc).toContain("masih menangani");
    expect(agenciesSrc).toContain("Instansi nonaktif tidak dipakai di usulan baru");

    const systemSrc = readFileSync(
      join(import.meta.dir, "../components/operator/OperatorPicSystemStatusView.tsx"),
      "utf8",
    );
    expect(systemSrc).not.toContain("<Input");
    expect(systemSrc).not.toContain('type="password"');
    expect(systemSrc).toContain("Kredensial dan kunci API");

    const usersSrc = readFileSync(
      join(import.meta.dir, "../components/operator/OperatorPicUsersView.tsx"),
      "utf8",
    );
    expect(usersSrc).toContain("Hanya admin yang bisa membuka halaman ini.");
    expect(usersSrc).toContain("isSelf");
    expect(usersSrc).toContain("Minta admin lain melakukan ini.");
  });
});
