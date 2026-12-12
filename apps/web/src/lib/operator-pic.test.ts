import { describe, expect, it } from "bun:test";
import {
  buildPicDashboardBanners,
  buildRecommendationsQueryString,
  DEFAULT_PIC_FILTERS,
  extractVolcanoLevelFromStatus,
  formatAssignmentStatusText,
  formatEarthquakeStatusText,
  type PicRecommendationListItem,
  PRIORITY_TAG_META,
  reconcileRecommendationsWithPinnedSelection,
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
