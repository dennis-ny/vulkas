import { describe, expect, it } from "bun:test";
import { Hono } from "hono";
import { csrfOriginGuard, securityHeaders } from "../../middleware";
import {
  createMemoryOperatorAuthStore,
  createOperatorAuthRoutes,
  createOperatorUsersRoutes,
  hashOperatorPassword,
  OPERATOR_IDLE_TIMEOUT_MS,
  type OperatorAuthStore,
} from "./index";

const TEST_ORIGIN = "http://localhost:4321";

function extractCookiePair(res: Response, name: string): string {
  const cookies = res.headers.getSetCookie();
  const match = cookies.find((c) => c.startsWith(`${name}=`));
  if (!match) {
    throw new Error(`Cookie ${name} tidak ditemukan di Set-Cookie`);
  }
  return match.split(";")[0]!;
}

async function createTestApp(options?: {
  now?: () => number;
  failedLoginLimit?: number;
  storeOverride?: OperatorAuthStore;
}) {
  const adminHash = await hashOperatorPassword("AdminSandiKuat123!");
  const opHash = await hashOperatorPassword("OperatorSandi123!");
  const disabledHash = await hashOperatorPassword("DisabledSandi123!");

  const baseStore = createMemoryOperatorAuthStore([
    {
      id: "00000000-0000-4000-8000-000000000001",
      username: "admin1",
      displayName: "Admin Utama",
      passwordHash: adminHash,
      role: "admin",
      disabledAt: null,
      lastSeenAt: null,
      createdAt: new Date("2026-12-01T00:00:00Z"),
    },
    {
      id: "00000000-0000-4000-8000-000000000002",
      username: "petugas1",
      displayName: "Petugas Piket",
      passwordHash: opHash,
      role: "operator",
      disabledAt: null,
      lastSeenAt: null,
      createdAt: new Date("2026-12-01T00:00:00Z"),
    },
    {
      id: "00000000-0000-4000-8000-000000000003",
      username: "nonaktif",
      displayName: "Akun Nonaktif",
      passwordHash: disabledHash,
      role: "operator",
      disabledAt: new Date("2026-12-05T00:00:00Z"),
      lastSeenAt: null,
      createdAt: new Date("2026-12-01T00:00:00Z"),
    },
  ]);

  const store = options?.storeOverride ?? baseStore;
  const routeOpts = {
    store,
    isProd: false,
    trustProxy: false,
    getDirectIp: () => "127.0.0.1",
    now: options?.now,
    failedLoginLimit: options?.failedLoginLimit ?? 5,
  };

  const app = new Hono();
  app.use("*", securityHeaders());
  app.use("/api/*", csrfOriginGuard({ appOrigin: TEST_ORIGIN }));
  app.route("/api/operator/auth", createOperatorAuthRoutes(routeOpts));
  app.route("/api/operator/users", createOperatorUsersRoutes(routeOpts));

  return { app, store: baseStore };
}

