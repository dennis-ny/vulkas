import { describe, expect, it } from "bun:test";
import {
  arcsFor,
  createLlmClient,
  createMemoryLlmUsageStore,
  detectHazards,
  parseDirections,
  parseHeuristic,
  summarizeRekomendasi,
  validateLlmZonesPayload,
  validatePicProposals,
  type LlmLogger,
} from "./index";

const SEMERU_RECOMMENDATION_TEXT = `Rekomendasi
1. Tidak melakukan aktivitas apapun di sektor tenggara di sepanjang Besuk Kobokan, sejauh 13 km dari puncak (pusat erupsi). Di luar jarak tersebut, masyarakat tidak melakukan aktivitas pada jarak 500 meter dari tepi sungai (sempadan sungai) di sepanjang Besuk Kobokan karena berpotensi terlanda perluasan awan panas hingga jarak 17 km dari puncak dan aliran lahar.
2. Tidak beraktivitas dalam radius 5 Km dari kawah/puncak Gunung Api Semeru karena rawan terhadap bahaya lontaran batu (pijar).
3. Mewaspadai potensi awan panas, guguran lava, dan lahar di sepanjang aliran sungai/lembah yang berhulu di puncak Gunung Api Semeru, terutama sepanjang Besuk Kobokan, Besuk Bang, Besuk Kembar, dan Besuk Sat serta potensi lahar pada sungai-sungai kecil yang merupakan anak sungai dari Besuk Kobokan.`;

function createSilentLogger() {
  const logs: string[] = [];
  const logger: LlmLogger = {
    warn: (m) => logs.push(m),
    error: (m) => logs.push(m),
  };
  return { logs, logger };
}

describe("rekomendasi heuristic extractor", () => {
  it("mengekstrak teks rekomendasi Semeru: radius utama 5 km + sektor tenggara 13 km & 17 km tanpa sempadan 500 m", () => {
    const raw = parseHeuristic(SEMERU_RECOMMENDATION_TEXT);
    const analysis = summarizeRekomendasi(
      SEMERU_RECOMMENDATION_TEXT,
      raw,
      "heuristik",
    );

    expect(analysis.main_radius_km).toBe(5);
    expect(analysis.max_extent_km).toBe(17);

    // Pastikan sempadan 500 m (0.5 km) TIDAK masuk
    expect(analysis.zones.some((z) => z.radius_km === 0.5)).toBe(false);

    // Zona utama 5 km (circle)
    const circle5 = analysis.zones.find(
      (z) => z.type === "circle" && z.radius_km === 5,
    );
    expect(circle5).toBeDefined();

    // Sektor tenggara 13 km & 17 km
    const sector13 = analysis.zones.find(
      (z) => z.type === "sector" && z.radius_km === 13,
    );
    const sector17 = analysis.zones.find(
      (z) => z.type === "sector" && z.radius_km === 17,
    );
    expect(sector13?.directions).toEqual(["tenggara"]);
    expect(sector13?.arcs).toEqual([{ from: 112.5, to: 157.5 }]);
    expect(sector17?.directions).toEqual(["tenggara"]);
    expect(sector17?.arcs).toEqual([{ from: 112.5, to: 157.5 }]);

    // Tag ancaman
    expect(analysis.hazards).toEqual([
      "Awan Panas",
      "Guguran Lava",
      "Potensi Lahar",
      "Lontaran Batu Pijar",
    ]);
  });

  it("mengabaikan tinggi kolom abu & elevasi mdpl, memetakan rentang arah & arcsFor lintas utara, dan mendeteksi 7 tag ancaman", () => {
    const textWithHeight =
      "Teramati tinggi kolom abu sekitar 1500 meter di atas puncak (5176 mdpl). 1. Tidak beraktivitas dalam radius 3 km dari kawah dan sektoral selatan-timur sejauh 7 km karena bahaya hujan abu, gas beracun SO2, dan letusan freatik.";
    const analysis = summarizeRekomendasi(
      textWithHeight,
      parseHeuristic(textWithHeight),
      "heuristik",
    );

    expect(analysis.main_radius_km).toBe(3);
    expect(analysis.zones.some((z) => z.radius_km === 1.5)).toBe(false);
    const sector7 = analysis.zones.find(
      (z) => z.type === "sector" && z.radius_km === 7,
    );
    expect(sector7?.directions).toEqual(["timur", "tenggara", "selatan"]);

    expect(parseDirections("selatan-timur")).toEqual([
      "selatan",
      "tenggara",
      "timur",
    ]);
    expect(arcsFor(["utara", "barat laut"])).toEqual([
      { from: 292.5, to: 382.5 },
    ]);
    expect(
      arcsFor([
        "utara",
        "timur laut",
        "timur",
        "tenggara",
        "selatan",
        "barat daya",
        "barat",
        "barat laut",
      ]),
    ).toEqual([{ from: 0, to: 360 }]);

    expect(
      detectHazards(
        "Awan panas, guguran lava, lahar, hujan abu, lontaran batu pijar, gas beracun H2S, letusan freatik",
      ),
    ).toEqual([
      "Awan Panas",
      "Guguran Lava",
      "Potensi Lahar",
      "Hujan Abu",
      "Lontaran Batu Pijar",
      "Gas Beracun",
      "Letusan Freatik",
    ]);
  });
});

