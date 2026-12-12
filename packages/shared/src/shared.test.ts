import { describe, expect, it } from "bun:test";
import {
  CIRCLE_CODE_RE,
  DIRECTIONS,
  DIR_SHORT,
  VOLCANO_LEVEL_LABELS,
  accuracyMSchema,
  bearingDeg,
  bearingToSector,
  boundsAround,
  circleCodeSchema,
  circleNameSchema,
  circleRing,
  compassName,
  destination,
  emergencyMobilityStateSchema,
  formatCircleCode,
  generateCircleCode,
  gridKey,
  haversineKm,
  inArc,
  indonesiaCoordQuerySchema,
  indonesiaCoordSchema,
  meanBearing,
  nicknameSchema,
  normalizeCircleCode,
  normalizeNickname,
  parseDeviceLabel,
  safetyStatusSchema,
  sectorRing,
  volcanoCodeSchema,
  volcanoLevelSchema,
  vulnerabilityCategorySchema,
} from "./index";

describe("geo: haversineKm & bearingDeg", () => {
  const pairs: ReadonlyArray<{
    name: string;
    a: readonly [number, number];
    b: readonly [number, number];
    expectedKm: number;
    toleranceKm: number;
    expectedSector: (typeof DIRECTIONS)[number];
  }> = [
    {
      name: "G. Semeru ke Alun-Alun Lumajang (~31.4 km, timur)",
      a: [112.922, -8.108] as const,
      b: [113.224, -8.133] as const,
      expectedKm: 33.4,
      toleranceKm: 0.5,
      expectedSector: "timur",
    },
    {
      name: "G. Merapi ke Tugu Yogyakarta (~26.7 km, selatan)",
      a: [110.446, -7.54] as const,
      b: [110.367, -7.783] as const,
      expectedKm: 28.4,
      toleranceKm: 0.5,
      expectedSector: "selatan",
    },
    {
      name: "G. Anak Krakatau ke Anyer (~48.5 km, timur)",
      a: [105.423, -6.102] as const,
      b: [105.884, -6.07] as const,
      expectedKm: 51.1,
      toleranceKm: 0.5,
      expectedSector: "timur",
    },
    {
      name: "G. Agung ke Denpasar (~45.5 km, barat daya)",
      a: [115.508, -8.343] as const,
      b: [115.217, -8.65] as const,
      expectedKm: 46.8,
      toleranceKm: 0.5,
      expectedSector: "barat daya",
    },
    {
      name: "G. Sinabung ke Berastagi (~13.9 km, timur)",
      a: [98.392, 3.17] as const,
      b: [98.508, 3.185] as const,
      expectedKm: 13.0,
      toleranceKm: 0.5,
      expectedSector: "timur",
    },
    {
      name: "1 derajat lintang di ekuator (~111.195 km, utara)",
      a: [110.0, 0.0] as const,
      b: [110.0, 1.0] as const,
      expectedKm: 111.195,
      toleranceKm: 0.05,
      expectedSector: "utara",
    },
  ];

  for (const tc of pairs) {
    it(`menghitung jarak & sektor akurat untuk: ${tc.name}`, () => {
      const dist = haversineKm(tc.a, tc.b);
      expect(Math.abs(dist - tc.expectedKm)).toBeLessThanOrEqual(
        tc.toleranceKm,
      );

      const bearing = bearingDeg(tc.a, tc.b);
      expect(bearing).toBeGreaterThanOrEqual(0);
      expect(bearing).toBeLessThan(360);
      expect(bearingToSector(bearing)).toBe(tc.expectedSector);
    });
  }

  it("mendukung input objek { lat, lng } maupun tuple [lng, lat] secara identik", () => {
    const distTuple = haversineKm([112.922, -8.108], [112.95, -8.15]);
    const distObj = haversineKm(
      { lat: -8.108, lng: 112.922 },
      { lat: -8.15, lng: 112.95 },
    );
    expect(distObj).toBeCloseTo(distTuple, 10);
    expect(haversineKm([112.922, -8.108], [112.922, -8.108])).toBe(0);
  });
});