describe("CORE-08: /api/operator/auth (login, logout, me, timing-safe, rate-limit, audit)", () => {
  it("mengembalikan 401 tanpa sesi dan menegakkan login/me/logout + audit_logs tanpa bocor token", async () => {
    const { app, store } = await createTestApp();

    // Tanpa sesi -> 401
    expect((await app.request("/api/operator/auth/me")).status).toBe(401);
    expect(
      (
        await app.request("/api/operator/auth/logout", {
          method: "POST",
          headers: { Origin: TEST_ORIGIN },
        })
      ).status,
    ).toBe(401);
    expect((await app.request("/api/operator/users")).status).toBe(401);

    // Login gagal (username tidak ada, sandi salah, akun nonaktif) -> pesan 401 seragam
    const failUnknown = await app.request("/api/operator/auth/login", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "tidak_ada",
        password: "SandiSalahSekali123!",
      }),
    });
    const failWrongPw = await app.request("/api/operator/auth/login", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "petugas1",
        password: "SandiSalahSekali123!",
      }),
    });
    const failDisabled = await app.request("/api/operator/auth/login", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "nonaktif",
        password: "DisabledSandi123!",
      }),
    });

    expect(failUnknown.status).toBe(401);
    expect(failWrongPw.status).toBe(401);
    expect(failDisabled.status).toBe(401);

    const b1 = await failUnknown.json();
    const b2 = await failWrongPw.json();
    const b3 = await failDisabled.json();
    expect(b1).toEqual(b2);
    expect(b2).toEqual(b3);

    // Login sukses
    const loginRes = await app.request("/api/operator/auth/login", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "petugas1",
        password: "OperatorSandi123!",
      }),
    });
    expect(loginRes.status).toBe(200);
    const cookie = extractCookiePair(loginRes, "dev_operator");
    const rawToken = cookie.split("=")[1]!;
    const loginBodyText = await loginRes.text();
    expect(loginBodyText).not.toContain(rawToken);
    expect(loginBodyText).not.toContain("passwordHash");

    // GET /me berhasil
    const meRes = await app.request("/api/operator/auth/me", {
      headers: { Cookie: cookie },
    });
    expect(meRes.status).toBe(200);
    expect((await meRes.json()) as { operator: { username: string } }).toMatchObject({
      operator: { username: "petugas1", role: "operator" },
    });

    // POST /logout mencabut sesi -> /me selanjutnya 401
    const logoutRes = await app.request("/api/operator/auth/logout", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, Cookie: cookie },
    });
    expect(logoutRes.status).toBe(204);
    expect(
      (
        await app.request("/api/operator/auth/me", {
          headers: { Cookie: cookie },
        })
      ).status,
    ).toBe(401);

    // Audit log mencatat gagal & sukses tanpa pernah mencatat password
    const auditJson = JSON.stringify(store.auditLogs);
    expect(auditJson).toContain("login_failed");
    expect(auditJson).toContain("login_success");
    expect(auditJson).toContain("logout");
    expect(auditJson).not.toContain("OperatorSandi123!");
    expect(auditJson).not.toContain("SandiSalahSekali123!");
  });

  it("membatasi percobaan gagal login (429) dan menolak sesi idle > 12 jam", async () => {
    let currentTime = Date.UTC(2026, 11, 12, 1, 0, 0);
    const { app } = await createTestApp({
      now: () => currentTime,
      failedLoginLimit: 2,
    });

    // 2 gagal -> ke-3 kena 429
    for (let i = 0; i < 2; i++) {
      const r = await app.request("/api/operator/auth/login", {
        method: "POST",
        headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify({ username: "admin1", password: "WrongPassword123!" }),
      });
      expect(r.status).toBe(401);
    }
    const blocked = await app.request("/api/operator/auth/login", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin1", password: "AdminSandiKuat123!" }),
    });
    expect(blocked.status).toBe(429);

    // Maju 16 menit -> window reset -> login sukses
    currentTime += 16 * 60_000;
    const okLogin = await app.request("/api/operator/auth/login", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin1", password: "AdminSandiKuat123!" }),
    });
    expect(okLogin.status).toBe(200);
    const cookie = extractCookiePair(okLogin, "dev_operator");

    // Idle 12 jam + 1 detik -> 401
    currentTime += OPERATOR_IDLE_TIMEOUT_MS + 1000;
    const expiredRes = await app.request("/api/operator/auth/me", {
      headers: { Cookie: cookie },
    });
    expect(expiredRes.status).toBe(401);
  });
});

