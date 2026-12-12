import { describe, expect, test } from "bun:test";
import { isDemTileInIndonesia, validateDemParams } from "./dem";

describe("DEM proxy validation & Indonesia bbox", () => {
  test("menerima tile Semeru pada z=12", () => {
    // Semeru: lng 112.92, lat -8.108 -> z=12: x=3332, y=2140
    const parsed = validateDemParams("12", "3332", "2140.png");
    expect(parsed).toEqual({ z: 12, x: 3332, y: 2140 });
    expect(isDemTileInIndonesia(12, 3332, 2140)).toBe(true);
  });

  test("menolak koordinat di luar batas atau format salah dengan 400", () => {
    expect(() => validateDemParams("13", "0", "0.png")).toThrow();
    expect(() => validateDemParams("-1", "0", "0.png")).toThrow();
    expect(() => validateDemParams("10", "9999", "0.png")).toThrow();
    expect(() => validateDemParams("10", "500", "500.jpg")).toThrow();
    expect(() => validateDemParams("abc", "0", "0.png")).toThrow();
  });

  test("menolak tile di luar wilayah Indonesia (Eropa/AS) dengan 404", () => {
    // London area z=10: x=511, y=340
    expect(isDemTileInIndonesia(10, 511, 340)).toBe(false);
    expect(() => validateDemParams("10", "511", "340.png")).toThrow();
  });
});