describe("geo: 8 sektor mata angin (batas 45°), inArc, rings, & gridKey", () => {
  it("memetakan semua 8 sektor beserta batas persis ±22.5°", () => {
    expect(DIRECTIONS).toHaveLength(8);
    expect(DIR_SHORT["tenggara"]).toBe("TG");

    const cases: Array<[number, (typeof DIRECTIONS)[number]]> = [
      [0, "utara"],
      [22.49, "utara"],
      [22.5, "timur laut"],
      [45, "timur laut"],
      [67.49, "timur laut"],
      [67.5, "timur"],
      [90, "timur"],
      [112.5, "tenggara"],
      [135, "tenggara"],
      [157.5, "selatan"],
      [180, "selatan"],
      [202.5, "barat daya"],
      [225, "barat daya"],
      [247.5, "barat"],
      [270, "barat"],
      [292.5, "barat laut"],
      [315, "barat laut"],
      [337.49, "barat laut"],
      [337.5, "utara"],
      [360, "utara"],
      [-45, "barat laut"],
    ];

    for (const [deg, expected] of cases) {
      expect(bearingToSector(deg)).toBe(expected);
      expect(compassName(deg)).toBe(expected);
    }
  });

  it("mengevaluasi inArc dengan benar termasuk busur melintasi utara & 360°", () => {
    expect(inArc(135, { from: 112.5, to: 157.5 })).toBe(true);
    expect(inArc(112.5, { from: 112.5, to: 157.5 })).toBe(true);
    expect(inArc(157.5, { from: 112.5, to: 157.5 })).toBe(true);
    expect(inArc(112.4, { from: 112.5, to: 157.5 })).toBe(false);

    // Busur barat laut–utara (melintasi 0°/360°)
    const crossNorth = { from: 292.5, to: 382.5 };
    expect(inArc(315, crossNorth)).toBe(true);
    expect(inArc(0, crossNorth)).toBe(true);
    expect(inArc(22.5, crossNorth)).toBe(true);
    expect(inArc(25, crossNorth)).toBe(false);
    expect(inArc(290, crossNorth)).toBe(false);

    // Lingkaran penuh
    expect(inArc(243, { from: 0, to: 360 })).toBe(true);
  });

  it("menghasilkan destination, circleRing, sectorRing, boundsAround, & meanBearing", () => {
    const semeru = [112.922, -8.108] as const;

    const p5km = destination(semeru, 5, 135);
    expect(haversineKm(semeru, p5km)).toBeCloseTo(5, 2);
    expect(bearingDeg(semeru, p5km)).toBeCloseTo(135, 1);

    const circle = circleRing(semeru, 5, 64);
    expect(circle).toHaveLength(65);
    expect(circle[0]).toEqual(circle[circle.length - 1]);
    expect(haversineKm(semeru, circle[0]!)).toBeCloseTo(5, 2);

    const sector = sectorRing(semeru, 13, 112.5, 157.5, 3);
    expect(sector[0]).toEqual(semeru);
    expect(sector[sector.length - 1]).toEqual(semeru);
    expect(sector.length).toBeGreaterThanOrEqual(5);
    expect(haversineKm(semeru, sector[2]!)).toBeCloseTo(13, 2);

    const [[w, s], [e, n]] = boundsAround(semeru, 10);
    expect(w).toBeLessThan(semeru[0]);
    expect(e).toBeGreaterThan(semeru[0]);
    expect(s).toBeLessThan(semeru[1]);
    expect(n).toBeGreaterThan(semeru[1]);

    expect(meanBearing([])).toBeNull();
    const avg = meanBearing([350, 10]);
    expect(avg).not.toBeNull();
    expect(avg!.bearing).toBeCloseTo(0, 5);
    expect(avg!.strength).toBeGreaterThan(0.95);
  });

  it("menghitung gridKey kelipatan 0.002 derajat (3 desimal, tanpa -0.000)", () => {
    expect(gridKey(-8.1084, 112.9226)).toBe("-8.108,112.922");
    expect(gridKey(-8.1091, 112.9231)).toBe("-8.110,112.924");
    expect(gridKey(-0.0004, 100.0004)).toBe("0.000,100.000");
  });
});

