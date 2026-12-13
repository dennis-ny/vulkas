import { describe, expect, it } from "bun:test";
import {
  createMagmaClient,
  createMemoryMagmaAuthStore,
  expiryFrom,
  isOfficialMagmaPath,
  LOGIN_COOLDOWN_MS,
  MagmaError,
  officialUrl,
  type MagmaLogger,
} from "./index";

const TEST_BASE_URL = "https://vsi.esdm.go.id/data";
const TEST_APP_ID = "11111111-2222-4333-8444-555555555555";
const TEST_SECRET = "SUPER_SECRET_MAGMA_KEY_DO_NOT_LEAK_987654";
const TEST_TOKEN = "eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.TOP_SECRET_BEARER_TOKEN";

function createTestLogger() {
  const logs: string[] = [];
  const logger: MagmaLogger = {
    info: (m) => logs.push(m),
    warn: (m) => logs.push(m),
    error: (m) => logs.push(m),
  };
  return { logs, logger };
}

describe("magma whitelist & expiryFrom", () => {
  it("menerima seluruh endpoint resmi dan menolak path di luar whitelist", () => {
    expect(isOfficialMagmaPath("/api/login/stakeholder")).toBe(true);
    expect(isOfficialMagmaPath("/api/v2/volcano/list")).toBe(true);
    expect(isOfficialMagmaPath("/api/v2/volcano/list/status-date")).toBe(true);
    expect(isOfficialMagmaPath("/api/v2/volcano/var")).toBe(true);
    expect(isOfficialMagmaPath("/api/v2/volcano/var/SMR")).toBe(true);
    expect(isOfficialMagmaPath("/api/v2/volcano/var/filter")).toBe(true);
    expect(isOfficialMagmaPath("/api/v2/volcano/ven")).toBe(true);
    expect(isOfficialMagmaPath("/api/v2/volcano/ven/filter")).toBe(true);
    expect(isOfficialMagmaPath("/api/v2/volcano/vona")).toBe(true);
    expect(isOfficialMagmaPath("/api/v2/volcano/vona/filter")).toBe(true);
    expect(isOfficialMagmaPath("/api/v2/volcano/visual")).toBe(true);
    expect(isOfficialMagmaPath("/api/v2/volcano/helicorder")).toBe(true);
    expect(
      isOfficialMagmaPath("/api/v2/volcano/helicorder/SMR.EHZ.VG.00/detail"),
    ).toBe(true);
    expect(isOfficialMagmaPath("/api/v2/ground-movement")).toBe(true);
    expect(isOfficialMagmaPath("/api/v2/earthquake-tsunami")).toBe(true);
    expect(isOfficialMagmaPath("/api/public/geohazard/my-location")).toBe(true);
    expect(isOfficialMagmaPath("/api/public/geohazard/map-layer/wms")).toBe(
      true,
    );
    expect(isOfficialMagmaPath("/api/public/geohazard/map-layer/layers")).toBe(
      true,
    );

    // Ditolak sebelum request dikirim
    expect(isOfficialMagmaPath("/api/v2/admin/users")).toBe(false);
    expect(isOfficialMagmaPath("/api/v1/volcano/list")).toBe(false);
    expect(isOfficialMagmaPath("/api/v2/volcano/var/smr")).toBe(false);
    expect(isOfficialMagmaPath("/api/v2/volcano/var/../secret")).toBe(false);
    expect(isOfficialMagmaPath("/api/v2/volcano/list?injected=1")).toBe(false);

    expect(() => officialUrl(TEST_BASE_URL, "/api/v2/non-official")).toThrow(
      MagmaError,
    );
  });

  it("menghitung expiryFrom ke 00:00 UTC hari berikutnya", () => {
    const exp = expiryFrom("2026-12-12 23:59:59");
    expect(exp.toISOString()).toBe("2026-12-13T00:00:00.000Z");
  });
});

