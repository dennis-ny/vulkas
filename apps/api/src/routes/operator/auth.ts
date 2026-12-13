import { zValidator } from "@hono/zod-validator";
import { Hono, type MiddlewareHandler } from "hono";
import { z } from "zod";
import {
  clearSessionCookie,
  extractClientIp,
  generateSessionToken,
  hashSessionToken,
  isProductionCookieMode,
  readSessionCookie,
  requireOperator,
  setSessionCookie,
  type VulkasSessionVariables,
} from "../../middleware";
import { verifyOperatorPassword } from "./password";
import {
  createPrismaOperatorAuthStore,
  type OperatorAuthStore,
} from "./store";

const LAST_SEEN_THROTTLE_MS = 60_000;
const DEFAULT_FAILED_LOGIN_LIMIT = 10;
const DEFAULT_FAILED_LOGIN_WINDOW_MS = 15 * 60_000;

const loginBodySchema = z
  .object({
    username: z.string().trim().min(1, "Nama pengguna wajib diisi").max(64),
    password: z.string().min(1, "Kata sandi wajib diisi").max(128),
  })
  .strict();

export interface OperatorRoutesOptions {
  store?: OperatorAuthStore;
  isProd?: boolean;
  trustProxy?: boolean;
  getDirectIp?: (c: Parameters<typeof extractClientIp>[0]) => string | undefined;
  now?: () => number;
  failedLoginLimit?: number;
  failedLoginWindowMs?: number;
}

export function createOperatorSessionMiddleware(
  options: OperatorRoutesOptions = {},
): MiddlewareHandler<{
  Variables: Partial<VulkasSessionVariables> & {
    operatorTokenHash?: Buffer | null;
  };
}> {
  const store = options.store ?? createPrismaOperatorAuthStore();
  const isProd = options.isProd ?? isProductionCookieMode();
  const now = options.now ?? (() => Date.now());

  return async (c, next) => {
    const rawToken = readSessionCookie(c, "operator", isProd);
    if (!rawToken) {
      c.set("operator", null);
      c.set("operatorTokenHash", null);
      await next();
      return;
    }

    const tokenHash = hashSessionToken(rawToken);
    const nowDate = new Date(now());
    const found = await store.findActiveSession(tokenHash, nowDate);
    if (!found) {
      c.set("operator", null);
      c.set("operatorTokenHash", null);
      await next();
      return;
    }

    c.set("operator", {
      id: found.operator.id,
      username: found.operator.username,
      displayName: found.operator.displayName,
      role: found.operator.role,
      lastSeenAt: found.session.lastSeenAt,
    });
    c.set("operatorTokenHash", tokenHash);

    if (
      nowDate.getTime() - found.session.lastSeenAt.getTime() >=
      LAST_SEEN_THROTTLE_MS
    ) {
      await store.touchSession(tokenHash, found.operator.id, nowDate);
    }

    await next();
  };
}

export function createOperatorAuthRoutes(options: OperatorRoutesOptions = {}) {
  const store = options.store ?? createPrismaOperatorAuthStore();
  const isProd = options.isProd ?? isProductionCookieMode();
  const now = options.now ?? (() => Date.now());
  const failedLoginLimit =
    options.failedLoginLimit ?? DEFAULT_FAILED_LOGIN_LIMIT;
  const failedLoginWindowMs =
    options.failedLoginWindowMs ?? DEFAULT_FAILED_LOGIN_WINDOW_MS;

  const failedAttempts = new Map<string, { count: number; resetAt: number }>();

  const router = new Hono<{
    Variables: Partial<VulkasSessionVariables> & {
      operatorTokenHash?: Buffer | null;
    };
  }>();

  router.use("*", createOperatorSessionMiddleware({ ...options, store, isProd, now }));

  router.post(
    "/login",
    zValidator("json", loginBodySchema, (result, c) => {
      if (!result.success) {
        return c.json(
          {
            error: "VALIDATION_ERROR",
            message: "Nama pengguna dan kata sandi wajib diisi dengan format valid.",
          },
          400,
        );
      }
    }),
    async (c) => {
      const ip = extractClientIp(c, {
        trustProxy: options.trustProxy,
        getDirectIp: options.getDirectIp,
      });
      const nowMs = now();
      const existingWindow = failedAttempts.get(ip);
      if (
        existingWindow &&
        existingWindow.resetAt > nowMs &&
        existingWindow.count >= failedLoginLimit
      ) {
        const retrySec = Math.max(
          1,
          Math.ceil((existingWindow.resetAt - nowMs) / 1000),
        );
        c.header("Retry-After", String(retrySec));
        return c.json(
          {
            error: "RATE_LIMITED",
            message:
              "Terlalu banyak percobaan masuk yang gagal. Coba lagi beberapa menit lagi.",
          },
          429,
        );
      }

      const { username, password } = c.req.valid("json");
      const normalizedUsername = username.toLowerCase();
      const operator = await store.findByUsername(normalizedUsername);

      // Verifikasi timing-safe termasuk terhadap hash dummy bila username tidak ada
      const passwordOk = await verifyOperatorPassword(
        password,
        operator?.passwordHash ?? null,
      );

      if (!operator || operator.disabledAt !== null || !passwordOk) {
        let bucket = failedAttempts.get(ip);
        if (!bucket || bucket.resetAt <= nowMs) {
          bucket = { count: 0, resetAt: nowMs + failedLoginWindowMs };
          failedAttempts.set(ip, bucket);
        }
        bucket.count += 1;

        await store.writeAuditLog({
          operatorId: operator?.id ?? null,
          action: "login_failed",
          target: normalizedUsername,
          detail: {
            reason: !operator
              ? "unknown_user"
              : operator.disabledAt !== null
                ? "disabled_user"
                : "invalid_password",
          },
          at: new Date(nowMs),
        });

        return c.json(
          {
            error: "INVALID_CREDENTIALS",
            message: "Nama pengguna atau kata sandi salah.",
          },
          401,
        );
      }

      // Login sukses: reset hitungan gagal untuk IP ini, buat sesi, set cookie HttpOnly
      failedAttempts.delete(ip);

      const rawToken = generateSessionToken();
      const tokenHash = hashSessionToken(rawToken);
      const nowDate = new Date(nowMs);

      await store.createSession({
        tokenHash,
        operatorId: operator.id,
        now: nowDate,
      });

      await store.writeAuditLog({
        operatorId: operator.id,
        action: "login_success",
        target: operator.id,
        detail: { username: operator.username, role: operator.role },
        at: nowDate,
      });

      setSessionCookie(c, "operator", rawToken, isProd);

      return c.json({
        operator: {
          id: operator.id,
          username: operator.username,
          display_name: operator.displayName,
          role: operator.role,
        },
      });
    },
  );

  router.post("/logout", requireOperator(true), async (c) => {
    const op = c.get("operator")!;
    const tokenHash = c.get("operatorTokenHash");
    const nowDate = new Date(now());

    if (tokenHash) {
      await store.revokeSession(tokenHash, nowDate);
    }

    await store.writeAuditLog({
      operatorId: op.id,
      action: "logout",
      target: op.id,
      at: nowDate,
    });

    clearSessionCookie(c, "operator", isProd);
    return c.body(null, 204);
  });

  router.get("/me", requireOperator(true), (c) => {
    const op = c.get("operator")!;
    return c.json({
      operator: {
        id: op.id,
        username: op.username,
        display_name: op.displayName,
        role: op.role,
      },
    });
  });

  return router;
}
