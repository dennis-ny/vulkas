import { MagmaError, redactSecrets } from "./errors";
import {
  createPrismaMagmaAuthStore,
  type MagmaAuthRecord,
  type MagmaAuthStore,
} from "./store";
import { officialUrl, type QueryParams } from "./whitelist";

export const LOGIN_COOLDOWN_MS = 3_600_000;
export const REQUEST_TIMEOUT_MS = 12_000;
export const LOGIN_TIMEOUT_MS = 15_000;
export const HOST_DOWN_MS = 15_000;
export const HOST_DOWN_FAILURE_THRESHOLD = 3;
export const EXPIRY_MARGIN_MS = 5 * 60_000;
export const BUDGET_PER_MINUTE = 50;
export const BUDGET_PER_DAY = 4_800;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

const DEFAULT_MAGMA_BASE_URL = "https://vsi.esdm.go.id/data";
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_PREFIX_RE = /(\d{4})-(\d{2})-(\d{2})/;

export interface MagmaLogger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export type MagmaFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface MagmaClientOptions {
  baseUrl?: string;
  appId?: string;
  secretKey?: string;
  store?: MagmaAuthStore;
  fetchImpl?: MagmaFetch;
  now?: () => number;
  logger?: MagmaLogger;
  budgetPerMinute?: number;
  budgetPerDay?: number;
  allowInsecureBaseUrl?: boolean;
  /** Opsional: URL HTTP proxy khusus panggilan ke MAGMA (mis. `http://vpn:8888`). */
  proxyUrl?: string;
  /**
   * Guardrail produksi: izinkan instance ini memanggil `/api/login/stakeholder`
   * dan menulis ke tabel `magma_auth`. Default mengikuti `MAGMA_ALLOW_LOGIN === "true"`.
   * Bila `false`, instance tetap bisa membaca token valid dari DB secara read-only.
   */
  allowLogin?: boolean;
}

export interface MagmaTokenStatus {
  valid: boolean;
  expires_at: string | null;
  last_login_at: string | null;
  next_login_allowed_at: string | null;
}

export interface MagmaConfigStatus {
  baseUrl: string;
  hasCredentials: boolean;
  credentialsProblem: string | null;
}

export interface MagmaPublicImage {
  contentType: string;
  buffer: Uint8Array;
}

export interface MagmaClient {
  getConfigStatus(): MagmaConfigStatus;
  tokenStatus(): Promise<MagmaTokenStatus>;
  getBearerToken(): Promise<string>;
  invalidateToken(): Promise<void>;
  apiV2<T = unknown>(pathname: string, query?: QueryParams): Promise<T>;
  publicJson<T = unknown>(pathname: string, query?: QueryParams): Promise<T>;
  publicImage(pathname: string, query?: QueryParams): Promise<MagmaPublicImage>;
}

/**
 * Mengambil tanggal YYYY-MM-DD dari field `expired_at` lalu mengembalikan
 * 00:00 UTC hari berikutnya. Bila tidak dapat dibaca, fallback 00:00 UTC besok.
 */
export function expiryFrom(
  expiredAt?: string | null,
  nowMs: number = Date.now(),
): Date {
  if (typeof expiredAt === "string") {
    const match = ISO_DATE_PREFIX_RE.exec(expiredAt);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      if (
        Number.isFinite(year) &&
        Number.isFinite(month) &&
        Number.isFinite(day)
      ) {
        return new Date(Date.UTC(year, month - 1, day + 1));
      }
    }
  }
  const today = new Date(nowMs);
  return new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + 1),
  );
}

function parseRetryAfterSeconds(
  headerValue: string | null,
  nowMs: number,
): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  if (/^\d+$/.test(trimmed)) {
    const secs = Number(trimmed);
    return secs > 0 ? secs : null;
  }

  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const diffSec = Math.ceil((parsedDate - nowMs) / 1000);
    return diffSec > 0 ? diffSec : null;
  }

  return null;
}

function validateCredentials(
  appId: string,
  secretKey: string,
): { hasCredentials: boolean; credentialsProblem: string | null } {
  const hasAppId = appId.length > 0;
  const hasSecret = secretKey.length > 0;

  if (!hasAppId && !hasSecret) {
    return { hasCredentials: false, credentialsProblem: null };
  }
  if (!hasAppId || !hasSecret) {
    return {
      hasCredentials: false,
      credentialsProblem:
        "MAGMA_APP_ID dan MAGMA_SECRET_KEY harus diisi keduanya",
    };
  }
  if (!UUID_RE.test(appId)) {
    return {
      hasCredentials: false,
      credentialsProblem:
        "MAGMA_APP_ID bukan UUID yang valid (masih placeholder?)",
    };
  }
  return { hasCredentials: true, credentialsProblem: null };
}

