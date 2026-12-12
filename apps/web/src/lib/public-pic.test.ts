import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildPublicRecommendationsQueryString,
  extractPublicVolcanoLevel,
  formatPublicCategoryLabel,
  formatPublicDateOnlyId,
  formatPublicOfficialStatus,
  getPublicRecommendationSnippet,
  sanitizePublicExternalUrl,
} from "./public-pic";

describe("PIC-08: Helper Halaman Publik Rekomendasi (P-01 & P-02)", () => {
  it("buildPublicRecommendationsQueryString memetakan segmented filter dengan benar", () => {
    expect(
      buildPublicRecommendationsQueryString({ filter: "all", page: 1 }),
    ).toBe("page=1");

    expect(
      buildPublicRecommendationsQueryString({
        filter: "volcano",
        q: "Semeru",
        page: 2,
      }),
    ).toBe("category=VAR%2CVEN&q=Semeru&page=2");

    expect(
      buildPublicRecommendationsQueryString({
        filter: "earthquake",
        page: 1,
      }),
    ).toBe("category=GEMPA_BUMI&page=1");

    expect(
      buildPublicRecommendationsQueryString({
        filter: "landslide",
        page: 1,
      }),
    ).toBe("category=GERAKAN_TANAH&page=1");
  });

  it("memformat status resmi lintas domain dan tanggal Indonesia", () => {
    expect(formatPublicDateOnlyId("2026-07-15")).toBe("15 Jul 2026");
    expect(extractPublicVolcanoLevel("Level III (Siaga)")).toBe(3);
    expect(formatPublicCategoryLabel("VAR")).toBe("Gunung Api");
    expect(formatPublicCategoryLabel("GEMPA_BUMI")).toBe("Gempa Bumi");

    expect(
      formatPublicOfficialStatus({
        category: "VAR",
        official_status: "Level III (Siaga)",
        official_status_since: "2026-07-15",
        magnitude: null,
        depth_km: null,
        tsunami_potential: null,
        published_at: "2026-12-11T02:30:00.000Z",
        published_tz: "WIB",
        location: "Lumajang",
        province: "Jawa Timur",
      }),
    ).toBe("Level III (Siaga) sejak 15 Jul 2026");

    expect(
      formatPublicOfficialStatus({
        category: "GEMPA_BUMI",
        official_status: "M 5.6",
        official_status_since: null,
        magnitude: 5.6,
        depth_km: 10,
        tsunami_potential: false,
        published_at: "2026-12-11T02:30:00.000Z",
        published_tz: "WIB",
        location: "Cianjur",
        province: "Jawa Barat",
      }),
    ).toBe("M 5,6 · kedalaman 10 km · Tidak berpotensi tsunami");
  });

  it("sanitizePublicExternalUrl hanya menerima http/https", () => {
    expect(sanitizePublicExternalUrl("https://magma.esdm.go.id/")).toBe(
      "https://magma.esdm.go.id/",
    );
    expect(sanitizePublicExternalUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizePublicExternalUrl(null)).toBeNull();
  });

  it("getPublicRecommendationSnippet menggabungkan poin atau fallback ke teks asli", () => {
    expect(
      getPublicRecommendationSnippet({
        recommendation_points: ["Poin 1.", "Poin 2."],
        recommendation_text: "Teks asli",
      }),
    ).toBe("Poin 1. Poin 2.");
    expect(
      getPublicRecommendationSnippet({
        recommendation_points: [],
        recommendation_text: "Teks asli",
      }),
    ).toBe("Teks asli");
  });

  it("AC: komponen publik P-01 & P-02 tidak mengekspos Prioritas, SLA, alasan AI, maupun nama operator dan aman anti-XSS", () => {
    const listSrc = readFileSync(
      join(
        import.meta.dir,
        "../components/public/PublicRecommendationsTab.tsx",
      ),
      "utf8",
    );
    const detailSrc = readFileSync(
      join(
        import.meta.dir,
        "../components/public/PublicRecommendationDetailView.tsx",
      ),
      "utf8",
    );

    for (const src of [listSrc, detailSrc]) {
      expect(src).not.toContain("dangerouslySetInnerHTML");
      expect(src).not.toMatch(/\.innerHTML\s*=/);
      expect(src).not.toContain("sla_target");
      expect(src).not.toContain("approved_by_name");
      expect(src).not.toContain("Prioritas Kritis");
      expect(src).not.toContain("Alasan usulan");
      expect(src).not.toContain("Usulan AI");
    }

    expect(listSrc).toContain("PUBLIC_UNASSIGNED_TEXT");
    expect(listSrc).toContain("PUBLIC_UNDER_REVIEW_TEXT");
    expect(detailSrc).toContain("Lihat di MAGMA Indonesia");
    expect(detailSrc).toContain("Kembali");
    expect(detailSrc).not.toContain("line-clamp");
  });
});
