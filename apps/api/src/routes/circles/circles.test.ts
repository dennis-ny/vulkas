import { describe, expect, it } from "bun:test";
import { Hono } from "hono";
import { csrfOriginGuard, getSessionCookieName } from "../../middleware";
import {
  createCircleRoutes,
  createMemoryCircleStore,
  type MemoryCircleStore,
} from "./index";

const ORIGIN = "http://localhost:4321";
const COOKIE = getSessionCookieName("circle", false);

function buildApp(overrides: Parameters<typeof createCircleRoutes>[0] = {}) {
  const store = createMemoryCircleStore();
  const app = new Hono();
  app.use("/api/*", csrfOriginGuard({ appOrigin: ORIGIN }));
  app.route(
    "/api/circles",
    createCircleRoutes({
      store,
      isProd: false,
      appOrigin: ORIGIN,
      ...overrides,
    }),
  );
  return { app, store };
}

/** Simulasi satu perangkat dengan cookie jar sendiri. */
function device(app: Hono, ua = "Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Safari/537.36") {
  let cookie = "";
  async function call(method: string, path: string, body?: unknown) {
    const res = await app.request(`/api/circles${path === "/" ? "" : path}`, {
      method,
      headers: {
        Origin: ORIGIN,
        "User-Agent": ua,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get("set-cookie") ?? "";
    const m = set.match(new RegExp(`${COOKIE}=([^;]*)`));
    if (m) cookie = m[1] ? `${COOKIE}=${m[1]}` : "";
    const text = await res.text();
    return { status: res.status, text, json: text ? JSON.parse(text) : null, set };
  }
  return { call, getCookie: () => cookie };
}

async function createCircleAs(admin: ReturnType<typeof device>, name = "Keluarga Suryo", nickname = "Ayah") {
  const res = await admin.call("POST", "/", {
    circle_name: name,
    nickname,
    consent: true,
  });
  expect(res.status).toBe(201);
  const rawCode = res.json.circle.code.replace("-", "") as string;
  return { res, rawCode };
}

describe("CIRCLE-01: buat lingkar, /me, /invite, & /me/clear", () => {
  it("membuat lingkar dengan pengelola + cookie HttpOnly, tanpa token/hash di body", async () => {
    const { app } = buildApp();
    const admin = device(app);
    const { res } = await createCircleAs(admin);

    expect(res.json.circle.code).toMatch(/^[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}$/);
    expect(res.json.member.role).toBe("admin");
    expect(res.set).toContain("HttpOnly");
    expect(res.set).toContain("SameSite=Lax");
    expect(res.text).not.toContain(admin.getCookie().split("=")[1]!);

    const me = await admin.call("GET", "/me");
    expect(me.json.state).toBe("active");
    expect(me.json.member.role).toBe("admin");
    expect(me.json.circle.code).toBe(res.json.circle.code);

    const invite = await admin.call("GET", "/invite");
    expect(invite.status).toBe(200);
    const raw = res.json.circle.code.replace("-", "");
    expect(invite.json.url).toBe(`${ORIGIN}/j/${raw}`);
    expect(invite.json.code_display).toBe(res.json.circle.code);
    expect(invite.json.wa_url).toStartWith("https://wa.me/?text=");

    // /me/clear mencabut sesi & menghapus cookie
    const cleared = await admin.call("POST", "/me/clear");
    expect(cleared.json.state).toBe("anonymous");
    expect((await admin.call("GET", "/me")).json.state).toBe("anonymous");
  });

  it("memvalidasi input (consent, field asing, nama), CSRF Origin, dan 401/403 pada /invite", async () => {
    const { app } = buildApp();
    const d = device(app);

    expect(
      (await d.call("POST", "/", { circle_name: "X", nickname: "Ayah", consent: false })).status,
    ).toBe(400);
    expect(
      (await d.call("POST", "/", { circle_name: "X", nickname: "Ayah", consent: true, extra: 1 })).status,
    ).toBe(400);
    expect(
      (await d.call("POST", "/", { circle_name: "<script>", nickname: "Ayah", consent: true })).status,
    ).toBe(400);

    const badOrigin = await app.request("/api/circles", {
      method: "POST",
      headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
      body: JSON.stringify({ circle_name: "X", nickname: "Ayah", consent: true }),
    });
    expect(badOrigin.status).toBe(403);

    expect((await d.call("GET", "/invite")).status).toBe(401);

    // Anggota biasa tidak boleh melihat kode undangan
    const admin = device(app);
    const { rawCode } = await createCircleAs(admin);
    const member = device(app);
    const join = await member.call("POST", "/join", {
      code: rawCode,
      nickname: "Ibu",
      type: "new",
      consent: true,
    });
    expect(join.status).toBe(201);
    // Peminta (pending) belum dapat mengakses undangan
    expect((await member.call("GET", "/invite")).status).toBe(401);
  });
});

describe("CIRCLE-01: POST /api/circles/join (new & device_change)", () => {
  it("anggota baru: normalisasi kode & nama, kode verifikasi 10..99, state pending, tanpa daftar anggota", async () => {
    const { app } = buildApp();
    const admin = device(app);
    const { rawCode } = await createCircleAs(admin, "Keluarga Suryo", "Ayah");

    const cand = device(app, "Mozilla/5.0 (iPhone; CPU iPhone OS 17) Safari/605.1.15");
    const spaced = `${rawCode.slice(0, 3).toLowerCase()} - ${rawCode.slice(3).toLowerCase()}`;
    const res = await cand.call("POST", "/join", {
      code: spaced,
      nickname: "  Ibu  ",
      type: "new",
      consent: true,
    });

    expect(res.status).toBe(201);
    expect(res.json.state).toBe("pending");
    expect(res.json.request.type).toBe("new");
    expect(res.json.request.nickname).toBe("Ibu");
    expect(res.json.request.circle_name).toBe("Keluarga Suryo");
    expect(Number(res.json.request.verification_code)).toBeGreaterThanOrEqual(10);
    expect(Number(res.json.request.verification_code)).toBeLessThanOrEqual(99);
    // Calon anggota tidak pernah menerima nama anggota lain
    expect(res.text).not.toContain("Ayah");
    expect(res.text).not.toContain(rawCode);

    const me = await cand.call("GET", "/me");
    expect(me.json.state).toBe("pending");
    expect(me.text).not.toContain("Ayah");
    expect(me.json.circle).toBeUndefined();

    // Calon tidak boleh mengakses kode undangan
    expect((await cand.call("GET", "/invite")).status).toBe(401);
  });

  it("menolak dengan kode error presisi: CODE_NOT_FOUND, NAME_TAKEN, CIRCLE_FULL, TOO_MANY_PENDING, validasi", async () => {
    const { app, store } = buildApp();
    const admin = device(app);
    const { res: created, rawCode } = await createCircleAs(admin, "Keluarga Suryo", "Ayah");
    const circleId = created.json.circle.id as string;

    // Kode tidak ditemukan
    const nf = await device(app).call("POST", "/join", {
      code: "ABCDEF",
      nickname: "Budi",
      type: "new",
      consent: true,
    });
    expect(nf.status).toBe(404);
    expect(nf.json.error).toBe("CODE_NOT_FOUND");
    expect(nf.json.message).toBe("Kode keluarga tidak ditemukan.");

    // Format kode salah (mengandung huruf terlarang I/O/0/1)
    const badFmt = await device(app).call("POST", "/join", {
      code: "IO0123",
      nickname: "Budi",
      type: "new",
      consent: true,
    });
    expect(badFmt.status).toBe(400);

    // consent wajib
    expect(
      (await device(app).call("POST", "/join", { code: rawCode, nickname: "Budi", type: "new", consent: false })).status,
    ).toBe(400);

    // NAME_TAKEN (case & spasi tidak berpengaruh)
    const taken = await device(app).call("POST", "/join", {
      code: rawCode,
      nickname: " AYAH ",
      type: "new",
      consent: true,
    });
    expect(taken.status).toBe(409);
    expect(taken.json.error).toBe("NAME_TAKEN");
    expect(taken.json.message).toContain("sudah ada di lingkar ini");
    expect(taken.json.message).toContain("Saya sudah pernah bergabung");

    // TOO_MANY_PENDING (5 antrean)
    for (let i = 0; i < 5; i++) {
      store.seedPendingRequest(circleId, `Calon${i}`, new Date());
    }
    const tooMany = await device(app).call("POST", "/join", {
      code: rawCode,
      nickname: "Budi",
      type: "new",
      consent: true,
    });
    expect(tooMany.status).toBe(429);
    expect(tooMany.json.error).toBe("TOO_MANY_PENDING");
  });

  it("CIRCLE_FULL pada 10 anggota", async () => {
    const { app, store } = buildApp();
    const admin = device(app);
    const { res, rawCode } = await createCircleAs(admin);
    const circleId = res.json.circle.id as string;
    for (let i = 0; i < 9; i++) {
      store.seedMember({ circleId, nickname: `Anggota${i}` });
    }

    const full = await device(app).call("POST", "/join", {
      code: rawCode,
      nickname: "Terlambat",
      type: "new",
      consent: true,
    });
    expect(full.status).toBe(409);
    expect(full.json.error).toBe("CIRCLE_FULL");
  });

  it("pindah HP: NAME_NOT_FOUND, sukses untuk nama yang ada, lalu REQUEST_ALREADY_PENDING", async () => {
    const { app } = buildApp();
    const admin = device(app);
    const { rawCode } = await createCircleAs(admin, "Keluarga Suryo", "Ayah");

    const nf = await device(app).call("POST", "/join", {
      code: rawCode,
      nickname: "Bapak",
      type: "device_change",
      consent: true,
    });
    expect(nf.status).toBe(404);
    expect(nf.json.error).toBe("NAME_NOT_FOUND");
    expect(nf.json.message).toBe(
      "Nama 'Bapak' tidak ada di lingkar ini. Coba nama lain, atau gabung sebagai anggota baru.",
    );
    // Tidak membocorkan nama anggota yang sebenarnya
    expect(nf.text).not.toContain("Ayah");

    const newPhone = device(app);
    const ok = await newPhone.call("POST", "/join", {
      code: rawCode,
      nickname: "ayah",
      type: "device_change",
      consent: true,
    });
    expect(ok.status).toBe(201);
    expect(ok.json.request.type).toBe("device_change");
    expect(ok.json.state).toBe("pending");

    const dup = await device(app).call("POST", "/join", {
      code: rawCode,
      nickname: "Ayah",
      type: "device_change",
      consent: true,
    });
    expect(dup.status).toBe(409);
    expect(dup.json.error).toBe("REQUEST_ALREADY_PENDING");
    expect(dup.json.message).toBe(
      "Permintaan untuk Ayah sudah dikirim, tunggu persetujuan pengelola.",
    );
  });

  it("mencabut sesi lama saat perangkat yang sama mengajukan bergabung, dan /me menampilkan rejected/expired", async () => {
    let nowMs = Date.parse("2026-12-12T10:00:00.000Z");
    const { app, store } = buildApp({ now: () => nowMs });
    const admin = device(app);
    const { rawCode } = await createCircleAs(admin);

    // Perangkat membuat lingkar sendiri, lalu mengajukan bergabung ke lingkar lain
    const other = device(app);
    await createCircleAs(other, "Keluarga Lain", "Kakek");
    expect(store.activeSessionCount()).toBe(2);

    const join = await other.call("POST", "/join", {
      code: rawCode,
      nickname: "Kakek",
      type: "new",
      consent: true,
    });
    expect(join.status).toBe(201);
    // Sesi lama dicabut → total aktif tetap 2 (admin + sesi pending baru)
    expect(store.activeSessionCount()).toBe(2);
    expect((await other.call("GET", "/me")).json.state).toBe("pending");

    // Kedaluwarsa setelah 24 jam
    nowMs += 25 * 60 * 60_000;
    const expired = await other.call("GET", "/me");
    expect(expired.json.state).toBe("expired");

    // Ditolak pengelola
    const requestId = store.listAllRequests()[0]!.id;
    const req = store.listAllRequests().find((r) => r.id === requestId)!;
    req.status = "rejected";
    const rejected = await other.call("GET", "/me");
    expect(rejected.json.state).toBe("rejected");

    // /me/clear membersihkan sesi
    expect((await other.call("POST", "/me/clear")).json.state).toBe("anonymous");
  });

  it("rate-limit brute-force kode: gagal berulang → 429 TOO_MANY_ATTEMPTS; join berlebih → 429", async () => {
    const { app } = buildApp({
      codeFailureLimit: { limit: 3, windowMs: 60_000 },
      joinRateLimit: { limit: 100, windowMs: 60_000 },
    });
    const d = device(app);
    const payload = { code: "ABCDEF", nickname: "Budi", type: "new", consent: true };

    for (let i = 0; i < 3; i++) {
      expect((await d.call("POST", "/join", payload)).status).toBe(404);
    }
    const blocked = await d.call("POST", "/join", payload);
    expect(blocked.status).toBe(429);
    expect(blocked.json.error).toBe("TOO_MANY_ATTEMPTS");

    const { app: app2 } = buildApp({
      joinRateLimit: { limit: 2, windowMs: 60_000 },
    });
    const d2 = device(app2);
    await d2.call("POST", "/join", payload);
    await d2.call("POST", "/join", payload);
    expect((await d2.call("POST", "/join", payload)).status).toBe(429);
  });
});
