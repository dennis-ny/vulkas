import { describe, expect, it } from "bun:test";
import { normalizeNickname } from "@vulkas/shared";
import { Hono } from "hono";
import {
  csrfOriginGuard,
  generateSessionToken,
  getSessionCookieName,
  hashSessionToken,
} from "../../middleware";
import {
  createCircleRoutes,
  createJoinRequestCleanupScheduler,
  createMemoryCircleStore,
} from "./index";

const ORIGIN = "http://localhost:4321";
const COOKIE = getSessionCookieName("circle", false);

function buildHarness(initialNowMs = Date.parse("2026-12-12T10:00:00.000Z")) {
  let nowMs = initialNowMs;
  const store = createMemoryCircleStore();
  const app = new Hono();
  app.use("/api/*", csrfOriginGuard({ appOrigin: ORIGIN }));
  app.route(
    "/api/circles",
    createCircleRoutes({
      store,
      isProd: false,
      appOrigin: ORIGIN,
      now: () => nowMs,
      createRateLimit: { limit: 100, windowMs: 60_000 },
      joinRateLimit: { limit: 100, windowMs: 60_000 },
      adminRateLimit: { limit: 100, windowMs: 60_000 },
    }),
  );

  function device(ua = "Mozilla/5.0 (Linux; Android 14) Chrome/120.0") {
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
      return { status: res.status, text, json: text ? JSON.parse(text) : null };
    }
    function setRawCookie(token: string) {
      cookie = `${COOKIE}=${token}`;
    }
    return { call, setRawCookie };
  }

  async function seedPending(
    dev: ReturnType<typeof device>,
    code: string,
    nickname: string,
    type: "new" | "device_change" = "new",
  ) {
    const circle = await store.getCircleByCode(code);
    if (!circle) throw new Error(`Circle ${code} not found`);
    const nicknameNorm = normalizeNickname(nickname);
    const targetMember =
      type === "device_change"
        ? await store.findMemberByNickname(circle.id, nicknameNorm)
        : null;
    const token = generateSessionToken();
    const req = await store.createJoinRequestWithSession({
      circleId: circle.id,
      nickname,
      nicknameNorm,
      type,
      targetMemberId: targetMember?.id ?? null,
      verificationCode: "47",
      deviceLabel: "Android · Chrome",
      expiresAt: new Date(nowMs + 24 * 60 * 60_000),
      tokenHash: hashSessionToken(token),
      now: new Date(nowMs),
    });
    dev.setRawCookie(token);
    return req;
  }

  return {
    app,
    store,
    device,
    seedPending,
    getNow: () => new Date(nowMs),
    advanceMs: (ms: number) => {
      nowMs += ms;
    },
  };
}

