import { describe, expect, it } from "bun:test";
import {
  buildPrimaryRadiusGeoJson,
  buildSectorZonesGeoJson,
  formatGpsAgeId,
  shouldSendAdaptiveLocation,
} from "./radar-map-geo";

describe("RADAR-06: GeoJSON peta Risiko Saya & kebijakan GPS adaptif (W-02)", () => {
  it("membangun poligon lingkaran radius larangan utama & sektor bahaya dengan benar", () => {
    const circle = buildPrimaryRadiusGeoJson(112.922, -8.108, 5);
    expect(circle.features).toHaveLength(1);
    const ring = circle.features[0]!.geometry.coordinates[0]!;
    expect(ring.length).toBeGreaterThan(30);
    // Ring tertutup (titik pertama === titik terakhir)
    expect(ring[0]).toEqual(ring[ring.length - 1]);

    const empty = buildPrimaryRadiusGeoJson(112.922, -8.108, null);
    expect(empty.features).toHaveLength(0);

    const sectors = buildSectorZonesGeoJson(112.922, -8.108, [
      { radius_km: 13, sectors: ["tenggara"], along: "Besuk Kobokan" },
      { radius_km: 17, arcs: [{ from: 112.5, to: 157.5 }], along: "Besuk Kobokan" },
      { radius_km: 5, sectors: null }, // lingkaran utama diabaikan di layer sektor
    ]);
    expect(sectors.features).toHaveLength(2);
    expect(sectors.features[0]!.properties.radius_km).toBe(13);
    expect(sectors.features[1]!.properties.radius_km).toBe(17);
  });

  it("menerapkan kebijakan pengiriman GPS adaptif (Normal vs Darurat Level IV/Drill)", () => {
    const t0 = Date.parse("2026-12-12T10:00:00.000Z");
    const base = { lat: -8.15, lng: 112.96 };

    // 1. Kiriman awal selalu dikirim
    expect(
      shouldSendAdaptiveLocation({
        emergencyActive: false,
        lastSentAtMs: null,
        lastSentCoords: null,
        nextCoords: base,
        nowMs: t0,
      }),
    ).toEqual({ send: true, reason: "initial" });

    // 2. Mode normal: pindah 100 m setelah 40 dtk -> throttled (< 200 m)
    expect(
      shouldSendAdaptiveLocation({
        emergencyActive: false,
        lastSentAtMs: t0,
        lastSentCoords: base,
        nextCoords: { lat: -8.1509, lng: 112.96 }, // ~100 m
        nowMs: t0 + 40_000,
      }),
    ).toEqual({ send: false, reason: "throttled" });

    // 3. Mode normal: pindah ~250 m setelah 35 dtk -> sent (moved)
    expect(
      shouldSendAdaptiveLocation({
        emergencyActive: false,
        lastSentAtMs: t0,
        lastSentCoords: base,
        nextCoords: { lat: -8.1523, lng: 112.96 }, // ~255 m
        nowMs: t0 + 35_000,
      }),
    ).toEqual({ send: true, reason: "moved" });

    // 4. Mode normal: diam 5 menit -> sent (heartbeat)
    expect(
      shouldSendAdaptiveLocation({
        emergencyActive: false,
        lastSentAtMs: t0,
        lastSentCoords: base,
        nextCoords: base,
        nowMs: t0 + 5 * 60_000,
      }),
    ).toEqual({ send: true, reason: "heartbeat" });

    // 5. Mode darurat: pindah ~80 m setelah 16 dtk -> sent (moved, ambang 50 m / 15 dtk)
    expect(
      shouldSendAdaptiveLocation({
        emergencyActive: true,
        lastSentAtMs: t0,
        lastSentCoords: base,
        nextCoords: { lat: -8.15075, lng: 112.96 }, // ~83 m
        nowMs: t0 + 16_000,
      }),
    ).toEqual({ send: true, reason: "moved" });

    // 6. Mode darurat: diam 45 detik -> sent (heartbeat 45 dtk)
    expect(
      shouldSendAdaptiveLocation({
        emergencyActive: true,
        lastSentAtMs: t0,
        lastSentCoords: base,
        nextCoords: base,
        nowMs: t0 + 45_000,
      }),
    ).toEqual({ send: true, reason: "heartbeat" });
  });

  it("memformat umur GPS dalam bahasa Indonesia yang ringkas", () => {
    const now = Date.parse("2026-12-12T10:10:00.000Z");
    expect(formatGpsAgeId("2026-12-12T10:09:30.000Z", now)).toBe("baru saja");
    expect(formatGpsAgeId("2026-12-12T10:05:00.000Z", now)).toBe("5 mnt lalu");
    expect(formatGpsAgeId("2026-12-12T08:10:00.000Z", now)).toBe("2 jam lalu");
    expect(formatGpsAgeId(null, now)).toBe("belum diperbarui");
  });
});
