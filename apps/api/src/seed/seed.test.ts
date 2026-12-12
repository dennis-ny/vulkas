import { describe, expect, test } from "bun:test";
import { hashPassword, validatePassword } from "../scripts/create-admin";
import { AGENCY_SEEDS, seedAgencies } from "./agencies";

describe("AGENCY_SEEDS", () => {
  test("tepat 9 instansi unik dengan kata kunci valid", () => {
    expect(AGENCY_SEEDS).toHaveLength(9);
    expect(new Set(AGENCY_SEEDS.map((a) => a.id)).size).toBe(9);
    expect(new Set(AGENCY_SEEDS.map((a) => a.name.toLowerCase())).size).toBe(9);
    for (const a of AGENCY_SEEDS) {
      const kw = a.keywords as string[];
      expect(kw.length).toBeGreaterThanOrEqual(1);
      expect(kw.length).toBeLessThanOrEqual(20);
      expect(new Set(kw).size).toBe(kw.length);
      for (const k of kw) expect(k.trim().length).toBeGreaterThan(0);
      for (const k of kw) expect(k.length).toBeLessThanOrEqual(40);
      expect(a.maxCapacity).toBeGreaterThanOrEqual(1);
      expect(a.maxCapacity).toBeLessThanOrEqual(100);
    }
  });
});

describe("seedAgencies", () => {
  test("idempotent: hanya mengisi saat tabel kosong", async () => {
    let rows = 0;
    const fake = {
      agency: {
        count: async () => rows,
        createMany: async ({ data }: { data: unknown[] }) => {
          rows += data.length;
          return { count: data.length };
        },
      },
    };
    expect(await seedAgencies(fake as never)).toEqual({ seeded: true, count: 9 });
    expect(await seedAgencies(fake as never)).toEqual({ seeded: false, count: 9 });
  });
});

describe("create-admin", () => {
  test("validasi panjang kata sandi 12..128", () => {
    expect(validatePassword("pendek")).not.toBeNull();
    expect(validatePassword("a".repeat(12))).toBeNull();
    expect(validatePassword("a".repeat(129))).not.toBeNull();
  });
  test("hash argon2id dan bisa diverifikasi", async () => {
    const h = await hashPassword("kata-sandi-uji-123");
    expect(h.startsWith("$argon2id$")).toBe(true);
    expect(await Bun.password.verify("kata-sandi-uji-123", h)).toBe(true);
    expect(await Bun.password.verify("salah", h)).toBe(false);
  });
});
