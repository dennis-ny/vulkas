import type { Context, MiddlewareHandler } from "hono";

const DEFAULT_APP_ORIGIN = "http://localhost:4321";

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy":
    "geolocation=(self), camera=(), microphone=(), payment=(), usb=()",
};

export function securityHeaders(): MiddlewareHandler {
  return async (c, next) => {
    await next();
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
      c.header(key, value);
    }
  };
}

export interface CsrfOriginOptions {
  appOrigin?: string;
}

export function normalizeOrigin(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

/**
 * Proteksi CSRF: setiap request non-GET/HEAD wajib membawa header `Origin`
 * yang cocok persis dengan `APP_ORIGIN` (403 ORIGIN_FORBIDDEN bila gagal).
 */
export function csrfOriginGuard(
  options: CsrfOriginOptions = {},
): MiddlewareHandler {
  const rawAllowed =
    options.appOrigin ?? process.env.APP_ORIGIN ?? DEFAULT_APP_ORIGIN;
  const allowedOrigins = new Set(
    rawAllowed
      .split(",")
      .map((item) => normalizeOrigin(item))
      .filter(Boolean),
  );

  return async (c, next) => {
    const method = c.req.method.toUpperCase();
    if (method === "GET" || method === "HEAD") {
      await next();
      return;
    }

    const rawOrigin = c.req.header("origin");
    const origin = rawOrigin ? normalizeOrigin(rawOrigin) : "";
    if (!origin || !allowedOrigins.has(origin)) {
      return c.json(
        {
          error: "ORIGIN_FORBIDDEN",
          message: "Permintaan ditolak karena asal (Origin) tidak sesuai.",
        },
        403,
      );
    }

    await next();
  };
}

export function isTrustProxyEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.TRUST_PROXY === "1";
}

export interface ClientIpOptions {
  trustProxy?: boolean;
  getDirectIp?: (c: Context) => string | undefined;
}

/**
 * Membaca IP klien secara aman:
 * - Saat TRUST_PROXY=1: membaca `CF-Connecting-IP`, fallback ke entri paling kanan
 *   `X-Forwarded-For` (yang ditambahkan oleh proxy kita sendiri).
 * - Saat TRUST_PROXY=0: MENGABAIKAN seluruh header proxy (`X-Forwarded-For`,
 *   `CF-Connecting-IP`, `X-Real-IP`) sehingga pemalsuan header tidak dapat
 *   mengakali rate limiter.
 */
export function extractClientIp(
  c: Context,
  options: ClientIpOptions = {},
): string {
  const trustProxy = options.trustProxy ?? isTrustProxyEnabled();

  if (trustProxy) {
    const cfIp = c.req.header("cf-connecting-ip")?.trim();
    if (cfIp) return cfIp;

    const xff = c.req.header("x-forwarded-for");
    if (xff) {
      const parts = xff
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      const rightmost = parts[parts.length - 1];
      if (rightmost) return rightmost;
    }

    const realIp = c.req.header("x-real-ip")?.trim();
    if (realIp) return realIp;
  }

  const direct = options.getDirectIp?.(c)?.trim();
  if (direct) return direct;

  return "direct";
}

export interface RateLimiterOptions {
  limit: number;
  windowMs: number;
  trustProxy?: boolean;
  getDirectIp?: (c: Context) => string | undefined;
  keyGenerator?: (c: Context) => string;
  now?: () => number;
}

interface WindowBucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(
  options: RateLimiterOptions,
): MiddlewareHandler {
  const limit = Math.max(1, Math.floor(options.limit));
  const windowMs = Math.max(1000, Math.floor(options.windowMs));
  const now = options.now ?? (() => Date.now());
  const buckets = new Map<string, WindowBucket>();

  const cleanup = setInterval(() => {
    const t = now();
    for (const [k, b] of buckets.entries()) {
      if (b.resetAt <= t) {
        buckets.delete(k);
      }
    }
  }, Math.min(windowMs, 60_000));
  if (typeof cleanup.unref === "function") {
    cleanup.unref();
  }

  return async (c, next) => {
    const key = options.keyGenerator
      ? options.keyGenerator(c)
      : extractClientIp(c, {
          trustProxy: options.trustProxy,
          getDirectIp: options.getDirectIp,
        });

    const t = now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= t) {
      bucket = { count: 0, resetAt: t + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    if (bucket.count > limit) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - t) / 1000));
      c.header("Retry-After", String(retryAfterSec));
      return c.json(
        {
          error: "RATE_LIMITED",
          message: "Terlalu banyak permintaan. Coba lagi sebentar lagi.",
        },
        429,
      );
    }

    await next();
  };
}
