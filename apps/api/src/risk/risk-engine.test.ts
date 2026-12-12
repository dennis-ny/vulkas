import { describe, expect, it } from "bun:test";
import { sourcesSchema } from "@vulkas/shared";
import { Hono } from "hono";
import { securityHeaders } from "../middleware";
import {
  createMemoryPublicRiskStore,
  createPublicRiskRoutes,
} from "../routes/public";
import {
  buildRiskProfile,
  createGeohazardCacheManager,
  createMemoryGeohazardCacheStore,
  FORBIDDEN_VERDICT_PATTERNS,
  GEOHAZARD_CACHE_TTL_MS,
  type RiskVolcanoRecord,
} from "./index";

const SEMERU: RiskVolcanoRecord = {
  code: "SMR",
  name: "Semeru",
  nameNorm: "semeru",
  lat: -8.108,
  lng: 112.922,
  statusLevel: 3,
  statusLabel: "Level III (Siaga)",
  statusSince: new Date("2026-07-15T00:00:00.000Z"),
  fetchedAt: new Date("2026-12-12T08:00:00.000Z"),
  latestRecommendation: {
    source: "VAR",
    sourceRef: "VAR-SMR-20261212",
    publishedAt: new Date("2026-12-12T06:00:00.000Z"),
    recommendation:
      "Masyarakat tidak beraktivitas dalam radius 5 km dari kawah/puncak dan sektor tenggara sepanjang Besuk Kobokan sejauh 13 km.",
    extractionStatus: "ok",
    extracted: {
      zones: [
        {
          radius_km: 5,
          reference: "puncak",
          sectors: null,
          along: null,
          quote: "radius 5 km dari kawah/puncak",
        },
        {
          radius_km: 13,
          reference: "pusat_erupsi",
          sectors: ["tenggara"],
          along: "Besuk Kobokan",
          quote: "sektor tenggara sepanjang Besuk Kobokan sejauh 13 km",
        },
        {
          radius_km: 1,
          reference: "lainnya",
          sectors: null,
          along: null,
          quote: "radius 1 km dari pulau baru",
        },
      ],
    },
  },
};

const BROMO: RiskVolcanoRecord = {
  code: "BRO",
  name: "Bromo",
  nameNorm: "bromo",
  lat: -7.942,
  lng: 112.95,
  statusLevel: 2,
  statusLabel: "Level II (Waspada)",
  statusSince: new Date("2026-07-14T00:00:00.000Z"),
  fetchedAt: new Date("2026-12-12T08:00:00.000Z"),
  latestRecommendation: {
    source: "VAR",
    sourceRef: "VAR-BRO-1",
    publishedAt: new Date("2026-12-12T06:00:00.000Z"),
    recommendation: "Lihat laporan resmi pengamatan G. Bromo.",
    extractionStatus: "failed",
    extracted: null,
  },
};

function assertNoForbiddenVerdict(text: string) {
  for (const pattern of FORBIDDEN_VERDICT_PATTERNS) {
    expect(pattern.test(text)).toBe(false);
  }
}

describe("CORE-05: geohazard_cache manager (R-GRID ~220m, TTL 24 jam, single-flight)", () => {
  it("meng-cache payload per grid ~220m, deduplikasi paralel, dan menjaga cache lama bila upstream gagal", async () => {
    let nowMs = Date.parse("2026-12-12T10:00:00.000Z");
    let fetchCalls = 0;
    let shouldFail = false;

    const store = createMemoryGeohazardCacheStore();
    const manager = createGeohazardCacheManager({
      store,
      now: () => nowMs,
      fetcher: async () => {
        fetchCalls += 1;
        if (shouldFail) throw new Error("upstream timeout");
        await new Promise((r) => setTimeout(r, 10));
        return {
          provinsi: "Jawa Timur",
          kab_kota: "Lumajang",
          volcano: { namobj: "Gunung Semeru", indga: 2 },
          ground_movement: { unsur: "Rendah" },
        };
      },
    });

    // Jalur baca murni tidak memanggil upstream
    const missRead = await manager.getCachedOnly(-8.15, 112.966);
    expect(missRead.payload).toBeNull();
    expect(fetchCalls).toBe(0);

    // 5 request paralel ke grid yang sama (-8.150,112.966) hanya memanggil fetcher 1x
    const parallel = await Promise.all([
      manager.ensureFresh(-8.15, 112.966),
      manager.ensureFresh(-8.1502, 112.9662),
      manager.ensureFresh(-8.1498, 112.9658),
      manager.ensureFresh(-8.15, 112.966),
      manager.ensureFresh(-8.15, 112.966),
    ]);
    expect(fetchCalls).toBe(1);
    expect(parallel[0]!.payload?.provinsi).toBe("Jawa Timur");
    expect(parallel[0]!.stale).toBe(false);

    // Hit dalam < 24 jam membaca cache tanpa panggil upstream
    nowMs += 60 * 60_000;
    const hit = await manager.ensureFresh(-8.15, 112.966);
    expect(hit.fromCache).toBe(true);
    expect(hit.stale).toBe(false);
    expect(fetchCalls).toBe(1);

    // Setelah > 24 jam & upstream gagal -> kembalikan cache lama (stale: true), TIDAK dihapus!
    nowMs += GEOHAZARD_CACHE_TTL_MS + 1000;
    shouldFail = true;
    const staleFallback = await manager.ensureFresh(-8.15, 112.966);
    expect(fetchCalls).toBe(2);
    expect(staleFallback.fromCache).toBe(true);
    expect(staleFallback.stale).toBe(true);
    expect(staleFallback.payload?.provinsi).toBe("Jawa Timur");
    expect(store.size()).toBe(1);

    // Purge entri lebih tua dari 7 hari
    nowMs += 8 * 24 * 60 * 60_000;
    const purged = await manager.purgeExpired();
    expect(purged).toBe(1);
    expect(store.size()).toBe(0);
  });
});