describe("circle: generateCircleCode, normalizeNickname, & parseDeviceLabel", () => {
  it("menghasilkan kode 6 karakter alfabet 32 huruf tanpa I, O, 0, 1", () => {
    for (let i = 0; i < 100; i++) {
      const code = generateCircleCode();
      expect(code).toHaveLength(6);
      expect(CIRCLE_CODE_RE.test(code)).toBe(true);
      expect(code).not.toMatch(/[IO01]/);
    }

    expect(normalizeCircleCode(" k7q-2xm ")).toBe("K7Q2XM");
    expect(formatCircleCode("k7q2xm")).toBe("K7Q-2XM");
  });

  it("menormalisasi nama panggilan dengan NFKC, trim, rapatkan spasi, dan huruf kecil", () => {
    expect(normalizeNickname("  AYAH  ")).toBe("ayah");
    expect(normalizeNickname("Anak   –   Rina")).toBe("anak – rina");
    // Karakter full-width NFKC: "ＡＹＡＨ" -> "ayah"
    expect(normalizeNickname("　ＡＹＡＨ　")).toBe("ayah");
  });

  it("mem-parse deviceLabel OS · Browser dari User-Agent dengan akurat", () => {
    expect(
      parseDeviceLabel(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
      ),
    ).toBe("Android · Chrome");

    expect(
      parseDeviceLabel(
        "Mozilla/5.0 (Linux; Android 13; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36",
      ),
    ).toBe("Android · Samsung Internet");

    expect(
      parseDeviceLabel(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("iOS · Safari");

    expect(
      parseDeviceLabel(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0",
      ),
    ).toBe("Windows · Edge");

    expect(
      parseDeviceLabel(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:131.0) Gecko/20100101 Firefox/131.0",
      ),
    ).toBe("macOS · Firefox");

    expect(
      parseDeviceLabel(
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
      ),
    ).toBe("Linux · Chrome");

    expect(parseDeviceLabel("")).toBe("Perangkat lain");
    expect(parseDeviceLabel(undefined)).toBe("Perangkat lain");
    expect(parseDeviceLabel("curl/8.7.1")).toBe("Perangkat lain");
  });
});

describe("validators: koordinat Indonesia, kode PVMBG, & enum bersama", () => {
  it("menerima koordinat dalam wilayah Indonesia dan menolak koordinat di luar Indonesia", () => {
    expect(
      indonesiaCoordSchema.safeParse({ lat: -8.108, lng: 112.922 }).success,
    ).toBe(true);
    expect(
      indonesiaCoordSchema.safeParse({ lat: -11.5, lng: 94.5 }).success,
    ).toBe(true);
    expect(
      indonesiaCoordSchema.safeParse({ lat: 6.5, lng: 141.5 }).success,
    ).toBe(true);

    // Di luar batas Indonesia (Tokyo, Sydney, di luar batas tipis, NaN, Infinity)
    expect(
      indonesiaCoordSchema.safeParse({ lat: 35.676, lng: 139.65 }).success,
    ).toBe(false);
    expect(
      indonesiaCoordSchema.safeParse({ lat: -33.868, lng: 151.209 }).success,
    ).toBe(false);
    expect(
      indonesiaCoordSchema.safeParse({ lat: -11.51, lng: 110 }).success,
    ).toBe(false);
    expect(
      indonesiaCoordSchema.safeParse({ lat: 6.51, lng: 110 }).success,
    ).toBe(false);
    expect(
      indonesiaCoordSchema.safeParse({ lat: -7, lng: 94.49 }).success,
    ).toBe(false);
    expect(
      indonesiaCoordSchema.safeParse({ lat: -7, lng: 141.51 }).success,
    ).toBe(false);
    expect(
      indonesiaCoordSchema.safeParse({ lat: Number.NaN, lng: 112 }).success,
    ).toBe(false);
    expect(
      indonesiaCoordSchema.safeParse({ lat: -7, lng: 110, extra: 1 }).success,
    ).toBe(false);

    // Query string: tolak notasi eksponen dan koordinat luar Indonesia
    expect(
      indonesiaCoordQuerySchema.safeParse({ lat: "-8.108", lng: "112.922" })
        .success,
    ).toBe(true);
    expect(
      indonesiaCoordQuerySchema.safeParse({ lat: "-8e0", lng: "112.922" })
        .success,
    ).toBe(false);
    expect(
      indonesiaCoordQuerySchema.safeParse({ lat: "10.0", lng: "112.922" })
        .success,
    ).toBe(false);
  });

  it("memvalidasi kode gunung PVMBG dan input lingkar", () => {
    expect(volcanoCodeSchema.safeParse("SMR").success).toBe(true);
    expect(volcanoCodeSchema.safeParse("MER").success).toBe(true);
    expect(volcanoCodeSchema.safeParse("G1").success).toBe(true);
    expect(volcanoCodeSchema.safeParse("KRA123").success).toBe(true);

    expect(volcanoCodeSchema.safeParse("smr").success).toBe(false);
    expect(volcanoCodeSchema.safeParse("A").success).toBe(false);
    expect(volcanoCodeSchema.safeParse("TOOLONG").success).toBe(false);
    expect(volcanoCodeSchema.safeParse("SM-R").success).toBe(false);

    const parsedCode = circleCodeSchema.parse("k7q-2xm");
    expect(parsedCode).toBe("K7Q2XM");
    expect(circleCodeSchema.safeParse("K7O-2XM").success).toBe(false);
    expect(circleCodeSchema.safeParse("K71-2XM").success).toBe(false);

    expect(nicknameSchema.safeParse("Anak – Rina").success).toBe(true);
    expect(nicknameSchema.safeParse("a".repeat(21)).success).toBe(false);
    expect(circleNameSchema.safeParse("Keluarga Suryo").success).toBe(true);
    expect(accuracyMSchema.safeParse(15).success).toBe(true);
    expect(accuracyMSchema.safeParse(6000).success).toBe(false);
  });

  it("memvalidasi enum kerentanan, status darurat, mobilitas, dan level gunung", () => {
    for (const v of ["general", "elderly", "disability", "pregnant"]) {
      expect(vulnerabilityCategorySchema.safeParse(v).success).toBe(true);
    }
    expect(vulnerabilityCategorySchema.safeParse("vip").success).toBe(false);

    for (const s of ["safe", "evacuating", "need_help"]) {
      expect(safetyStatusSchema.safeParse(s).success).toBe(true);
    }
    expect(safetyStatusSchema.safeParse("danger").success).toBe(false);

    for (const m of ["stationary", "moving_away", "auto_exited_zone"]) {
      expect(emergencyMobilityStateSchema.safeParse(m).success).toBe(true);
    }

    expect(volcanoLevelSchema.safeParse(4).success).toBe(true);
    expect(volcanoLevelSchema.safeParse(5).success).toBe(false);
    expect(VOLCANO_LEVEL_LABELS[4]).toBe("Level IV (Awas)");
  });
});