describe("magma client: single-flight login lock & 1-hour DB cooldown", () => {
  it("10 request paralel saat cold-start hanya memanggil /api/login/stakeholder tepat 1 kali", async () => {
    const store = createMemoryMagmaAuthStore();
    const { logs, logger } = createTestLogger();
    const nowMs = Date.UTC(2026, 11, 12, 8, 0, 0);

    let loginCalls = 0;
    let listCalls = 0;

    const fetchMock = async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/login/stakeholder")) {
        loginCalls += 1;
        await Bun.sleep(15);
        return new Response(
          JSON.stringify({
            token: TEST_TOKEN,
            type: "Bearer",
            expired_at: "2026-12-12",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("/api/v2/volcano/list")) {
        listCalls += 1;
        return new Response(JSON.stringify([{ ga_code: "SMR" }]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    const client = createMagmaClient({
      baseUrl: TEST_BASE_URL,
      appId: TEST_APP_ID,
      secretKey: TEST_SECRET,
      allowLogin: true,
      store,
      fetchImpl: fetchMock,
      now: () => nowMs,
      logger,
    });

    const results = await Promise.all(
      Array.from({ length: 10 }, () => client.apiV2("/api/v2/volcano/list")),
    );

    expect(results).toHaveLength(10);
    expect(loginCalls).toBe(1);
    expect(listCalls).toBe(10);

    // State tersimpan di DB (store)
    const saved = await store.read();
    expect(saved?.token).toBe(TEST_TOKEN);
    expect(saved?.expiredAt?.toISOString()).toBe("2026-12-13T00:00:00.000Z");
    expect(saved?.lastLoginAt?.toISOString()).toBe("2026-12-12T08:00:00.000Z");

    // Simulasi restart container: instance baru memakai ulang token DB (0 login baru)
    const restartedClient = createMagmaClient({
      baseUrl: TEST_BASE_URL,
      appId: TEST_APP_ID,
      secretKey: TEST_SECRET,
      store,
      fetchImpl: fetchMock,
      now: () => nowMs + 60_000,
      logger,
    });
    await restartedClient.apiV2("/api/v2/volcano/list");
    expect(loginCalls).toBe(1);

    // tokenStatus tidak pernah membocorkan nilai token
    const status = await restartedClient.tokenStatus();
    expect(status.valid).toBe(true);
    expect(JSON.stringify(status)).not.toContain(TEST_TOKEN);
    expect(JSON.stringify(status)).not.toContain(TEST_SECRET);

    // Tidak ada secret/token di seluruh log
    const allLogs = logs.join("\n");
    expect(allLogs).not.toContain(TEST_SECRET);
    expect(allLogs).not.toContain(TEST_TOKEN);
  });

  it("respons 401 di dalam masa < 1 jam tidak memicu login ulang; setelah >= 1 jam baru login ulang", async () => {
    const store = createMemoryMagmaAuthStore();
    const { logs, logger } = createTestLogger();
    let currentTime = Date.UTC(2026, 11, 12, 8, 0, 0);

    let loginCalls = 0;
    let shouldReturn401 = false;

    const fetchMock = async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/login/stakeholder")) {
        loginCalls += 1;
        return new Response(
          JSON.stringify({
            token: `${TEST_TOKEN}_${loginCalls}`,
            expired_at: "2026-12-12",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (shouldReturn401) {
        shouldReturn401 = false;
        return new Response(JSON.stringify({ message: "Unauthorized" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const client = createMagmaClient({
      baseUrl: TEST_BASE_URL,
      appId: TEST_APP_ID,
      secretKey: TEST_SECRET,
      allowLogin: true,
      store,
      fetchImpl: fetchMock,
      now: () => currentTime,
      logger,
    });

    // Request pertama -> login #1
    await client.apiV2("/api/v2/volcano/list");
    expect(loginCalls).toBe(1);

    // 10 menit kemudian -> 401; masih < 1 jam -> DILARANG login ulang
    currentTime += 10 * 60_000;
    shouldReturn401 = true;

    let caughtError: unknown;
    try {
      await client.apiV2("/api/v2/volcano/list");
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(MagmaError);
    expect((caughtError as MagmaError).code).toBe("UNAUTHORIZED");
    expect(loginCalls).toBe(1);

    // Request berikutnya masih di dalam masa < 1 jam -> LOGIN_COOLDOWN (tetap 1 login)
    let cooldownErr: unknown;
    try {
      await client.apiV2("/api/v2/volcano/list");
    } catch (err) {
      cooldownErr = err;
    }
    expect(cooldownErr).toBeInstanceOf(MagmaError);
    expect((cooldownErr as MagmaError).code).toBe("LOGIN_COOLDOWN");
    expect(loginCalls).toBe(1);

    // Lewat 1 jam sejak login #1 -> diperbolehkan login #2 dan berhasil
    currentTime = Date.UTC(2026, 11, 12, 8, 0, 0) + LOGIN_COOLDOWN_MS + 1000;
    const ok = await client.apiV2<{ ok: boolean }>("/api/v2/volcano/list");
    expect(ok).toEqual({ ok: true });
    expect(loginCalls).toBe(2);

    const allLogs = logs.join("\n");
    expect(allLogs).not.toContain(TEST_SECRET);
    expect(allLogs).not.toContain(TEST_TOKEN);
  });

  it("mencatat lastLoginAt sebelum fetch dan tidak pernah membocorkan secret_key saat error jaringan", async () => {
    const store = createMemoryMagmaAuthStore();
    const { logs, logger } = createTestLogger();
    let currentTime = Date.UTC(2026, 11, 12, 9, 0, 0);

    const fetchMock = async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input.toString();
      // Simulasi error jaringan yang mencantumkan URL penuh beserta secret_key
      throw new Error(`ECONNREFUSED connecting to ${url}`);
    };

    const client = createMagmaClient({
      baseUrl: TEST_BASE_URL,
      appId: TEST_APP_ID,
      secretKey: TEST_SECRET,
      allowLogin: true,
      store,
      fetchImpl: fetchMock,
      now: () => currentTime,
      logger,
    });

    let err1: unknown;
    try {
      await client.getBearerToken();
    } catch (err) {
      err1 = err;
    }

    expect(err1).toBeInstanceOf(MagmaError);
    expect((err1 as MagmaError).code).toBe("NETWORK");
    expect((err1 as Error).message).not.toContain(TEST_SECRET);
    expect(logs.join("\n")).not.toContain(TEST_SECRET);

    // lastLoginAt sudah tercatat sebelum fetch gagal
    const saved = await store.read();
    expect(saved?.lastLoginAt?.getTime()).toBe(currentTime);

    // 5 menit kemudian tetap ditahan oleh LOGIN_COOLDOWN
    currentTime += 5 * 60_000;
    let err2: unknown;
    try {
      await client.getBearerToken();
    } catch (err) {
      err2 = err;
    }
    expect(err2).toBeInstanceOf(MagmaError);
    expect((err2 as MagmaError).code).toBe("LOGIN_COOLDOWN");
  });

  it("menangani 429 Retry-After pada login dan menegakkan batas budget lokal per menit & harian", async () => {
    const store = createMemoryMagmaAuthStore();
    const { logger } = createTestLogger();
    let currentTime = Date.UTC(2026, 11, 12, 10, 0, 0);

    // 1) Uji 429 pada login
    const fetch429 = async () =>
      new Response("Too Many Requests", {
        status: 429,
        headers: { "retry-after": "7200" },
      });

    const rateLimitedClient = createMagmaClient({
      baseUrl: TEST_BASE_URL,
      appId: TEST_APP_ID,
      secretKey: TEST_SECRET,
      allowLogin: true,
      store,
      fetchImpl: fetch429,
      now: () => currentTime,
      logger,
    });

    let err429: unknown;
    try {
      await rateLimitedClient.getBearerToken();
    } catch (err) {
      err429 = err;
    }
    expect(err429).toBeInstanceOf(MagmaError);
    expect((err429 as MagmaError).code).toBe("LOGIN_RATE_LIMITED");
    const saved = await store.read();
    expect(saved?.loginBlockedUntil?.getTime()).toBe(currentTime + 7200 * 1000);

    // 2) Uji local budget (3 req/mnt, 5 req/hari)
    const budgetStore = createMemoryMagmaAuthStore({
      token: TEST_TOKEN,
      expiredAt: new Date(Date.UTC(2026, 11, 14, 0, 0, 0)),
      lastLoginAt: new Date(currentTime),
      loginBlockedUntil: null,
    });

    const fetchOk = async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });

    const budgetClient = createMagmaClient({
      baseUrl: TEST_BASE_URL,
      appId: TEST_APP_ID,
      secretKey: TEST_SECRET,
      store: budgetStore,
      fetchImpl: fetchOk,
      now: () => currentTime,
      logger,
      budgetPerMinute: 3,
      budgetPerDay: 5,
    });

    await budgetClient.apiV2("/api/v2/volcano/list");
    await budgetClient.apiV2("/api/v2/volcano/list");
    await budgetClient.apiV2("/api/v2/volcano/list");

    // Request ke-4 di menit yang sama -> LOCAL_BUDGET
    let minErr: unknown;
    try {
      await budgetClient.apiV2("/api/v2/volcano/list");
    } catch (err) {
      minErr = err;
    }
    expect(minErr).toBeInstanceOf(MagmaError);
    expect((minErr as MagmaError).code).toBe("LOCAL_BUDGET");

    // Maju 61 detik -> 2 request lagi lolos (total harian = 5), ke-6 -> LOCAL_BUDGET
    currentTime += 61_000;
    await budgetClient.apiV2("/api/v2/volcano/list");
    await budgetClient.apiV2("/api/v2/volcano/list");

    let dayErr: unknown;
    try {
      await budgetClient.apiV2("/api/v2/volcano/list");
    } catch (err) {
      dayErr = err;
    }
    expect(dayErr).toBeInstanceOf(MagmaError);
    expect((dayErr as MagmaError).code).toBe("LOCAL_BUDGET");

    // Hari UTC berikutnya -> budget harian reset
    currentTime = Date.UTC(2026, 11, 13, 0, 1, 0);
    const nextDay = await budgetClient.apiV2<{ ok: boolean }>(
      "/api/v2/volcano/list",
    );
    expect(nextDay).toEqual({ ok: true });
  });

  it("menolak endpoint di luar whitelist sebelum memanggil fetch", async () => {
    let fetchCalled = false;
    const client = createMagmaClient({
      baseUrl: TEST_BASE_URL,
      appId: TEST_APP_ID,
      secretKey: TEST_SECRET,
      store: createMemoryMagmaAuthStore(),
      fetchImpl: async () => {
        fetchCalled = true;
        return new Response("{}");
      },
    });

    let err: unknown;
    try {
      await client.apiV2("/api/v2/undocumented/secret");
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(MagmaError);
    expect((err as MagmaError).code).toBe("NOT_OFFICIAL");
    expect(fetchCalled).toBe(false);
  });

  it("guardrail allowLogin=false memblokir /api/login/stakeholder tanpa mengubah magma_auth, tapi tetap membaca token valid secara read-only", async () => {
    const store = createMemoryMagmaAuthStore();
    let fetchCalls = 0;
    const nowMs = Date.UTC(2026, 11, 12, 8, 0, 0);

    const devClient = createMagmaClient({
      baseUrl: TEST_BASE_URL,
      appId: TEST_APP_ID,
      secretKey: TEST_SECRET,
      allowLogin: false,
      store,
      now: () => nowMs,
      fetchImpl: async () => {
        fetchCalls += 1;
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
      logger: { info: () => {}, warn: () => {}, error: () => {} },
    });

    // 1) Saat magma_auth kosong -> tolak LOGIN_DISABLED tanpa menyentuh fetch atau menulis lastLoginAt
    let blockedErr: unknown;
    try {
      await devClient.getBearerToken();
    } catch (e) {
      blockedErr = e;
    }
    expect(blockedErr).toBeInstanceOf(MagmaError);
    expect((blockedErr as MagmaError).code).toBe("LOGIN_DISABLED");
    expect(fetchCalls).toBe(0);
    expect(await store.read()).toBeNull();

    // 2) Saat server produksi menyimpan token valid di magma_auth -> instance dev langsung bisa memakainya secara read-only
    await store.save({
      token: TEST_TOKEN,
      expiredAt: new Date(Date.UTC(2026, 11, 13, 0, 0, 0)),
      lastLoginAt: new Date(nowMs),
      loginBlockedUntil: null,
    });
    const token = await devClient.getBearerToken();
    expect(token).toBe(TEST_TOKEN);
    expect(fetchCalls).toBe(0);
  });
});