describe("CORE-05: buildRiskProfile & semua variasi kalimat status baku (R-STATUS)", () => {
  it("mencocokkan gunung via KRB namobj, mengevaluasi sektor tenggara, dan bebas kata vonis terlarang", () => {
    // Titik ~6.8 km arah tenggara dari puncak Semeru (-8.108, 112.922)
    const profile = buildRiskProfile(
      -8.151,
      112.965,
      {
        volcanoes: [BROMO, SEMERU],
        geohazardPayload: {
          provinsi: "Jawa Timur",
          kab_kota: "Lumajang",
          volcano: {
            namobj: "Gunung Api Semeru",
            indga: 2,
            remark: "Kawasan Rawan Bencana II",
          },
          ground_movement: { unsur: "Rendah", keterangan: "Stabil" },
          earthquake: { kelas: "Menengah", namobj: "Lumajang" },
          tsunami: "Tidak Berpotensi",
          volcano_advisory: {
            remark: "Informasi saran pemantauan — bukan KRB resmi.",
          },
        },
      },
      { nickname: "Ayah" },
    );

    expect(profile.volcano?.code).toBe("SMR");
    expect(profile.volcano?.match).toBe("krb");
    expect(profile.volcano?.sector_name).toBe("tenggara");
    expect(profile.volcano?.status_label).toBe("Level III (Siaga)");
    expect(profile.exclusion.primary_radius_km).toBe(5);
    expect(profile.exclusion.inside_primary).toBe(false);
    expect(profile.exclusion.in_sector_warning).toBe(true);
    expect(profile.exclusion.sector_warnings[0]).toBe(
      "Berada di arah tenggara ≤ 13 km dari puncak — periksa rekomendasi resmi (Besuk Kobokan).",
    );
    expect(profile.exclusion.not_mappable_notes).toEqual([
      "radius 1 km dari pulau baru",
    ]);
    expect(profile.geohazard.krb_level).toBe("KRB II");
    expect(profile.geohazard.landslide_class).toBe("Rendah");
    expect(profile.geohazard.earthquake_class).toBe("Menengah");
    expect(profile.geohazard.tsunami).toBe("Tidak Berpotensi");
    expect(profile.geohazard.volcano_advisory).toBe(
      "Informasi saran pemantauan — bukan KRB resmi.",
    );

    expect(profile.status_line).toContain("Ayah — ");
    expect(profile.status_line).toContain("km dari puncak G. Semeru, di luar radius larangan 5 km");
    expect(profile.status_line).toContain("KRB II");
    expect(profile.status_line).toContain("Kerentanan Longsor: Rendah");
    expect(profile.status_warnings[0]).toStartWith("⚠ Berada di arah tenggara");
    assertNoForbiddenVerdict(profile.status_text);
  });

  it("menghasilkan seluruh variasi kalimat status baku (Bagian 8.3) tanpa satu pun kata vonis terlarang", () => {
    // 1. Di dalam radius utama (3 km dari Semeru) + source='pin'
    const insidePin = buildRiskProfile(
      -8.125,
      112.938,
      {
        volcanoes: [SEMERU],
        geohazardPayload: {
          volcano: { namobj: "Semeru", indga: "III" },
          ground_movement: { unsur: "Tinggi" },
        },
      },
      { nickname: "Ayah", source: "pin", pinLabel: "Ladang Kopi" },
    );
    expect(insidePin.exclusion.inside_primary).toBe(true);
    expect(insidePin.status_line).toContain("Ayah — check-in di Ladang Kopi •");
    expect(insidePin.status_line).toContain("di dalam radius larangan 5 km");
    expect(insidePin.status_line).toContain("KRB III");
    assertNoForbiddenVerdict(insidePin.status_text);

    // 2. Tanpa zona utama (extraction failed -> Bromo) + source='with_member' + usia lokasi 2 hari
    const unreadableWithMember = buildRiskProfile(
      -7.96,
      112.96,
      {
        volcanoes: [BROMO, SEMERU],
        geohazardPayload: {
          volcano: null,
          ground_movement: null,
          volcano_advisory: { remark: "Catatan advisory non-KRB" },
        },
      },
      {
        nickname: "Nenek",
        source: "with_member",
        withMemberName: "Ibu",
        locationAgeMs: 2 * 24 * 60 * 60_000,
      },
    );
    expect(unreadableWithMember.volcano?.code).toBe("BRO");
    expect(unreadableWithMember.volcano?.match).toBe("nearest");
    expect(unreadableWithMember.exclusion.unreadable).toBe(true);
    expect(unreadableWithMember.geohazard.krb_level).toBeNull();
    expect(unreadableWithMember.geohazard.volcano_advisory).toBe(
      "Catatan advisory non-KRB",
    );
    expect(unreadableWithMember.status_line).toContain("Nenek — bersama Ibu •");
    expect(unreadableWithMember.status_line).toContain(
      "Radius larangan: lihat rekomendasi resmi",
    );
    expect(unreadableWithMember.status_line).toContain("Di luar KRB terpetakan");
    expect(unreadableWithMember.status_line).toContain(
      "Kerentanan Longsor: tidak terpetakan",
    );
    expect(unreadableWithMember.status_line).toContain("(lokasi 2 hari lalu)");
    assertNoForbiddenVerdict(unreadableWithMember.status_text);

    // 3. Cache geohazard belum tersedia (hazard_unavailable) + lokasi 25 menit lalu
    const noHazard = buildRiskProfile(
      -8.151,
      112.965,
      {
        volcanoes: [SEMERU],
        geohazardPayload: null,
      },
      {
        nickname: "Budi",
        locationAgeMs: 25 * 60_000,
      },
    );
    expect(noHazard.hazard_unavailable).toBe(true);
    expect(noHazard.status_line).toContain("Data KRB belum tersedia");
    expect(noHazard.status_line).toContain("Kerentanan Longsor: belum tersedia");
    expect(noHazard.status_line).toContain("(lokasi 25 menit lalu)");
    assertNoForbiddenVerdict(noHazard.status_text);
  });
});

