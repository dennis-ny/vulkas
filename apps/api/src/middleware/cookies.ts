import { createHash, randomBytes } from "node:crypto";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

export type SessionKind = "citizen" | "circle" | "operator";

export interface SessionCookieConfig {
  readonly prodName: string;
  readonly devName: string;
  readonly maxAgeSeconds: number;
  readonly sameSite: "Lax" | "Strict";
}

export const SESSION_COOKIE_CONFIG: Readonly<
  Record<SessionKind, SessionCookieConfig>
> = {
  citizen: {
    prodName: "__Host-citizen",
    devName: "dev_citizen",
    maxAgeSeconds: 15_552_000, // 180 hari
    sameSite: "Lax",
  },
  circle: {
    prodName: "__Host-circle",
    devName: "dev_circle",
    maxAgeSeconds: 15_552_000, // 180 hari
    sameSite: "Lax",
  },
  operator: {
    prodName: "__Host-operator",
    devName: "dev_operator",
    maxAgeSeconds: 604_800, // 7 hari
    sameSite: "Strict",
  },
};

export function isProductionCookieMode(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.NODE_ENV === "production";
}

export function getSessionCookieName(
  kind: SessionKind,
  isProd: boolean = isProductionCookieMode(),
): string {
  const cfg = SESSION_COOKIE_CONFIG[kind];
  return isProd ? cfg.prodName : cfg.devName;
}

/**
 * Menghasilkan token sesi acak 32 byte dalam base64url.
 * Token mentah hanya dikirim lewat cookie HttpOnly; DB hanya menyimpan sha256(token).
 */
export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Menghitung hash SHA-256 (32 byte) dari token sesi untuk disimpan/dicari di DB.
 */
export function hashSessionToken(token: string): Buffer {
  return createHash("sha256").update(token, "utf8").digest();
}

export function readSessionCookie(
  c: Context,
  kind: SessionKind,
  isProd: boolean = isProductionCookieMode(),
): string | null {
  const name = getSessionCookieName(kind, isProd);
  const val = getCookie(c, name);
  if (!val || val.trim().length < 16) {
    return null;
  }
  return val.trim();
}

export function setSessionCookie(
  c: Context,
  kind: SessionKind,
  rawToken: string,
  isProd: boolean = isProductionCookieMode(),
): void {
  const cfg = SESSION_COOKIE_CONFIG[kind];
  const name = getSessionCookieName(kind, isProd);
  setCookie(c, name, rawToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: cfg.sameSite,
    path: "/",
    maxAge: cfg.maxAgeSeconds,
  });
}

export function clearSessionCookie(
  c: Context,
  kind: SessionKind,
  isProd: boolean = isProductionCookieMode(),
): void {
  const cfg = SESSION_COOKIE_CONFIG[kind];
  const name = getSessionCookieName(kind, isProd);
  deleteCookie(c, name, {
    httpOnly: true,
    secure: isProd,
    sameSite: cfg.sameSite,
    path: "/",
  });
}
