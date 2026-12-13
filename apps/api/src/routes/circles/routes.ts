import { randomInt } from "node:crypto";
import { zValidator } from "@hono/zod-validator";
import {
  circleCodeSchema,
  circleNameSchema,
  formatCircleCode,
  generateCircleCode,
  nicknameSchema,
  normalizeNickname,
  parseDeviceLabel,
} from "@vulkas/shared";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import {
  clearSessionCookie,
  createRateLimiter,
  extractClientIp,
  generateSessionToken,
  hashSessionToken,
  isProductionCookieMode,
  readSessionCookie,
  setSessionCookie,
} from "../../middleware";
import {
  createGeohazardCacheManager,
  type GeohazardCacheManager,
} from "../../risk";
import {
  CIRCLE_LOCATION_RATE_LIMIT_MS,
  registerCircleStateRoutes,
} from "./state-routes";
import {
  createPrismaCircleStateStore,
  type CircleStateStore,
} from "./state-store";
import {
  CircleCodeCollisionError,
  createPrismaCircleStore,
  JOIN_REQUEST_TTL_MS,
  MAX_CIRCLE_MEMBERS,
  MAX_PENDING_REQUESTS,
  type CircleStore,
  type JoinRequestRecord,
} from "./store";

const DEFAULT_APP_ORIGIN = "http://localhost:4321";
const MAX_CODE_ATTEMPTS = 5;
const TOUCH_THROTTLE_MS = 60_000;
export const SLIDING_COOKIE_THRESHOLD_MS = 24 * 60 * 60_000; // 1 hari

export const CREATE_RATE_LIMIT = { limit: 5, windowMs: 60 * 60_000 };
export const JOIN_RATE_LIMIT = { limit: 10, windowMs: 15 * 60_000 };
export const CODE_FAILURE_LIMIT = { limit: 30, windowMs: 60 * 60_000 };
export const ME_RATE_LIMIT = { limit: 12, windowMs: 60_000 };
export const STATE_RATE_LIMIT = { limit: 6, windowMs: 60_000 };
export const MEMBER_ACTION_RATE_LIMIT = { limit: 30, windowMs: 60_000 };
export const ADMIN_ACTION_RATE_LIMIT = { limit: 30, windowMs: 60_000 };

const idParamSchema = z.string().trim().min(1).max(128);

const createBodySchema = z
  .object({
    circle_name: circleNameSchema,
    nickname: nicknameSchema,
    consent: z.literal(true, {
      errorMap: () => ({
        message: "Persetujuan (consent: true) wajib diberikan.",
      }),
    }),
  })
  .strict();

const joinBodySchema = z
  .object({
    code: circleCodeSchema,
    nickname: nicknameSchema,
    type: z.enum(["new", "device_change"]),
    consent: z.literal(true, {
      errorMap: () => ({
        message: "Persetujuan (consent: true) wajib diberikan.",
      }),
    }),
  })
  .strict();

export interface CircleRoutesOptions {
  store?: CircleStore;
  stateStore?: CircleStateStore;
  geohazardCache?: GeohazardCacheManager;
  isProd?: boolean;
  appOrigin?: string;
  trustProxy?: boolean;
  now?: () => number;
  createRateLimit?: { limit: number; windowMs: number };
  joinRateLimit?: { limit: number; windowMs: number };
  codeFailureLimit?: { limit: number; windowMs: number };
  meRateLimit?: { limit: number; windowMs: number };
  stateRateLimit?: { limit: number; windowMs: number };
  memberActionRateLimit?: { limit: number; windowMs: number };
  adminRateLimit?: { limit: number; windowMs: number };
  locationRateLimitMs?: number;
}

function validationHook(
  result: { success: boolean; error?: z.ZodError },
  c: import("hono").Context,
) {
  if (!result.success) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message:
          result.error?.issues[0]?.message ??
          "Data yang dikirim tidak valid.",
      },
      400,
    );
  }
}

function serializeRequest(r: JoinRequestRecord) {
  return {
    type: r.type,
    nickname: r.nickname,
    verification_code: r.verificationCode,
    circle_name: r.circleName,
    expires_at: r.expiresAt.toISOString(),
  };
}

/**
 * Lingkar Aman Keluarga — CIRCLE-01:
 * buat lingkar, ajukan bergabung (anggota baru / pindah HP), status sesi, & undangan pengelola.
 * Respons tidak pernah memuat daftar nama anggota lingkar.
 */