describe("CIRCLE-02: Persetujuan pengelola, pindah HP, administrasi, & isolasi lintas lingkar", () => {
  it("menyetujui anggota baru, mempromosikan pengelola, menolak CANNOT_APPROVE_SELF, dan mencabut HP lama saat pindah HP disetujui pengelola lain", async () => {
    const h = buildHarness();
    const ayahOld = h.device();
    const created = await ayahOld.call("POST", "/", {
      circle_name: "Keluarga Suryo",
      nickname: "Ayah",
      consent: true,
    });
    expect(created.status).toBe(201);
    const ayahMemberId = created.json.member.id as string;
    const rawCode = (created.json.circle.code as string).replace("-", "");

    // Simpan lokasi terakhir & status keselamatan milik Ayah
    const savedState = {
      lastLocation: { lat: -8.15, lng: 112.96, recordedAt: h.getNow() },
      safetyStatus: { status: "safe" as const, createdAt: h.getNow() },
    };
    h.store.setMemberState(ayahMemberId, savedState);

    // 1. Ibu mengajukan bergabung sebagai anggota baru
    const ibu = h.device();
    const ibuReq = await h.seedPending(ibu, rawCode, "Ibu", "new");
    const ibuReqId = ibuReq.id;

    // Ayah menyetujui Ibu -> Ibu menjadi anggota aktif
    const approveIbu = await ayahOld.call(
      "POST",
      `/join-requests/${ibuReqId}/approve`,
    );
    expect(approveIbu.status).toBe(200);
    expect(approveIbu.json.approved).toBe(true);
    expect(approveIbu.json.member.role).toBe("member");
    const ibuMemberId = approveIbu.json.member.id as string;

    const ibuMe = await ibu.call("GET", "/me");
    expect(ibuMe.json.state).toBe("active");
    expect(ibuMe.json.member.id).toBe(ibuMemberId);

    // Ibu (anggota non-admin) ditolak 403 saat mencoba aksi admin
    expect((await ibu.call("POST", "/rotate-code")).status).toBe(403);
    expect((await ibu.call("DELETE", "/current")).status).toBe(403);

    // 2. Ayah mempromosikan Ibu menjadi pengelola tambahan
    const promoteIbu = await ayahOld.call(
      "POST",
      `/members/${ibuMemberId}/promote`,
    );
    expect(promoteIbu.status).toBe(200);
    expect(promoteIbu.json.member.role).toBe("admin");

    // 3. Ayah pindah HP (device_change)
    const ayahNew = h.device();
    const changeReq = await h.seedPending(ayahNew, rawCode, "Ayah", "device_change");
    const changeReqId = changeReq.id;

    // Ayah mencoba menyetujui pindah HP dirinya sendiri -> 409 CANNOT_APPROVE_SELF
    const selfApprove = await ayahOld.call(
      "POST",
      `/join-requests/${changeReqId}/approve`,
    );
    expect(selfApprove.status).toBe(409);
    expect(selfApprove.json.error).toBe("CANNOT_APPROVE_SELF");

    // Ibu (pengelola lain) menyetujui pindah HP Ayah -> 200
    const ibuApprove = await ibu.call(
      "POST",
      `/join-requests/${changeReqId}/approve`,
    );
    expect(ibuApprove.status).toBe(200);
    expect(ibuApprove.json.member.id).toBe(ayahMemberId);

    // HP lama Ayah otomatis tercabut sesinya (state: "revoked")
    const oldMe = await ayahOld.call("GET", "/me");
    expect(oldMe.json.state).toBe("revoked");

    // HP baru Ayah aktif dengan memberId yang sama -> mewarisi lokasi & status
    const newMe = await ayahNew.call("GET", "/me");
    expect(newMe.json.state).toBe("active");
    expect(newMe.json.member.id).toBe(ayahMemberId);
    expect(newMe.json.member.role).toBe("admin");
    expect(h.store.getMemberState(newMe.json.member.id)).toEqual(savedState);
  });

  it("pengelola lintas lingkar menerima 404 (bukan 403) saat mengakses ID objek lingkar lain", async () => {
    const h = buildHarness();

    // Lingkar A
    const adminA = h.device();
    const circleA = await adminA.call("POST", "/", {
      circle_name: "Keluarga A",
      nickname: "Ayah A",
      consent: true,
    });
    const codeA = (circleA.json.circle.code as string).replace("-", "");
    const memberAId = circleA.json.member.id as string;

    const candA = h.device();
    const reqA = await h.seedPending(candA, codeA, "Anak A", "new");
    const reqAId = reqA.id;

    // Lingkar B
    const adminB = h.device();
    await adminB.call("POST", "/", {
      circle_name: "Keluarga B",
      nickname: "Ayah B",
      consent: true,
    });

    // Pengelola Lingkar B mencoba mengakses semua objek milik Lingkar A -> 404!
    expect(
      (await adminB.call("POST", `/join-requests/${reqAId}/approve`)).status,
    ).toBe(404);
    expect(
      (await adminB.call("POST", `/join-requests/${reqAId}/reject`)).status,
    ).toBe(404);
    expect(
      (await adminB.call("POST", `/members/${memberAId}/promote`)).status,
    ).toBe(404);
    expect(
      (await adminB.call("POST", `/members/${memberAId}/remove`)).status,
    ).toBe(404);
  });

  it("menegakkan R-LAST-ADMIN pada leave/remove, mendukung reject, rotate-code (pending tetap valid), & dissolve", async () => {
    const h = buildHarness();
    const admin = h.device();
    const created = await admin.call("POST", "/", {
      circle_name: "Keluarga Utama",
      nickname: "Ayah",
      consent: true,
    });
    const adminId = created.json.member.id as string;
    const oldCodeDisplay = created.json.circle.code as string;
    const oldCodeRaw = oldCodeDisplay.replace("-", "");

    // Tambah anggota Ibu
    const ibu = h.device();
    const joinedIbu = await ibu.call("POST", "/join", {
      code: oldCodeRaw,
      nickname: "Ibu",
      type: "new",
      consent: true,
    });
    const ibuId = joinedIbu.json.member.id as string;

    // R-LAST-ADMIN: Ayah (pengelola terakhir) tidak boleh keluar atau mengeluarkan diri sendiri
    const leaveBlocked = await admin.call("DELETE", "/membership");
    expect(leaveBlocked.status).toBe(409);
    expect(leaveBlocked.json.error).toBe("LAST_ADMIN");
    expect(leaveBlocked.json.message).toBe("Tunjuk pengelola lain dulu.");

    const removeSelfBlocked = await admin.call("POST", `/members/${adminId}/remove`);
    expect(removeSelfBlocked.status).toBe(409);
    expect(removeSelfBlocked.json.error).toBe("LAST_ADMIN");

    // Anak mengajukan bergabung, lalu kode di-rotate -> permintaan pending tetap dapat disetujui!
    const anak = h.device();
    const anakReq = await h.seedPending(anak, oldCodeRaw, "Anak", "new");
    const anakReqId = anakReq.id;

    const rotated = await admin.call("POST", "/rotate-code");
    expect(rotated.status).toBe(200);
    expect(rotated.json.code_display).not.toBe(oldCodeDisplay);

    // Permintaan Anak sebelum rotate masih bisa disetujui
    const appAnak = await admin.call("POST", `/join-requests/${anakReqId}/approve`);
    expect(appAnak.status).toBe(200);
    const anakId = appAnak.json.member.id as string;

    // Reject permintaan lain
    const newCodeRaw = (rotated.json.code_display as string).replace("-", "");
    const stranger = h.device();
    const strangerReq = await h.seedPending(stranger, newCodeRaw, "Tamu", "new");
    const strangerReqId = strangerReq.id;
    expect(
      (await admin.call("POST", `/join-requests/${strangerReqId}/reject`)).status,
    ).toBe(200);
    expect((await stranger.call("GET", "/me")).json.state).toBe("rejected");

    // Keluarkan Anak, promosikan Ibu, lalu Ayah keluar -> berhasil tanpa membubarkan lingkar
    expect((await admin.call("POST", `/members/${anakId}/remove`)).status).toBe(200);
    expect((await admin.call("POST", `/members/${ibuId}/promote`)).status).toBe(200);
    const ayahLeft = await admin.call("DELETE", "/membership");
    expect(ayahLeft.status).toBe(200);
    expect(ayahLeft.json).toEqual({ left: true, circle_dissolved: false });

    // Ibu kini anggota terakhir -> bubarkan lingkar via DELETE /current
    const dissolved = await ibu.call("DELETE", "/current");
    expect(dissolved.status).toBe(200);
    expect(dissolved.json).toEqual({ dissolved: true });
    expect((await ibu.call("GET", "/me")).json.state).toBe("anonymous");
  });

  it("job pembersih (J6) menandai permintaan kedaluwarsa & menghapus sesi non-pending > 24 jam", async () => {
    const h = buildHarness();
    const admin = h.device();
    const created = await admin.call("POST", "/", {
      circle_name: "Keluarga Cleanup",
      nickname: "Ayah",
      consent: true,
    });
    const code = (created.json.circle.code as string).replace("-", "");

    const cand = h.device();
    await h.seedPending(cand, code, "Budi", "new");
    expect(h.store.totalSessionCount()).toBe(2);

    const scheduler = createJoinRequestCleanupScheduler({
      store: h.store,
      now: () => h.getNow().getTime(),
    });

    // Maju 25 jam -> permintaan Budi ditandai expired, sesi masih < 24 jam sejak expiresAt
    h.advanceMs(25 * 60 * 60_000);
    const run1 = await scheduler.runOnce();
    expect(run1.expiredRequests).toBe(1);
    expect(run1.deletedSessions).toBe(0);

    // Maju 24 jam lagi -> sesi milik permintaan expired > 24 jam dihapus, sesi admin tetap utuh!
    h.advanceMs(24 * 60 * 60_000);
    const run2 = await scheduler.runOnce();
    expect(run2.expiredRequests).toBe(0);
    expect(run2.deletedSessions).toBe(1);
    expect(h.store.totalSessionCount()).toBe(1);
    expect((await admin.call("GET", "/me")).json.state).toBe("active");
  });
});