describe("CORE-05: GET /api/public/risk (validasi, cache, sources, & rate-limit)", () => {
  it("mengembalikan profil risiko lengkap + blok sources valid, menolak koordinat luar Indonesia, dan menegakkan rate limit", async () => {
    const riskStore = createMemoryPublicRiskStore();
    riskStore.setVolcanoes([SEMERU, BROMO]);

    let upstreamCalls = 0;
    const geoManager = createGeohazardCacheManager({
      store: createMemoryGeohazardCacheStore(),
      fetcher: async () => {
        upstreamCalls += 1;
        return {
          provinsi: "Jawa Timur",
          kab_kota: "Lumajang",
          volcano: { namobj: "Semeru", indga: 2 },
          ground_movement: { unsur: "Rendah" },
          earthquake: { kelas: "Menengah" },
          tsunami: "Tidak Berpotensi",
        };
      },
    });

    const app = new Hono();
    app.use("*", securityHeaders());
    app.route(
      "/api/public",
      createPublicRiskRoutes({
        store: riskStore,
        geohazardCache: geoManager,
        rateLimit: { limit: 3, windowMs: 60_000 },
      }),
    );

    // 1. Valid request pertama -> fetch upstream & cache
    const res1 = await app.request("/api/public/risk?lat=-8.151&lng=112.965");
    expect(res1.status).toBe(200);
    const json1 = await res1.json();

    expect(json1.risk_profile.volcano.code).toBe("SMR");
    expect(json1.risk_profile.geohazard.krb_level).toBe("KRB II");
    expect(json1.cache.from_cache).toBe(false);
    expect(upstreamCalls).toBe(1);
    expect(sourcesSchema.safeParse(json1.sources).success).toBe(true);
    assertNoForbiddenVerdict(json1.risk_profile.status_text);

    // 2. Request kedua pada grid sama -> baca cache tanpa panggilan upstream
    const res2 = await app.request("/api/public/risk?lat=-8.151&lng=112.965");
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(json2.cache.from_cache).toBe(true);
    expect(upstreamCalls).toBe(1);

    // 3. Koordinat di luar Indonesia -> 400
    const badRes = await app.request("/api/public/risk?lat=35.676&lng=139.65");
    expect(badRes.status).toBe(400);

    // 4. Request ke-4 dalam window (limit = 3) -> 429
    const limitedRes = await app.request(
      "/api/public/risk?lat=-8.151&lng=112.965",
    );
    expect(limitedRes.status).toBe(429);
  });
});