describe("CORE-08: /api/operator/users (otorisasi admin, revokasi sesi, SELF_CHANGE, & R-LAST-ADMIN)", () => {
  it("menolak operator non-admin (403), memvalidasi password >= 12 char, dan mencabut seluruh sesi saat dinonaktifkan/reset sandi", async () => {
    const { app } = await createTestApp();

    // Login sebagai operator biasa & admin
    const opLogin = await app.request("/api/operator/auth/login", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "petugas1",
        password: "OperatorSandi123!",
      }),
    });
    const opCookie = extractCookiePair(opLogin, "dev_operator");

    const adminLogin = await app.request("/api/operator/auth/login", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "admin1",
        password: "AdminSandiKuat123!",
      }),
    });
    const adminCookie = extractCookiePair(adminLogin, "dev_operator");

    // Non-admin -> 403 pada GET/POST/PATCH /users
    expect(
      (await app.request("/api/operator/users", { headers: { Cookie: opCookie } }))
        .status,
    ).toBe(403);
    expect(
      (
        await app.request("/api/operator/users", {
          method: "POST",
          headers: {
            Origin: TEST_ORIGIN,
            Cookie: opCookie,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            username: "baru1",
            display_name: "Baru",
            role: "operator",
            password: "PasswordMinimal12!",
          }),
        })
      ).status,
    ).toBe(403);

    // Admin buat operator dengan sandi < 12 karakter -> 400
    const shortPw = await app.request("/api/operator/users", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: adminCookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        username: "petugas2",
        display_name: "Petugas 2",
        role: "operator",
        password: "pendek",
      }),
    });
    expect(shortPw.status).toBe(400);

    // Admin buat operator baru yang valid -> 201
    const createdRes = await app.request("/api/operator/users", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: adminCookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        username: "petugas2",
        display_name: "Petugas 2",
        role: "operator",
        password: "SandiPetugasBaru123!",
      }),
    });
    expect(createdRes.status).toBe(201);
    const createdBody = (await createdRes.json()) as {
      user: { id: string; username: string };
    };
    expect(createdBody.user.username).toBe("petugas2");

    // Nonaktifkan petugas1 -> sesi aktif petugas1 langsung dicabut (401)
    expect(
      (
        await app.request("/api/operator/auth/me", {
          headers: { Cookie: opCookie },
        })
      ).status,
    ).toBe(200);

    const disableRes = await app.request(
      "/api/operator/users/00000000-0000-4000-8000-000000000002",
      {
        method: "PATCH",
        headers: {
          Origin: TEST_ORIGIN,
          Cookie: adminCookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ disabled: true }),
      },
    );
    expect(disableRes.status).toBe(200);

    // Sesi lama petugas1 langsung tidak berlaku (401)
    expect(
      (
        await app.request("/api/operator/auth/me", {
          headers: { Cookie: opCookie },
        })
      ).status,
    ).toBe(401);

    // Reset sandi petugas2 -> mencabut sesi lama dan bisa login dengan sandi baru
    const op2Login = await app.request("/api/operator/auth/login", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "petugas2",
        password: "SandiPetugasBaru123!",
      }),
    });
    const op2OldCookie = extractCookiePair(op2Login, "dev_operator");

    const resetRes = await app.request(
      `/api/operator/users/${createdBody.user.id}`,
      {
        method: "PATCH",
        headers: {
          Origin: TEST_ORIGIN,
          Cookie: adminCookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ password: "SandiBaruReset999!" }),
      },
    );
    expect(resetRes.status).toBe(200);
    expect(
      (
        await app.request("/api/operator/auth/me", {
          headers: { Cookie: op2OldCookie },
        })
      ).status,
    ).toBe(401);

    const op2NewLogin = await app.request("/api/operator/auth/login", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "petugas2",
        password: "SandiBaruReset999!",
      }),
    });
    expect(op2NewLogin.status).toBe(200);
  });

  it("menegakkan larangan SELF_CHANGE (409) dan perlindungan R-LAST-ADMIN (409)", async () => {
    const { app, store } = await createTestApp();

    const adminLogin = await app.request("/api/operator/auth/login", {
      method: "POST",
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "admin1",
        password: "AdminSandiKuat123!",
      }),
    });
    const adminCookie = extractCookiePair(adminLogin, "dev_operator");

    // 1) Admin mencoba mengubah role / menonaktifkan diri sendiri -> 409 SELF_CHANGE
    const selfDemote = await app.request(
      "/api/operator/users/00000000-0000-4000-8000-000000000001",
      {
        method: "PATCH",
        headers: {
          Origin: TEST_ORIGIN,
          Cookie: adminCookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ role: "operator" }),
      },
    );
    expect(selfDemote.status).toBe(409);
    expect((await selfDemote.json()) as { error: string }).toMatchObject({
      error: "SELF_CHANGE",
    });

    const selfDisable = await app.request(
      "/api/operator/users/00000000-0000-4000-8000-000000000001",
      {
        method: "PATCH",
        headers: {
          Origin: TEST_ORIGIN,
          Cookie: adminCookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ disabled: true }),
      },
    );
    expect(selfDisable.status).toBe(409);
    expect((await selfDisable.json()) as { error: string }).toMatchObject({
      error: "SELF_CHANGE",
    });

    // 2) R-LAST-ADMIN: buat admin kedua, lalu uji race/kondisi ketika target adalah satu-satunya admin aktif
    const secondAdminRes = await app.request("/api/operator/users", {
      method: "POST",
      headers: {
        Origin: TEST_ORIGIN,
        Cookie: adminCookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        username: "admin2",
        display_name: "Admin Kedua",
        role: "admin",
        password: "AdminKeduaSandi123!",
      }),
    });
    expect(secondAdminRes.status).toBe(201);
    const { user: admin2 } = (await secondAdminRes.json()) as {
      user: { id: string };
    };

    // Bungkus store untuk mensimulasikan kondisi hanya tersisa 1 admin aktif (R-LAST-ADMIN)
    const lastAdminGuardStore: OperatorAuthStore = {
      ...store,
      countActiveAdmins: async () => 1,
    };

    const guardedApp = new Hono();
    guardedApp.use("/api/*", csrfOriginGuard({ appOrigin: TEST_ORIGIN }));
    guardedApp.route(
      "/api/operator/users",
      createOperatorUsersRoutes({
        store: lastAdminGuardStore,
        isProd: false,
      }),
    );

    const lastAdminDemote = await guardedApp.request(
      `/api/operator/users/${admin2.id}`,
      {
        method: "PATCH",
        headers: {
          Origin: TEST_ORIGIN,
          Cookie: adminCookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ role: "operator" }),
      },
    );
    expect(lastAdminDemote.status).toBe(409);
    expect((await lastAdminDemote.json()) as { error: string }).toMatchObject({
      error: "LAST_ADMIN",
    });

    const lastAdminDisable = await guardedApp.request(
      `/api/operator/users/${admin2.id}`,
      {
        method: "PATCH",
        headers: {
          Origin: TEST_ORIGIN,
          Cookie: adminCookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ disabled: true }),
      },
    );
    expect(lastAdminDisable.status).toBe(409);
    expect((await lastAdminDisable.json()) as { error: string }).toMatchObject({
      error: "LAST_ADMIN",
    });
  });
});