export function createCircleRoutes(options: CircleRoutesOptions = {}) {
  const store = options.store ?? createPrismaCircleStore();
  const stateStore = options.stateStore ?? createPrismaCircleStateStore();
  const geohazardCache =
    options.geohazardCache ?? createGeohazardCacheManager();
  const isProd = options.isProd ?? isProductionCookieMode();
  const now = options.now ?? (() => Date.now());
  const appOrigin = (
    options.appOrigin ??
    process.env.APP_ORIGIN ??
    DEFAULT_APP_ORIGIN
  ).replace(/\/+$/, "");
  const failCfg = options.codeFailureLimit ?? CODE_FAILURE_LIMIT;

  const codeFailures = new Map<string, { count: number; resetAt: number }>();
  const codeFailuresCleanup = setInterval(() => {
    const t = now();
    for (const [ip, bucket] of codeFailures.entries()) {
      if (bucket.resetAt <= t) {
        codeFailures.delete(ip);
      }
    }
  }, Math.min(failCfg.windowMs, 5 * 60_000));
  if (typeof codeFailuresCleanup.unref === "function") {
    codeFailuresCleanup.unref();
  }

  const router = new Hono();

  router.use(
    "*",
    bodyLimit({
      maxSize: 10 * 1024,
      onError: (c) =>
        c.json(
          {
            error: "PAYLOAD_TOO_LARGE",
            message: "Ukuran data yang dikirim terlalu besar.",
          },
          413,
        ),
    }),
  );

  function clientIp(c: import("hono").Context): string {
    return extractClientIp(c, { trustProxy: options.trustProxy });
  }

  function sessionOrIpKey(c: import("hono").Context): string {
    const raw = readSessionCookie(c, "circle", isProd);
    if (raw) {
      return `sess:${hashSessionToken(raw).toString("hex").slice(0, 24)}`;
    }
    return `ip:${clientIp(c)}`;
  }

  const meRateLimiter = createRateLimiter({
    ...(options.meRateLimit ?? ME_RATE_LIMIT),
    keyGenerator: sessionOrIpKey,
    now,
  });

  const stateRateLimiter = createRateLimiter({
    ...(options.stateRateLimit ?? STATE_RATE_LIMIT),
    keyGenerator: sessionOrIpKey,
    now,
  });

  const memberActionRateLimiter = createRateLimiter({
    ...(options.memberActionRateLimit ?? MEMBER_ACTION_RATE_LIMIT),
    keyGenerator: sessionOrIpKey,
    now,
  });

  async function touchAndSlideSession(
    c: import("hono").Context,
    rawToken: string,
    session: { id: string; lastSeenAt: Date },
    memberId: string,
  ) {
    const nowMs = now();
    const elapsedMs = nowMs - session.lastSeenAt.getTime();
    if (elapsedMs >= SLIDING_COOKIE_THRESHOLD_MS) {
      setSessionCookie(c, "circle", rawToken, isProd);
    }
    if (elapsedMs >= TOUCH_THROTTLE_MS) {
      await store.touchSession(session.id, memberId, new Date(nowMs));
    }
  }

  function failureCount(ip: string): number {
    const b = codeFailures.get(ip);
    if (!b || b.resetAt <= now()) return 0;
    return b.count;
  }

  function recordFailure(ip: string) {
    const t = now();
    const b = codeFailures.get(ip);
    if (!b || b.resetAt <= t) {
      codeFailures.set(ip, { count: 1, resetAt: t + failCfg.windowMs });
    } else {
      b.count += 1;
    }
  }

  async function revokeCurrentSession(c: import("hono").Context) {
    const raw = readSessionCookie(c, "circle", isProd);
    if (!raw) return;
    const existing = await store.findSessionByTokenHash(hashSessionToken(raw));
    if (existing && !existing.revoked) {
      await store.revokeSession(existing.id, new Date(now()));
    }
  }

  // ── POST /api/circles ────────────────────────────────────────────────
  router.post(
    "/",
    createRateLimiter({
      ...(options.createRateLimit ?? CREATE_RATE_LIMIT),
      trustProxy: options.trustProxy,
      now,
    }),
    zValidator("json", createBodySchema, validationHook),
    async (c) => {
      const body = c.req.valid("json");
      const nowDate = new Date(now());
      const token = generateSessionToken();
      const tokenHash = hashSessionToken(token);

      let created: Awaited<ReturnType<CircleStore["createCircleWithAdmin"]>> | null =
        null;
      for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
        try {
          created = await store.createCircleWithAdmin({
            code: generateCircleCode(),
            name: body.circle_name,
            nickname: body.nickname,
            nicknameNorm: normalizeNickname(body.nickname),
            tokenHash,
            now: nowDate,
          });
          break;
        } catch (err) {
          if (err instanceof CircleCodeCollisionError) continue;
          throw err;
        }
      }
      if (!created) {
        return c.json(
          {
            error: "CODE_GENERATION_FAILED",
            message: "Gagal membuat kode keluarga. Silakan coba lagi.",
          },
          503,
        );
      }

      // Cabut sesi lama perangkat ini (bila ada) lalu pasang sesi baru
      await revokeCurrentSession(c);
      setSessionCookie(c, "circle", token, isProd);

      return c.json(
        {
          circle: {
            id: created.circle.id,
            name: created.circle.name,
            code: formatCircleCode(created.circle.code),
          },
          member: {
            id: created.member.id,
            nickname: created.member.nickname,
            role: created.member.role,
          },
        },
        201,
      );
    },
  );

  // ── POST /api/circles/join ───────────────────────────────────────────
  router.post(
    "/join",
    createRateLimiter({
      ...(options.joinRateLimit ?? JOIN_RATE_LIMIT),
      trustProxy: options.trustProxy,
      now,
    }),
    zValidator("json", joinBodySchema, validationHook),
    async (c) => {
      const ip = clientIp(c);
      if (failureCount(ip) >= failCfg.limit) {
        return c.json(
          {
            error: "TOO_MANY_ATTEMPTS",
            message:
              "Terlalu banyak percobaan kode yang salah. Coba lagi beberapa saat lagi.",
          },
          429,
        );
      }

      const body = c.req.valid("json");
      const nowDate = new Date(now());

      const circle = await store.getCircleByCode(body.code);
      if (!circle) {
        recordFailure(ip);
        return c.json(
          {
            error: "CODE_NOT_FOUND",
            message: "Kode keluarga tidak ditemukan.",
          },
          404,
        );
      }

      const nicknameNorm = normalizeNickname(body.nickname);
      const existingMember = await store.findMemberByNickname(
        circle.id,
        nicknameNorm,
      );
      let targetMemberId: string | null = null;

      if (body.type === "new") {
        if (existingMember) {
          return c.json(
            {
              error: "NAME_TAKEN",
              message: `Nama '${body.nickname}' sudah ada di lingkar ini. Kalau Anda ganti HP, pilih 'Saya sudah pernah bergabung'.`,
            },
            409,
          );
        }
        if ((await store.countMembers(circle.id)) >= MAX_CIRCLE_MEMBERS) {
          return c.json(
            {
              error: "CIRCLE_FULL",
              message: `Lingkar sudah penuh (maksimal ${MAX_CIRCLE_MEMBERS} anggota).`,
            },
            409,
          );
        }
      } else {
        if (!existingMember) {
          return c.json(
            {
              error: "NAME_NOT_FOUND",
              message: `Nama '${body.nickname}' tidak ada di lingkar ini. Coba nama lain, atau gabung sebagai anggota baru.`,
            },
            404,
          );
        }
        targetMemberId = existingMember.id;
      }

      // Cabut sesi lama perangkat ini sebelum membuat sesi baru
      await revokeCurrentSession(c);

      const token = generateSessionToken();
      const joined = await store.joinCircleDirectly({
        circleId: circle.id,
        nickname: body.nickname,
        nicknameNorm,
        type: body.type,
        targetMemberId,
        deviceLabel: parseDeviceLabel(c.req.header("user-agent")),
        tokenHash: hashSessionToken(token),
        now: nowDate,
      });

      if (!joined.ok) {
        if (joined.code === "CIRCLE_FULL") {
          return c.json(
            {
              error: "CIRCLE_FULL",
              message: `Lingkar sudah penuh (maksimal ${MAX_CIRCLE_MEMBERS} anggota).`,
            },
            409,
          );
        }
        if (joined.code === "NAME_TAKEN") {
          return c.json(
            {
              error: "NAME_TAKEN",
              message: `Nama '${body.nickname}' sudah ada di lingkar ini. Kalau Anda ganti HP, pilih 'Saya sudah pernah bergabung'.`,
            },
            409,
          );
        }
        return c.json(
          {
            error: "NAME_NOT_FOUND",
            message: `Nama '${body.nickname}' tidak ada di lingkar ini.`,
          },
          404,
        );
      }

      setSessionCookie(c, "circle", token, isProd);
      return c.json(
        {
          state: "active",
          circle: { id: circle.id, name: circle.name },
          member: {
            id: joined.member.id,
            nickname: joined.member.nickname,
            role: joined.member.role,
          },
        },
        201,
      );
    },
  );

  // ── GET /api/circles/me ──────────────────────────────────────────────
  router.get("/me", meRateLimiter, async (c) => {
    const raw = readSessionCookie(c, "circle", isProd);
    if (!raw) return c.json({ state: "anonymous" });

    const session = await store.findSessionByTokenHash(hashSessionToken(raw));
    if (!session) {
      clearSessionCookie(c, "circle", isProd);
      return c.json({ state: "anonymous" });
    }

    if (session.revoked) {
      return c.json({
        state: "revoked",
        message:
          "Perangkat ini sudah tidak terhubung ke lingkar. Hubungi pengelola atau gabung kembali.",
      });
    }

    const nowDate = new Date(now());

    if (session.memberId) {
      const member = await store.getMember(session.memberId);
      const circle = member ? await store.getCircle(member.circleId) : null;
      if (!member || !circle) {
        clearSessionCookie(c, "circle", isProd);
        return c.json({ state: "anonymous" });
      }
      await touchAndSlideSession(c, raw, session, member.id);
      return c.json({
        state: "active",
        circle: {
          id: circle.id,
          name: circle.name,
          // Kode lingkar hanya terlihat oleh pengelola
          ...(member.role === "admin"
            ? { code: formatCircleCode(circle.code) }
            : {}),
        },
        member: {
          id: member.id,
          nickname: member.nickname,
          role: member.role,
        },
      });
    }

    if (session.joinRequestId) {
      const request = await store.getJoinRequest(session.joinRequestId);
      if (!request) {
        clearSessionCookie(c, "circle", isProd);
        return c.json({ state: "anonymous" });
      }

      let status = request.status;
      if (status === "pending" && request.expiresAt.getTime() <= nowDate.getTime()) {
        await store.markJoinRequestExpired(request.id);
        status = "expired";
      }

      if (status === "rejected") {
        return c.json({
          state: "rejected",
          request: serializeRequest(request),
          message: "Permintaan bergabung ditolak pengelola lingkar.",
        });
      }
      if (status === "expired") {
        return c.json({
          state: "expired",
          request: serializeRequest(request),
          message: "Permintaan bergabung sudah kedaluwarsa. Silakan ajukan ulang.",
        });
      }
      return c.json({ state: "pending", request: serializeRequest(request) });
    }

    return c.json({ state: "anonymous" });
  });

  // ── POST /api/circles/me/clear ───────────────────────────────────────
  router.post("/me/clear", async (c) => {
    await revokeCurrentSession(c);
    clearSessionCookie(c, "circle", isProd);
    return c.json({ state: "anonymous" });
  });

  // ── Helper otorisasi anggota & pengelola ─────────────────────────────
  async function requireActiveMember(c: import("hono").Context) {
    const raw = readSessionCookie(c, "circle", isProd);
    const session = raw
      ? await store.findSessionByTokenHash(hashSessionToken(raw))
      : null;
    if (!session || session.revoked || !session.memberId) {
      return {
        ok: false as const,
        response: c.json(
          {
            error: "UNAUTHORIZED",
            message: "Anda belum tergabung dalam lingkar mana pun.",
          },
          401,
        ),
      };
    }

    const member = await store.getMember(session.memberId);
    if (!member) {
      return {
        ok: false as const,
        response: c.json(
          { error: "UNAUTHORIZED", message: "Sesi lingkar tidak valid." },
          401,
        ),
      };
    }

    if (raw) {
      await touchAndSlideSession(c, raw, session, member.id);
    }

    return { ok: true as const, session, member };
  }

  async function requireCircleAdmin(c: import("hono").Context) {
    const auth = await requireActiveMember(c);
    if (!auth.ok) return auth;
    if (auth.member.role !== "admin") {
      return {
        ok: false as const,
        response: c.json(
          {
            error: "FORBIDDEN",
            message: "Hanya pengelola lingkar yang dapat melakukan aksi ini.",
          },
          403,
        ),
      };
    }
    return auth;
  }

  const adminRateLimiter = createRateLimiter({
    ...(options.adminRateLimit ?? ADMIN_ACTION_RATE_LIMIT),
    keyGenerator: sessionOrIpKey,
    now,
  });

  // ── GET /api/circles/invite (khusus pengelola) ───────────────────────
  router.get("/invite", adminRateLimiter, async (c) => {
    const auth = await requireCircleAdmin(c);
    if (!auth.ok) return auth.response;

    const circle = await store.getCircle(auth.member.circleId);
    if (!circle) {
      return c.json(
        { error: "NOT_FOUND", message: "Lingkar tidak ditemukan." },
        404,
      );
    }

    const url = `${appOrigin}/j/${circle.code}`;
    const display = formatCircleCode(circle.code);
    const text = `Ayo bergabung ke Lingkar Aman "${circle.name}". Kode keluarga: ${display}. Buka: ${url}`;

    return c.json({
      url,
      code_display: display,
      wa_url: `https://wa.me/?text=${encodeURIComponent(text)}`,
    });
  });

  // ── POST /api/circles/join-requests/:id/approve (pengelola) ──────────
  router.post("/join-requests/:id/approve", adminRateLimiter, async (c) => {
    const auth = await requireCircleAdmin(c);
    if (!auth.ok) return auth.response;

    const parsedId = idParamSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) {
      return c.json(
        { error: "NOT_FOUND", message: "Permintaan bergabung tidak ditemukan." },
        404,
      );
    }

    const result = await store.approveJoinRequest({
      requestId: parsedId.data,
      adminCircleId: auth.member.circleId,
      adminMemberId: auth.member.id,
      now: new Date(now()),
    });

    if (!result.ok) {
      switch (result.code) {
        case "CANNOT_APPROVE_SELF":
          return c.json(
            {
              error: "CANNOT_APPROVE_SELF",
              message:
                "Anda tidak dapat menyetujui pindah HP milik sendiri. Minta pengelola lain menyetujuinya.",
            },
            409,
          );
        case "CIRCLE_FULL":
          return c.json(
            {
              error: "CIRCLE_FULL",
              message: `Lingkar sudah penuh (maksimal ${MAX_CIRCLE_MEMBERS} anggota).`,
            },
            409,
          );
        case "NAME_TAKEN":
          return c.json(
            {
              error: "NAME_TAKEN",
              message: "Nama panggilan tersebut sudah dipakai anggota lain.",
            },
            409,
          );
        default:
          return c.json(
            {
              error: "NOT_FOUND",
              message: "Permintaan bergabung tidak ditemukan atau sudah kedaluwarsa.",
            },
            404,
          );
      }
    }

    return c.json({
      approved: true,
      member: {
        id: result.member.id,
        nickname: result.member.nickname,
        role: result.member.role,
      },
    });
  });

  // ── POST /api/circles/join-requests/:id/reject (pengelola) ───────────
  router.post("/join-requests/:id/reject", adminRateLimiter, async (c) => {
    const auth = await requireCircleAdmin(c);
    if (!auth.ok) return auth.response;

    const parsedId = idParamSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) {
      return c.json(
        { error: "NOT_FOUND", message: "Permintaan bergabung tidak ditemukan." },
        404,
      );
    }

    const rejected = await store.rejectJoinRequest({
      requestId: parsedId.data,
      adminCircleId: auth.member.circleId,
      adminMemberId: auth.member.id,
      now: new Date(now()),
    });

    if (!rejected) {
      return c.json(
        {
          error: "NOT_FOUND",
          message: "Permintaan bergabung tidak ditemukan.",
        },
        404,
      );
    }

    return c.json({ rejected: true });
  });

  // ── POST /api/circles/members/:id/promote (pengelola) ────────────────
  router.post("/members/:id/promote", adminRateLimiter, async (c) => {
    const auth = await requireCircleAdmin(c);
    if (!auth.ok) return auth.response;

    const parsedId = idParamSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) {
      return c.json(
        { error: "NOT_FOUND", message: "Anggota tidak ditemukan." },
        404,
      );
    }

    const promoted = await store.promoteMember({
      memberId: parsedId.data,
      adminCircleId: auth.member.circleId,
    });
    if (!promoted) {
      return c.json(
        { error: "NOT_FOUND", message: "Anggota tidak ditemukan." },
        404,
      );
    }

    return c.json({
      member: {
        id: promoted.id,
        nickname: promoted.nickname,
        role: promoted.role,
      },
    });
  });

  // ── POST /api/circles/members/:id/remove (pengelola) ─────────────────
  router.post("/members/:id/remove", adminRateLimiter, async (c) => {
    const auth = await requireCircleAdmin(c);
    if (!auth.ok) return auth.response;

    const parsedId = idParamSchema.safeParse(c.req.param("id"));
    if (!parsedId.success) {
      return c.json(
        { error: "NOT_FOUND", message: "Anggota tidak ditemukan." },
        404,
      );
    }

    const res = await store.removeMember({
      memberId: parsedId.data,
      circleId: auth.member.circleId,
    });
    if (!res.ok) {
      if (res.code === "LAST_ADMIN") {
        return c.json(
          { error: "LAST_ADMIN", message: "Tunjuk pengelola lain dulu." },
          409,
        );
      }
      return c.json(
        { error: "NOT_FOUND", message: "Anggota tidak ditemukan." },
        404,
      );
    }

    if (parsedId.data === auth.member.id) {
      clearSessionCookie(c, "circle", isProd);
    }

    return c.json({
      removed: true,
      circle_dissolved: res.circleDissolved,
    });
  });

  // ── DELETE /api/circles/membership (keluar lingkar, semua anggota) ───
  router.delete("/membership", memberActionRateLimiter, async (c) => {
    const auth = await requireActiveMember(c);
    if (!auth.ok) return auth.response;

    const res = await store.removeMember({
      memberId: auth.member.id,
      circleId: auth.member.circleId,
    });
    if (!res.ok) {
      if (res.code === "LAST_ADMIN") {
        return c.json(
          { error: "LAST_ADMIN", message: "Tunjuk pengelola lain dulu." },
          409,
        );
      }
      return c.json(
        { error: "NOT_FOUND", message: "Keanggotaan tidak ditemukan." },
        404,
      );
    }

    clearSessionCookie(c, "circle", isProd);
    return c.json({
      left: true,
      circle_dissolved: res.circleDissolved,
    });
  });

  // ── POST /api/circles/rotate-code (pengelola) ────────────────────────
  router.post("/rotate-code", adminRateLimiter, async (c) => {
    const auth = await requireCircleAdmin(c);
    if (!auth.ok) return auth.response;

    let rotated: Awaited<ReturnType<CircleStore["rotateCircleCode"]>> = null;
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
      try {
        rotated = await store.rotateCircleCode({
          circleId: auth.member.circleId,
          newCode: generateCircleCode(),
        });
        break;
      } catch (err) {
        if (err instanceof CircleCodeCollisionError) continue;
        throw err;
      }
    }

    if (!rotated) {
      return c.json(
        {
          error: "CODE_GENERATION_FAILED",
          message: "Gagal mengganti kode keluarga. Silakan coba lagi.",
        },
        503,
      );
    }

    return c.json({
      url: `${appOrigin}/j/${rotated.code}`,
      code_display: formatCircleCode(rotated.code),
    });
  });

  // ── DELETE /api/circles/current (bubarkan lingkar, pengelola) ────────
  router.delete("/current", adminRateLimiter, async (c) => {
    const auth = await requireCircleAdmin(c);
    if (!auth.ok) return auth.response;

    const dissolved = await store.dissolveCircle(auth.member.circleId);
    if (!dissolved) {
      return c.json(
        { error: "NOT_FOUND", message: "Lingkar tidak ditemukan." },
        404,
      );
    }

    clearSessionCookie(c, "circle", isProd);
    return c.json({ dissolved: true });
  });

  // CIRCLE-03: Lokasi, Check-in, Status Keselamatan, Pin Tetap, State, & Share Text
  registerCircleStateRoutes(router, {
    stateStore,
    geohazardCache,
    now,
    locationRateLimitMs:
      options.locationRateLimitMs ?? CIRCLE_LOCATION_RATE_LIMIT_MS,
    requireActiveMember,
    stateRateLimiter,
    memberActionRateLimiter,
  });

  return router;
}
