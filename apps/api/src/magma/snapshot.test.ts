import { describe, expect, it } from "bun:test";
import { OFFICIAL_ATTRIBUTION, sourcesSchema } from "@vulkas/shared";
import {
  createPostmanSnapshotReader,
  getPostmanSnapshot,
  SNAPSHOT_MY_LOCATION_COORD,
  withSnapshotFallback,
} from "./snapshot";
import {
  buildSources,
  combineSources,
  hasMagmaCredentials,
  resolveMagmaDataMode,
} from "./sources";

describe("magma snapshot reader (Postman collection)", () => {
  it("mengindeks 69 gunung api, status-date, VAR, VEN, VONA, visual, helicorder, ground-movement, earthquake-tsunami, & map-layers", () => {
    const snap = getPostmanSnapshot();

    const volcanoes = snap.volcanoList();
    expect(volcanoes).toHaveLength(69);
    expect(volcanoes.some((v) => v.ga_code === "SMR")).toBe(true);

    const statusDate = snap.statusDate();
    expect(statusDate.latest.length).toBeGreaterThan(0);

    const allVars = snap.varAll();
    expect(allVars).toHaveLength(69);

    const smrVars = snap.varsFor("SMR");
    expect(smrVars.length).toBeGreaterThan(0);

    const allVens = snap.venAll();
    expect(allVens.length).toBeGreaterThan(0);

    const allVonas = snap.vonaAll();
    expect(allVonas.length).toBeGreaterThan(0);

    const gms = snap.groundMovements();
    expect(gms.length).toBeGreaterThan(0);

    const eqs = snap.earthquakes();
    expect(eqs.length).toBeGreaterThan(0);

    const layers = snap.mapLayers();
    expect(layers.workspaces.length).toBeGreaterThan(0);
    expect(Array.isArray(layers.layers)).toBe(true);
  });

  it("myLocation hanya mengembalikan contoh untuk koordinat resmi Postman (-7.542, 110.446) dan null untuk titik lain", () => {
    const snap = createPostmanSnapshotReader();

    const exact = snap.myLocation(
      SNAPSHOT_MY_LOCATION_COORD.lat,
      SNAPSHOT_MY_LOCATION_COORD.lng,
    );
    expect(exact).not.toBeNull();
    expect(typeof exact?.provinsi).toBe("string");

    // Koordinat lain (Semeru, Jakarta) WAJIB null
    expect(snap.myLocation(-8.108, 112.922)).toBeNull();
    expect(snap.myLocation(-6.2, 106.8)).toBeNull();
  });
});

describe("sources metadata & fallback otomatis Mode Snapshot Lokal", () => {
  it("membentuk blok sources standar yang lolos sourcesSchema", () => {
    const src = buildSources({
      mode: "LIVE API",
      updatedAt: "2026-12-12T00:00:00.000Z",
    });

    expect(sourcesSchema.safeParse(src).success).toBe(true);
    expect(src.provider).toBe(OFFICIAL_ATTRIBUTION.provider);
    expect(src.disclaimer).toBe(OFFICIAL_ATTRIBUTION.disclaimer);
    expect(src.mode).toBe("LIVE API");
    expect(src.stale).toBe(false);
    expect(src.stale_sources).toEqual([]);

    const combined = combineSources([
      src,
      buildSources({
        mode: "SNAPSHOT LOKAL",
        updatedAt: "2026-12-12T01:00:00.000Z",
        staleSources: ["var"],
      }),
    ]);

    expect(combined.mode).toBe("SNAPSHOT LOKAL");
    expect(combined.stale).toBe(true);
    expect(combined.stale_sources).toEqual(["var"]);
    expect(combined.updated_at).toBe("2026-12-12T01:00:00.000Z");
  });

  it("otomatis memakai Snapshot Lokal dengan sources.mode === 'SNAPSHOT LOKAL' saat MAGMA_APP_ID dikosongkan", async () => {
    const emptyEnv = { MAGMA_APP_ID: "", MAGMA_SECRET_KEY: "" };
    expect(hasMagmaCredentials(emptyEnv)).toBe(false);
    expect(resolveMagmaDataMode(emptyEnv)).toBe("SNAPSHOT LOKAL");

    let liveCalled = false;
    const snap = getPostmanSnapshot();

    const volcanoesResult = await withSnapshotFallback({
      env: emptyEnv,
      liveLoader: async () => {
        liveCalled = true;
        return [];
      },
      snapshotLoader: () => snap.volcanoList(),
    });

    const recsResult = await withSnapshotFallback({
      env: emptyEnv,
      liveLoader: async () => {
        liveCalled = true;
        return [];
      },
      snapshotLoader: () => snap.varAll(),
    });

    expect(liveCalled).toBe(false);
    expect(volcanoesResult.data).toHaveLength(69);
    expect(volcanoesResult.sources.mode).toBe("SNAPSHOT LOKAL");
    expect(recsResult.data).toHaveLength(69);
    expect(recsResult.sources.mode).toBe("SNAPSHOT LOKAL");
  });

  it("jatuh mulus ke Snapshot Lokal dengan penanda stale saat loader live gagal", async () => {
    const validEnv = {
      MAGMA_APP_ID: "11111111-2222-4333-8444-555555555555",
      MAGMA_SECRET_KEY: "dummy-secret-for-unit-test",
    };
    const snap = getPostmanSnapshot();

    const fallback = await withSnapshotFallback({
      env: validEnv,
      staleSourceName: "volcano_list",
      liveLoader: async () => {
        throw new Error("upstream 503");
      },
      snapshotLoader: () => snap.volcanoList(),
    });

    expect(fallback.data).toHaveLength(69);
    expect(fallback.sources.mode).toBe("SNAPSHOT LOKAL");
    expect(fallback.sources.stale).toBe(true);
    expect(fallback.sources.stale_sources).toEqual(["volcano_list"]);
  });
});
