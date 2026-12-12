import { describe, expect, it } from "bun:test";
import {
  CITIZEN_LOCATION_CONSENT_TEXT,
  getVulnerabilityOption,
  requestBrowserLocationOnce,
  VULNERABILITY_OPTIONS,
} from "./citizen-api";

describe("RADAR-05: Citizen onboarding & profile helpers (W-01 & W-05)", () => {
  it("menyediakan 4 kategori kerentanan dengan warna baku sesuai spesifikasi", () => {
    expect(VULNERABILITY_OPTIONS).toHaveLength(4);
    expect(VULNERABILITY_OPTIONS.map((o) => o.value)).toEqual([
      "general",
      "elderly",
      "disability",
      "pregnant",
    ]);
    expect(getVulnerabilityOption("general").dotColor).toBe("#303CEC");
    expect(getVulnerabilityOption("elderly").dotColor).toBe("#F65A4B");
    expect(getVulnerabilityOption("disability").dotColor).toBe("#F2994A");
    expect(getVulnerabilityOption("pregnant").dotColor).toBe("#8B5CF6");
  });

  it("memuat teks persetujuan lokasi berjenjang baku sesuai dokumen alur aplikasi", () => {
    expect(CITIZEN_LOCATION_CONSENT_TEXT).toContain("secara anonim");
    expect(CITIZEN_LOCATION_CONSENT_TEXT).toContain("Siaga (Level III)");
    expect(CITIZEN_LOCATION_CONSENT_TEXT).toContain("Awas (Level IV)");
    expect(CITIZEN_LOCATION_CONSENT_TEXT).toContain("simulasi latihan evakuasi");
  });

  it("tidak pernah melempar error atau memblokir saat Geolocation tidak tersedia di lingkungan non-browser", async () => {
    const result = await requestBrowserLocationOnce(100);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("unsupported");
    }
  });
});
