import { describe, expect, it } from "bun:test";
import { Hono } from "hono";
import { app as mainApp } from "../app";
import {
  clearSessionCookie,
  createRateLimiter,
  csrfOriginGuard,
  generateSessionToken,
  getSessionCookieName,
  hashSessionToken,
  requireAdmin,
  requireOperator,
  resolveCircleSession,
  resolveCitizenSession,
  resolveOperatorSession,
  securityHeaders,
  setSessionCookie,
  type SessionStore,
  type VulkasSessionVariables,
} from "./index";

describe("CORE-07: Security headers & CSRF Origin guard", () => {
  it("memasang 4 security header wajib pada respons /api/health", async () => {
    const res = await mainApp.request("/api/health");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(res.headers.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(res.headers.get("permissions-policy")).toContain("geolocation=(self)");
  });

  it("menolak POST dengan Origin asing atau kosong (403) dan mengizinkan Origin yang cocok persis", async () => {
    const testApp = new Hono();
    testApp.use("*", securityHeaders());
    testApp.use("*", csrfOriginGuard({ appOrigin: "https://vulkas.example.id" }));
    testApp.get("/ping", (c) => c.json({ ok: true }));
    testApp.post("/action", (c) => c.json({ ok: true }));

    // GET tanpa Origin -> 200
    const getRes = await testApp.request("/ping");
    expect(getRes.status).toBe(200);

    // POST tanpa Origin -> 403
    const missingRes = await testApp.request("/action", { method: "POST" });
    expect(missingRes.status).toBe(403);
    expect((await missingRes.json()) as { error: string }).toMatchObject({
      error: "ORIGIN_FORBIDDEN",
    });

    // POST dengan Origin asing -> 403
    const foreignRes = await testApp.request("/action", {
      method: "POST",
      headers: { Origin: "https://evil.example.com" },
    });
    expect(foreignRes.status).toBe(403);

    // POST dengan Origin yang cocok persis -> 200
    const validRes = await testApp.request("/action", {
      method: "POST",
      headers: { Origin: "https://vulkas.example.id" },
    });
    expect(validRes.status).toBe(200);
  });
});

describe("CORE-07: 3 cookie sesi independen (sha256-only di DB, __Host- vs dev_)", () => {
  it("mengatur nama & atribut cookie sesuai mode Prod HTTPS vs Dev HTTP tanpa membocorkan token di JSON", async () => {
    expect(getSessionCookieName("citizen", true)).toBe("__Host-citizen");
    expect(getSessionCookieName("circle", true)).toBe("__Host-circle");
    expect(getSessionCookieName("operator", true)).toBe("__Host-operator");

    expect(getSessionCookieName("citizen", false)).toBe("dev_citizen");
    expect(getSessionCookieName("circle", false)).toBe("dev_circle");
    expect(getSessionCookieName("operator", false)).toBe("dev_operator");

    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    expect(tokenHash.byteLength).toBe(32);

    // Uji atribut Set-Cookie di produksi HTTPS
    const prodApp = new Hono();
    prodApp.post("/set-all", (c) => {
      setSessionCookie(c, "citizen", token, true);
      setSessionCookie(c, "circle", token, true);
      setSessionCookie(c, "operator", token, true);
      return c.json({ ok: true });
    });
    prodApp.post("/clear-op", (c) => {
      clearSessionCookie(c, "operator", true);
      return c.json({ ok: true });
    });

    const prodRes = await prodApp.request("/set-all", { method: "POST" });
    const bodyText = await prodRes.text();
    // Token asli tidak pernah muncul di body JSON
    expect(bodyText).not.toContain(token);

    const setCookies = prodRes.headers.getSetCookie();
    expect(
      setCookies.some(
        (c) =>
          c.startsWith(`__Host-citizen=${token}`) &&
          c.includes("HttpOnly") &&
          c.includes("Secure") &&
          c.includes("SameSite=Lax") &&
          c.includes("Path=/"),
      ),
    ).toBe(true);
    expect(
      setCookies.some(
        (c) =>
          c.startsWith(`__Host-circle=${token}`) &&
          c.includes("HttpOnly") &&
          c.includes("Secure") &&
          c.includes("SameSite=Lax"),
      ),
    ).toBe(true);
    expect(
      setCookies.some(
        (c) =>
          c.startsWith(`__Host-operator=${token}`) &&
          c.includes("HttpOnly") &&
          c.includes("Secure") &&
          c.includes("SameSite=Strict"),
      ),
    ).toBe(true);
  });

  it("meresolusi 3 sesi terpisah via sha256(token) dan menegakkan guard 401/403 operator & admin", async () => {
    const citizenToken = generateSessionToken();
    const circleToken = generateSessionToken();
    const opToken = generateSessionToken();
    const adminToken = generateSessionToken();

    const citizenHashHex = hashSessionToken(citizenToken).toString("hex");
    const circleHashHex = hashSessionToken(circleToken).toString("hex");
    const opHashHex = hashSessionToken(opToken).toString("hex");
    const adminHashHex = hashSessionToken(adminToken).toString("hex");

    const mockStore: SessionStore = {
      async findCitizenByTokenHash(hash) {
        if (hash.toString("hex") !== citizenHashHex) return null;
        return {
          id: "cit-1",
          publicTag: "A4F2",
          vulnerability: "elderly",
          nearestVolcanoCode: "SMR",
          lastSeenAt: new Date(),
        };
      },
      async touchCitizenLastSeen() {},
      async findCircleSessionByTokenHash(hash) {
        if (hash.toString("hex") !== circleHashHex) return null;
        return {
          state: "active",
          sessionId: "cs-1",
          memberId: "mem-1",
          circleId: "cir-1",
          nickname: "Ayah",
          role: "admin",
          lastSeenAt: new Date(),
        };
      },
      async touchCircleSessionLastSeen() {},
      async findOperatorByTokenHash(hash) {
        const hex = hash.toString("hex");
        if (hex === opHashHex) {
          return {
            id: "op-1",
            username: "petugas1",
            displayName: "Petugas 1",
            role: "operator",
            lastSeenAt: new Date(),
          };
        }
        if (hex === adminHashHex) {
          return {
            id: "adm-1",
            username: "admin",
            displayName: "Admin Pusdalops",
            role: "admin",
            lastSeenAt: new Date(),
          };
        }
        return null;
      },
      async touchOperatorLastSeen() {},
    };

    const app = new Hono<{ Variables: Partial<VulkasSessionVariables> }>();
    app.use(
      "/citizen/*",
      resolveCitizenSession({ store: mockStore, isProd: false }),
    );
    app.use(
      "/circle/*",
      resolveCircleSession({ store: mockStore, isProd: false }),
    );
    app.use(
      "/operator/*",
      resolveOperatorSession({ store: mockStore, isProd: false }),
    );

    app.get("/citizen/me", (c) => c.json({ citizen: c.get("citizen") }));
    app.get("/circle/me", (c) => c.json({ circle: c.get("circleSession") }));
    app.get("/operator/me", requireOperator(), (c) =>
      c.json({ operator: c.get("operator") }),
    );
    app.post("/operator/admin-only", requireAdmin(), (c) =>
      c.json({ ok: true }),
    );

    // Citizen & Circle resolved independently
    const citRes = await app.request("/citizen/me", {
      headers: { Cookie: `dev_citizen=${citizenToken}` },
    });
    expect((await citRes.json()) as { citizen: { publicTag: string } }).toMatchObject({
      citizen: { publicTag: "A4F2" },
    });

    const cirRes = await app.request("/circle/me", {
      headers: { Cookie: `dev_circle=${circleToken}` },
    });
    expect((await cirRes.json()) as { circle: { state: string } }).toMatchObject({
      circle: { state: "active", nickname: "Ayah" },
    });

    // Tanpa sesi operator -> 401
    const unauthOp = await app.request("/operator/me");
    expect(unauthOp.status).toBe(401);

    // Operator non-admin pada aksi admin -> 403
    const forbiddenAdmin = await app.request("/operator/admin-only", {
      method: "POST",
      headers: { Cookie: `dev_operator=${opToken}` },
    });
    expect(forbiddenAdmin.status).toBe(403);

    // Admin pada aksi admin -> 200
    const okAdmin = await app.request("/operator/admin-only", {
      method: "POST",
      headers: { Cookie: `dev_operator=${adminToken}` },
    });
    expect(okAdmin.status).toBe(200);
  });
});

describe("CORE-07: Rate limiter per IP & perlindungan TRUST_PROXY", () => {
  it("pemalsuan X-Forwarded-For / CF-Connecting-IP saat TRUST_PROXY=0 tidak dapat mengakali rate limiter", async () => {
    const app = new Hono();
    app.use(
      "*",
      createRateLimiter({
        limit: 2,
        windowMs: 60_000,
        trustProxy: false,
        getDirectIp: () => "127.0.0.1",
      }),
    );
    app.get("/limited", (c) => c.json({ ok: true }));

    // Setiap request mencoba memalsukan IP berbeda di X-Forwarded-For & CF-Connecting-IP
    const r1 = await app.request("/limited", {
      headers: { "X-Forwarded-For": "1.1.1.1", "CF-Connecting-IP": "1.1.1.1" },
    });
    const r2 = await app.request("/limited", {
      headers: { "X-Forwarded-For": "2.2.2.2", "CF-Connecting-IP": "2.2.2.2" },
    });
    const r3 = await app.request("/limited", {
      headers: { "X-Forwarded-For": "3.3.3.3", "CF-Connecting-IP": "3.3.3.3" },
    });

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(Number(r3.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
  });

  it("membaca CF-Connecting-IP secara terpisah per klien saat TRUST_PROXY=1", async () => {
    const app = new Hono();
    app.use(
      "*",
      createRateLimiter({
        limit: 1,
        windowMs: 60_000,
        trustProxy: true,
      }),
    );
    app.get("/limited", (c) => c.json({ ok: true }));

    const clientA1 = await app.request("/limited", {
      headers: { "CF-Connecting-IP": "203.0.113.10" },
    });
    const clientB1 = await app.request("/limited", {
      headers: { "CF-Connecting-IP": "203.0.113.20" },
    });
    const clientA2 = await app.request("/limited", {
      headers: { "CF-Connecting-IP": "203.0.113.10" },
    });

    expect(clientA1.status).toBe(200);
    expect(clientB1.status).toBe(200);
    expect(clientA2.status).toBe(429);
  });
});