describe("LLM OpenAI-compatible adapter, kuota llm_usage, validator, & fallback", () => {
  it("jatuh instan ke parser lokal saat LLM_BASE_URL kosong tanpa memanggil fetch", async () => {
    let fetchCalled = false;
    const client = createLlmClient({
      baseUrl: "",
      model: "",
      usageStore: createMemoryLlmUsageStore(),
      fetchImpl: async () => {
        fetchCalled = true;
        return new Response("{}");
      },
    });

    expect(client.isEnabled()).toBe(false);
    const res = await client.analyzeRekomendasi(SEMERU_RECOMMENDATION_TEXT);
    expect(fetchCalled).toBe(false);
    expect(res.engine).toBe("heuristik");
    expect(res.main_radius_km).toBe(5);
    expect(res.max_extent_km).toBe(17);
  });

  it("jatuh mulus ke parser lokal saat LLM mengembalikan JSON rusak atau HTTP 429 dan mencatat llm_usage", async () => {
    const usageStore = createMemoryLlmUsageStore();
    const { logs, logger } = createSilentLogger();
    const secretApiKey = "sk-test-secret-do-not-leak-999";
    let currentTime = Date.UTC(2026, 11, 12, 2, 0, 0);

    // 1) JSON rusak -> fallback ke heuristik tanpa melempar error
    const brokenClient = createLlmClient({
      baseUrl: "http://localhost:11434/v1",
      model: "qwen2.5:7b",
      apiKey: secretApiKey,
      usageStore,
      now: () => currentTime,
      logger,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: "Maaf, bukan JSON valid {{{{" } }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    });

    const fallbackBroken = await brokenClient.analyzeRekomendasi(
      SEMERU_RECOMMENDATION_TEXT,
    );
    expect(fallbackBroken.engine).toBe("heuristik");
    expect(fallbackBroken.main_radius_km).toBe(5);
    expect((await brokenClient.getStatus()).today_requests).toBe(1);

    // 2) HTTP 429 -> fallback ke heuristik & tahan selama Retry-After
    let calls429 = 0;
    const rateLimitedClient = createLlmClient({
      baseUrl: "http://localhost:11434/v1",
      model: "qwen2.5:7b",
      apiKey: secretApiKey,
      usageStore,
      now: () => currentTime,
      logger,
      fetchImpl: async () => {
        calls429 += 1;
        return new Response("Too Many Requests", {
          status: 429,
          headers: { "retry-after": "300" },
        });
      },
    });

    const fallback429 = await rateLimitedClient.analyzeRekomendasi(
      "1. Tidak beraktivitas dalam radius 4 km dari puncak G. Merapi.",
    );
    expect(fallback429.engine).toBe("heuristik");
    expect(fallback429.main_radius_km).toBe(4);
    expect(calls429).toBe(1);

    // Panggilan kedua selama masa Retry-After tidak menembak endpoint LLM lagi
    await rateLimitedClient.analyzeRekomendasi(
      "1. Tidak beraktivitas dalam radius 2 km dari kawah.",
    );
    expect(calls429).toBe(1);
    expect(logs.join("\n")).not.toContain(secretApiKey);
  });

  it("menegakkan batas kuota harian llm_usage dan validator ketat zona/PIC", async () => {
    const usageStore = createMemoryLlmUsageStore();
    const { logger } = createSilentLogger();
    let calls = 0;

    const client = createLlmClient({
      baseUrl: "http://localhost:11434/v1",
      model: "qwen2.5:7b",
      dailyLimit: 1,
      usageStore,
      logger,
      fetchImpl: async () => {
        calls += 1;
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    zones: [
                      { type: "circle", radius_km: 5 },
                      {
                        type: "sector",
                        radius_km: 13,
                        directions: ["tenggara"],
                      },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });

    const first = await client.analyzeRekomendasi(SEMERU_RECOMMENDATION_TEXT);
    expect(first.engine).toBe("llm:qwen2.5:7b");
    expect(first.main_radius_km).toBe(5);
    expect(calls).toBe(1);

    // Request kedua melebihi dailyLimit=1 -> otomatis fallback ke heuristik
    const second = await client.analyzeRekomendasi(
      "1. Radius 3 km dari kawah G. Lewotobi.",
    );
    expect(second.engine).toBe("heuristik");
    expect(second.main_radius_km).toBe(3);
    expect(calls).toBe(1);

    // Validator ketat menolak radius ilegal / arah tidak kanonik
    expect(
      validateLlmZonesPayload({
        zones: [{ type: "circle", radius_km: 999 }],
      }),
    ).toBeNull();
    expect(
      validateLlmZonesPayload({
        zones: [{ type: "sector", radius_km: 5, directions: ["atas"] }],
      }),
    ).toBeNull();

    // Validator PIC menolak instansi nonaktif, membersihkan HTML, & memvalidasi point_owners
    const validated = validatePicProposals(
      [{ id: "VAR-SMR", points: ["Poin 1", "Poin 2"] }],
      [
        { id: "pic-pvmbg", active: true },
        { id: "pic-bpbd", active: true },
        { id: "pic-nonaktif", active: false },
      ],
      {
        assignments: [
          {
            item_id: "VAR-SMR",
            primary_agency_id: "pic-pvmbg",
            support_agency_ids: ["pic-bpbd", "pic-nonaktif", "pic-pvmbg"],
            point_owners: [
              { index: 0, agency_id: "pic-bpbd" },
              { index: 1, agency_id: "pic-nonaktif" },
              { index: 99, agency_id: "pic-bpbd" },
            ],
            reason: "<b>Pemantauan</b> aktif gunung api.",
          },
        ],
      },
    );

    const prop = validated.get("VAR-SMR");
    expect(prop).toBeDefined();
    expect(prop?.primary_agency_id).toBe("pic-pvmbg");
    expect(prop?.support_agency_ids).toEqual(["pic-bpbd"]);
    expect(prop?.point_owners).toEqual(["pic-bpbd", "pic-pvmbg"]);
    expect(prop?.reason).toBe("Pemantauan aktif gunung api.");
  });
});