function normalizeBaseUrl(raw: string, allowInsecure: boolean): string {
  const trimmed = raw.trim() || DEFAULT_MAGMA_BASE_URL;
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "https:" && !(allowInsecure && parsed.protocol === "http:")) {
    throw new Error("MAGMA_BASE_URL harus menggunakan protokol https:");
  }
  return trimmed.replace(/\/+$/, "");
}

function utcDateKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

const defaultLogger: MagmaLogger = {
  info: (msg) => console.info(msg),
  warn: (msg) => console.warn(msg),
  error: (msg) => console.error(msg),
};

export function createMagmaClient(options: MagmaClientOptions = {}): MagmaClient {
  const baseUrl = normalizeBaseUrl(
    options.baseUrl ?? process.env.MAGMA_BASE_URL ?? DEFAULT_MAGMA_BASE_URL,
    Boolean(options.allowInsecureBaseUrl),
  );
  const appId = (options.appId ?? process.env.MAGMA_APP_ID ?? "").trim();
  const secretKey = (
    options.secretKey ??
    process.env.MAGMA_SECRET_KEY ??
    ""
  ).trim();
  const { hasCredentials, credentialsProblem } = validateCredentials(
    appId,
    secretKey,
  );

  const store = options.store ?? createPrismaMagmaAuthStore();
  const rawFetch = options.fetchImpl ?? globalThis.fetch;
  const proxyUrl = (
    options.proxyUrl ??
    process.env.MAGMA_HTTP_PROXY ??
    ""
  ).trim();
  const fetchImpl: MagmaFetch = proxyUrl
    ? (input, init) =>
        rawFetch(input, {
          ...init,
          // Bun native fetch mendukung properti `proxy` untuk meneruskan trafik khusus ke MAGMA
          proxy: proxyUrl,
        } as RequestInit)
    : rawFetch;
  const now = options.now ?? (() => Date.now());
  const rawLogger = options.logger ?? defaultLogger;
  const budgetPerMinute = options.budgetPerMinute ?? BUDGET_PER_MINUTE;
  const budgetPerDay = options.budgetPerDay ?? BUDGET_PER_DAY;
  const allowLogin =
    options.allowLogin ?? process.env.MAGMA_ALLOW_LOGIN === "true";

  let cachedRecord: MagmaAuthRecord | null = null;
  let storeHydrated = false;
  let tokenInFlight: Promise<string> | null = null;
  let hostDownUntil = 0;
  let consecutiveNetworkFailures = 0;
  let rateLimitedUntil = 0;

  function recordNetworkFailure(): void {
    consecutiveNetworkFailures += 1;
    if (consecutiveNetworkFailures >= HOST_DOWN_FAILURE_THRESHOLD) {
      hostDownUntil = now() + HOST_DOWN_MS;
      consecutiveNetworkFailures = 0;
    }
  }

  function recordNetworkSuccess(): void {
    consecutiveNetworkFailures = 0;
    hostDownUntil = 0;
  }

  // Local sliding-window & daily budget tracker
  const minuteWindow: number[] = [];
  let dailyDate = utcDateKey(now());
  let dailyCount = 0;

  function logSafe(level: keyof MagmaLogger, message: string): void {
    const sanitized = redactSecrets(message, [
      secretKey,
      cachedRecord?.token ?? undefined,
    ]);
    rawLogger[level](sanitized);
  }

  function isRecordTokenValid(
    record: MagmaAuthRecord | null,
    nowMs: number,
  ): record is MagmaAuthRecord & { token: string; expiredAt: Date } {
    return Boolean(
      record?.token &&
        record.expiredAt &&
        nowMs < record.expiredAt.getTime() - EXPIRY_MARGIN_MS,
    );
  }

  function computeNextLoginAllowedAtMs(record: MagmaAuthRecord | null): number {
    const fromLastLogin = record?.lastLoginAt
      ? record.lastLoginAt.getTime() + LOGIN_COOLDOWN_MS
      : 0;
    const fromBlocked = record?.loginBlockedUntil
      ? record.loginBlockedUntil.getTime()
      : 0;
    return Math.max(fromLastLogin, fromBlocked);
  }

  async function persistRecord(record: MagmaAuthRecord): Promise<void> {
    cachedRecord = record;
    storeHydrated = true;
    try {
      await store.save(record);
    } catch {
      logSafe("error", "[magma] gagal menyimpan state magma_auth ke database");
    }
  }

  async function ensureHydrated(): Promise<MagmaAuthRecord | null> {
    if (!storeHydrated) {
      cachedRecord = await store.read();
      storeHydrated = true;
    }
    return cachedRecord;
  }

  function takeBudget(): void {
    const nowMs = now();
    const cutoff = nowMs - 60_000;
    while (minuteWindow.length > 0 && minuteWindow[0]! <= cutoff) {
      minuteWindow.shift();
    }

    const today = utcDateKey(nowMs);
    if (today !== dailyDate) {
      dailyDate = today;
      dailyCount = 0;
    }

    if (minuteWindow.length >= budgetPerMinute) {
      throw new MagmaError(
        "LOCAL_BUDGET",
        "Batas anggaran lokal API MAGMA per menit (50 req/menit) tercapai",
        429,
      );
    }
    if (dailyCount >= budgetPerDay) {
      throw new MagmaError(
        "LOCAL_BUDGET",
        "Batas anggaran lokal API MAGMA harian (4.800 req/hari) tercapai",
        429,
      );
    }

    minuteWindow.push(nowMs);
    dailyCount += 1;
  }

  async function performLogin(current: MagmaAuthRecord | null): Promise<string> {
    if (!allowLogin) {
      throw new MagmaError(
        "LOGIN_DISABLED",
        "Login MAGMA dinonaktifkan pada instance ini (MAGMA_ALLOW_LOGIN!=true); hanya membaca token/cache DB",
        503,
      );
    }

    const nowMs = now();
    const nextAllowed = computeNextLoginAllowedAtMs(current);
    if (nowMs < nextAllowed) {
      throw new MagmaError(
        "LOGIN_COOLDOWN",
        "Login MAGMA dibatasi 1x per jam; menunggu cooldown",
        429,
      );
    }
    if (nowMs < hostDownUntil) {
      throw new MagmaError(
        "HOST_DOWN",
        "Host MAGMA sedang tidak dapat dihubungi; menunggu jeda pemulihan",
        503,
      );
    }

    // WAJIB catat lastLoginAt ke database SEBELUM menembak /api/login/stakeholder
    const preLoginRecord: MagmaAuthRecord = {
      token: null,
      expiredAt: null,
      lastLoginAt: new Date(nowMs),
      loginBlockedUntil: current?.loginBlockedUntil ?? null,
    };
    await persistRecord(preLoginRecord);

    const loginUrl = officialUrl(baseUrl, "/api/login/stakeholder", {
      app_id: appId,
      secret_key: secretKey,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LOGIN_TIMEOUT_MS);

    let res: Response;
    try {
      res = await fetchImpl(loginUrl.toString(), {
        method: "POST",
        headers: {
          Accept: "application/json",
        },
        redirect: "error",
        signal: controller.signal,
      });
      recordNetworkSuccess();
    } catch {
      recordNetworkFailure();
      logSafe(
        "error",
        "[magma] login gagal: host MAGMA tidak dapat dihubungi atau timeout",
      );
      throw new MagmaError(
        "NETWORK",
        "Login gagal: host MAGMA tidak dapat dihubungi",
        503,
      );
    } finally {
      clearTimeout(timer);
    }

    if (res.status === 429) {
      const retrySec = parseRetryAfterSeconds(
        res.headers.get("retry-after"),
        now(),
      );
      const blockedUntil =
        retrySec && retrySec > 0
          ? new Date(now() + retrySec * 1000)
          : new Date(now() + LOGIN_COOLDOWN_MS);
      await persistRecord({
        ...preLoginRecord,
        loginBlockedUntil: blockedUntil,
      });
      logSafe(
        "warn",
        `[magma] login dibatasi 429; diblokir hingga ${blockedUntil.toISOString()}`,
      );
      throw new MagmaError(
        "LOGIN_RATE_LIMITED",
        "Login MAGMA ditolak karena batas laju (HTTP 429)",
        429,
      );
    }

    if (!res.ok) {
      logSafe("error", `[magma] login MAGMA ditolak (HTTP ${res.status})`);
      throw new MagmaError(
        "LOGIN_FAILED",
        `Login MAGMA ditolak (HTTP ${res.status})`,
        res.status,
      );
    }

    let body: unknown;
    try {
      body = await res.json();
    } catch {
      logSafe("error", "[magma] respons login MAGMA bukan JSON yang valid");
      throw new MagmaError(
        "LOGIN_FAILED",
        "Respons login MAGMA bukan JSON yang valid",
        502,
      );
    }

    const tokenValue =
      typeof body === "object" &&
      body !== null &&
      "token" in body &&
      typeof (body as { token?: unknown }).token === "string"
        ? (body as { token: string }).token.trim()
        : "";

    if (!tokenValue) {
      logSafe("error", "[magma] respons login MAGMA tidak menyertakan token");
      throw new MagmaError(
        "LOGIN_FAILED",
        "Respons login MAGMA tidak menyertakan token",
        502,
      );
    }

    const expiredAtRaw =
      typeof body === "object" &&
      body !== null &&
      "expired_at" in body &&
      typeof (body as { expired_at?: unknown }).expired_at === "string"
        ? (body as { expired_at: string }).expired_at
        : null;

    const expiredAt = expiryFrom(expiredAtRaw, now());
    await persistRecord({
      token: tokenValue,
      expiredAt,
      lastLoginAt: preLoginRecord.lastLoginAt,
      loginBlockedUntil: null,
    });

    logSafe(
      "info",
      `[magma] login berhasil; token berlaku hingga ${expiredAt.toISOString()}`,
    );

    return tokenValue;
  }

  async function getBearerToken(): Promise<string> {
    if (!hasCredentials) {
      throw new MagmaError(
        "NO_CREDENTIALS",
        credentialsProblem ?? "Kredensial MAGMA belum diisi",
        503,
      );
    }

    const nowMs = now();
    if (isRecordTokenValid(cachedRecord, nowMs)) {
      return cachedRecord.token;
    }

    if (tokenInFlight) {
      return tokenInFlight;
    }

    tokenInFlight = (async () => {
      // Pada mode read-only (MAGMA_ALLOW_LOGIN=false), baca ulang magma_auth dari DB
      // agar bisa memakai token baru yang disimpan server produksi tanpa pernah memicu login.
      const current = allowLogin ? await ensureHydrated() : await store.read();
      if (!allowLogin) {
        cachedRecord = current;
        storeHydrated = true;
      }
      if (isRecordTokenValid(current, now())) {
        return current.token;
      }
      return performLogin(current);
    })().finally(() => {
      tokenInFlight = null;
    });

    return tokenInFlight;
  }

  async function invalidateToken(): Promise<void> {
    if (!allowLogin) {
      // Mode read-only tidak boleh mengosongkan token produksi di DB
      cachedRecord = null;
      storeHydrated = false;
      return;
    }
    const current = await ensureHydrated();
    await persistRecord({
      token: null,
      expiredAt: null,
      lastLoginAt: current?.lastLoginAt ?? null,
      loginBlockedUntil: current?.loginBlockedUntil ?? null,
    });
  }

  async function send(
    url: URL,
    opts: { bearer?: string; binary?: boolean } = {},
  ): Promise<Response> {
    const nowMs = now();
    if (nowMs < hostDownUntil) {
      throw new MagmaError(
        "HOST_DOWN",
        "Host MAGMA sedang tidak dapat dihubungi; menunggu jeda pemulihan",
        503,
      );
    }

    const headers: Record<string, string> = {
      Accept: opts.binary ? "image/png,image/*" : "application/json",
    };
    if (opts.bearer) {
      headers["Authorization"] = `Bearer ${opts.bearer}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const res = await fetchImpl(url.toString(), {
        method: "GET",
        headers,
        // Cegah kebocoran Bearer token ke domain lain lewat redirect
        redirect: opts.bearer ? "error" : "follow",
        signal: controller.signal,
      });
      recordNetworkSuccess();
      return res;
    } catch {
      recordNetworkFailure();
      logSafe(
        "error",
        `[magma] permintaan jaringan gagal pada ${url.pathname}`,
      );
      throw new MagmaError(
        "NETWORK",
        "Permintaan ke server MAGMA gagal atau timeout",
        503,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  function checkStatus(res: Response): void {
    if (res.status === 429) {
      const retrySec =
        parseRetryAfterSeconds(res.headers.get("retry-after"), now()) ?? 60;
      rateLimitedUntil = now() + retrySec * 1000;
      throw new MagmaError(
        "RATE_LIMITED",
        `API MAGMA membatasi laju permintaan (HTTP 429; coba lagi dalam ${retrySec} detik)`,
        429,
      );
    }
    if (res.status === 401) {
      throw new MagmaError(
        "UNAUTHORIZED",
        "Token autentikasi MAGMA ditolak (HTTP 401)",
        401,
      );
    }
    if (res.status === 404) {
      throw new MagmaError("NOT_FOUND", "Data tidak ditemukan di MAGMA", 404);
    }
    if (res.status === 400 || res.status === 422) {
      throw new MagmaError(
        "BAD_REQUEST",
        "Parameter ditolak oleh API MAGMA",
        res.status,
      );
    }
    if (!res.ok) {
      throw new MagmaError(
        "UPSTREAM",
        `API MAGMA mengembalikan HTTP ${res.status}`,
        res.status,
      );
    }
  }

  async function readJson<T>(res: Response): Promise<T> {
    checkStatus(res);
    try {
      return (await res.json()) as T;
    } catch {
      throw new MagmaError(
        "UPSTREAM",
        "Respons API MAGMA bukan JSON yang valid",
        502,
      );
    }
  }

  async function apiV2<T = unknown>(
    pathname: string,
    query?: QueryParams,
  ): Promise<T> {
    const url = officialUrl(baseUrl, pathname, query);

    if (now() < rateLimitedUntil) {
      throw new MagmaError(
        "RATE_LIMITED",
        "Permintaan MAGMA sedang ditahan akibat 429 Retry-After",
        429,
      );
    }

    const token = await getBearerToken();
    takeBudget();
    let res = await send(url, { bearer: token });

    if (res.status === 401) {
      await invalidateToken();
      const nextAllowed = computeNextLoginAllowedAtMs(cachedRecord);
      if (now() >= nextAllowed) {
        const refreshedToken = await getBearerToken();
        takeBudget();
        res = await send(url, { bearer: refreshedToken });
      }
    }

    return readJson<T>(res);
  }

  async function publicJson<T = unknown>(
    pathname: string,
    query?: QueryParams,
  ): Promise<T> {
    const url = officialUrl(baseUrl, pathname, query);
    const res = await send(url);
    return readJson<T>(res);
  }

  async function publicImage(
    pathname: string,
    query?: QueryParams,
  ): Promise<MagmaPublicImage> {
    const url = officialUrl(baseUrl, pathname, query);
    const res = await send(url, { binary: true });
    checkStatus(res);

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("image/")) {
      throw new MagmaError(
        "UPSTREAM",
        "Respons gambar MAGMA tidak memiliki Content-Type image/*",
        502,
      );
    }

    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > MAX_IMAGE_BYTES) {
      throw new MagmaError(
        "UPSTREAM",
        "Ukuran gambar dari MAGMA melebihi batas maksimum 2 MB",
        502,
      );
    }

    return { contentType, buffer: buf };
  }

  async function tokenStatus(): Promise<MagmaTokenStatus> {
    const record = await ensureHydrated();
    const nowMs = now();
    const nextAllowedMs = computeNextLoginAllowedAtMs(record);
    return {
      valid: isRecordTokenValid(record, nowMs),
      expires_at: record?.expiredAt ? record.expiredAt.toISOString() : null,
      last_login_at: record?.lastLoginAt
        ? record.lastLoginAt.toISOString()
        : null,
      next_login_allowed_at:
        nextAllowedMs > 0 ? new Date(nextAllowedMs).toISOString() : null,
    };
  }

  function getConfigStatus(): MagmaConfigStatus {
    return {
      baseUrl,
      hasCredentials,
      credentialsProblem,
    };
  }

  return {
    getConfigStatus,
    tokenStatus,
    getBearerToken,
    invalidateToken,
    apiV2,
    publicJson,
    publicImage,
  };
}

let defaultClientInstance: MagmaClient | null = null;

export function getMagmaClient(): MagmaClient {
  if (!defaultClientInstance) {
    defaultClientInstance = createMagmaClient();
  }
  return defaultClientInstance;
}
