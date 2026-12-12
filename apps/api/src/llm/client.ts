import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { prisma } from "../db";
import {
  parseHeuristic,
  summarizeRekomendasi,
  validateLlmZonesPayload,
  type RekomendasiAnalysis,
} from "./rekomendasi";

export const DEFAULT_LLM_DAILY_LIMIT = 200;
export const DEFAULT_LLM_TIMEOUT_MS = 20_000;
export const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 10 * 60_000;
const MAX_CACHE_ENTRIES = 500;

export const REKOMENDASI_SYSTEM_PROMPT = `Anda mengekstrak zona bahaya spasial dari teks rekomendasi gunung api PVMBG.
Jawab HANYA dengan JSON valid, tanpa teks lain, berskema:
{"zones":[{"type":"circle","radius_km":2},{"type":"sector","radius_km":3,"directions":["selatan","tenggara"]}]}
Aturan:
- "radius X km dari kawah/puncak/pusat aktivitas" tanpa arah → type "circle".
- Jarak yang disertai sektor/arah/bukaan kawah → type "sector"; directions hanya dari:
  utara, timur laut, timur, tenggara, selatan, barat daya, barat, barat laut.
  Rentang seperti "selatan-timur" berarti semua arah di antaranya (selatan, tenggara, timur).
- Konversi meter ke km. Abaikan jarak dari tepi sungai/sempadan dan tinggi kolom.
- Jangan mengarang zona yang tidak disebut. Jika tidak ada, {"zones":[]}.`;

export type LlmFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface LlmLogger {
  warn(message: string): void;
  error(message: string): void;
}

export interface LlmUsageStore {
  getCount(day: string, provider: string): Promise<number>;
  increment(day: string, provider: string): Promise<number>;
}

export interface LlmClientOptions {
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  provider?: string;
  dailyLimit?: number;
  timeoutMs?: number;
  usageStore?: LlmUsageStore;
  fetchImpl?: LlmFetch;
  now?: () => number;
  logger?: LlmLogger;
}

export interface LlmChatJsonResult {
  ok: boolean;
  data?: unknown;
  model?: string;
  reason?: string;
}

export interface LlmStatus {
  enabled: boolean;
  available: boolean;
  provider: string;
  model: string | null;
  daily_limit: number;
  today_requests: number;
  rate_limited_until: string | null;
}

export interface PicBatchItem {
  id: string;
  points: readonly string[];
}

export interface PicAgencyOption {
  id: string;
  active: boolean;
}

export interface ValidatedPicProposal {
  item_id: string;
  primary_agency_id: string;
  support_agency_ids: string[];
  point_owners: string[];
  reason: string | null;
}

export interface LlmClient {
  isEnabled(): boolean;
  getStatus(): Promise<LlmStatus>;
  chatJson(options: {
    systemPrompt: string;
    userPrompt: string;
    timeoutMs?: number;
  }): Promise<LlmChatJsonResult>;
  analyzeRekomendasi(text: string): Promise<RekomendasiAnalysis>;
}

/**
 * Mengembalikan tanggal hari ini dalam format 'YYYY-MM-DD' WIB (UTC+7)
 * sesuai spesifikasi tabel `llm_usage`.
 */
export function wibDateKey(nowMs: number = Date.now()): string {
  const wibMs = nowMs + 7 * 60 * 60 * 1000;
  return new Date(wibMs).toISOString().slice(0, 10);
}

export function createPrismaLlmUsageStore(
  db: PrismaClient = prisma,
): LlmUsageStore {
  return {
    async getCount(day: string, provider: string): Promise<number> {
      const row = await db.llmUsage.findUnique({
        where: { day_provider: { day, provider } },
      });
      return row?.requests ?? 0;
    },

    async increment(day: string, provider: string): Promise<number> {
      const row = await db.llmUsage.upsert({
        where: { day_provider: { day, provider } },
        create: { day, provider, requests: 1 },
        update: { requests: { increment: 1 } },
      });
      return row.requests;
    },
  };
}

export function createMemoryLlmUsageStore(): LlmUsageStore {
  const counts = new Map<string, number>();
  return {
    async getCount(day: string, provider: string): Promise<number> {
      return counts.get(`${day}|${provider}`) ?? 0;
    },
    async increment(day: string, provider: string): Promise<number> {
      const key = `${day}|${provider}`;
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return next;
    },
  };
}

export function extractJsonObject(content: string): unknown | null {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(content.slice(start, end + 1)) as unknown;
  } catch {
    return null;
  }
}

function parseRetryAfterMs(
  headerValue: string | null,
  nowMs: number,
): number {
  if (!headerValue) return DEFAULT_RATE_LIMIT_COOLDOWN_MS;
  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) {
    const secs = Number(trimmed);
    return secs > 0 ? secs * 1000 : DEFAULT_RATE_LIMIT_COOLDOWN_MS;
  }
  const ts = Date.parse(trimmed);
  if (!Number.isNaN(ts) && ts > nowMs) {
    return ts - nowMs;
  }
  return DEFAULT_RATE_LIMIT_COOLDOWN_MS;
}

function redactApiKey(message: string, apiKey: string): string {
  let out = message.replace(/(Bearer\s+)[^\s"',]+/gi, "$1[REDACTED]");
  if (apiKey) {
    out = out.split(apiKey).join("[REDACTED]");
  }
  return out;
}

function stripHtmlAndControl(text: string): string {
  return text
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Validator ketat keluaran LLM untuk usulan disposisi PIC (Bagian 8.4).
 * Mengembalikan map item_id -> ValidatedPicProposal; item yang tidak valid
 * otomatis tidak dimasukkan sehingga pemanggil jatuh ke aturan lokal.
 */
export function validatePicProposals(
  batch: readonly PicBatchItem[],
  agencies: readonly PicAgencyOption[],
  raw: unknown,
): Map<string, ValidatedPicProposal> {
  const result = new Map<string, ValidatedPicProposal>();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return result;
  }

  const assignments = (raw as { assignments?: unknown }).assignments;
  if (!Array.isArray(assignments)) {
    return result;
  }

  const batchById = new Map(batch.map((item) => [item.id, item]));
  const activeAgencyIds = new Set(
    agencies.filter((a) => a.active).map((a) => a.id),
  );

  for (const entry of assignments) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      continue;
    }
    const rec = entry as Record<string, unknown>;
    const itemId = typeof rec.item_id === "string" ? rec.item_id : "";
    if (!itemId || !batchById.has(itemId) || result.has(itemId)) {
      continue;
    }

    const primaryId =
      typeof rec.primary_agency_id === "string" ? rec.primary_agency_id : "";
    if (!activeAgencyIds.has(primaryId)) {
      continue;
    }

    const supportIds: string[] = [];
    if (Array.isArray(rec.support_agency_ids)) {
      for (const s of rec.support_agency_ids) {
        if (
          typeof s === "string" &&
          s !== primaryId &&
          activeAgencyIds.has(s) &&
          !supportIds.includes(s)
        ) {
          supportIds.push(s);
          if (supportIds.length >= 3) break;
        }
      }
    }

    const batchItem = batchById.get(itemId)!;
    const owners: string[] = Array.from(
      { length: batchItem.points.length },
      () => primaryId,
    );

    if (Array.isArray(rec.point_owners)) {
      for (const po of rec.point_owners) {
        if (typeof po !== "object" || po === null || Array.isArray(po)) continue;
        const poRec = po as Record<string, unknown>;
        const idx = poRec.index;
        const agencyId = poRec.agency_id;
        if (
          typeof idx === "number" &&
          Number.isInteger(idx) &&
          idx >= 0 &&
          idx < owners.length &&
          typeof agencyId === "string" &&
          activeAgencyIds.has(agencyId)
        ) {
          owners[idx] = agencyId;
        }
      }
    }

    const rawReason = typeof rec.reason === "string" ? rec.reason : "";
    const cleanedReason = stripHtmlAndControl(rawReason).slice(0, 500);

    result.set(itemId, {
      item_id: itemId,
      primary_agency_id: primaryId,
      support_agency_ids: supportIds,
      point_owners: owners,
      reason: cleanedReason.length > 0 ? cleanedReason : null,
    });
  }

  return result;
}

const defaultLogger: LlmLogger = {
  warn: (msg) => console.warn(msg),
  error: (msg) => console.error(msg),
};

export function createLlmClient(options: LlmClientOptions = {}): LlmClient {
  const baseUrl = (options.baseUrl ?? process.env.LLM_BASE_URL ?? "")
    .trim()
    .replace(/\/+$/, "");
  const model = (options.model ?? process.env.LLM_MODEL ?? "").trim();
  const apiKey = (options.apiKey ?? process.env.LLM_API_KEY ?? "").trim();
  const provider =
    (options.provider ?? (baseUrl ? "openai-compatible" : "none")).trim() ||
    "none";
  const envDailyLimit = Number(process.env.LLM_DAILY_REQUEST_LIMIT ?? "");
  const dailyLimit =
    options.dailyLimit ??
    (Number.isFinite(envDailyLimit) && envDailyLimit > 0
      ? Math.floor(envDailyLimit)
      : DEFAULT_LLM_DAILY_LIMIT);
  const defaultTimeoutMs = options.timeoutMs ?? DEFAULT_LLM_TIMEOUT_MS;
  const usageStore = options.usageStore ?? createPrismaLlmUsageStore();
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? (() => Date.now());
  const rawLogger = options.logger ?? defaultLogger;

  let available = true;
  let rateLimitedUntil = 0;
  const analysisCache = new Map<string, RekomendasiAnalysis>();

  function isEnabled(): boolean {
    return Boolean(baseUrl && model);
  }

  function warnSafe(message: string): void {
    rawLogger.warn(redactApiKey(message, apiKey));
  }

  async function chatJson(opts: {
    systemPrompt: string;
    userPrompt: string;
    timeoutMs?: number;
  }): Promise<LlmChatJsonResult> {
    if (!isEnabled()) {
      return { ok: false, reason: "LLM_DISABLED" };
    }
    if (!available) {
      return { ok: false, reason: "LLM_UNAVAILABLE" };
    }

    const nowMs = now();
    if (nowMs < rateLimitedUntil) {
      return { ok: false, reason: "LLM_RATE_LIMITED" };
    }

    const day = wibDateKey(nowMs);
    let currentCount = 0;
    try {
      currentCount = await usageStore.getCount(day, provider);
    } catch {
      warnSafe("[llm] gagal membaca kuota llm_usage; melanjutkan fallback");
      return { ok: false, reason: "USAGE_STORE_ERROR" };
    }

    if (currentCount >= dailyLimit) {
      return { ok: false, reason: "DAILY_LIMIT_REACHED" };
    }

    try {
      await usageStore.increment(day, provider);
    } catch {
      warnSafe("[llm] gagal mencatat kuota llm_usage");
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      opts.timeoutMs ?? defaultTimeoutMs,
    );

    let res: Response;
    try {
      res = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          temperature: 0,
          messages: [
            { role: "system", content: opts.systemPrompt },
            { role: "user", content: opts.userPrompt },
          ],
        }),
        signal: controller.signal,
      });
    } catch {
      warnSafe("[llm] permintaan ke endpoint LLM gagal atau timeout");
      return { ok: false, reason: "NETWORK_ERROR" };
    } finally {
      clearTimeout(timer);
    }

    if (res.status === 429) {
      const waitMs = parseRetryAfterMs(res.headers.get("retry-after"), now());
      rateLimitedUntil = now() + waitMs;
      warnSafe(
        `[llm] HTTP 429; fallback ke aturan lokal hingga ${new Date(rateLimitedUntil).toISOString()}`,
      );
      return { ok: false, reason: "HTTP_429" };
    }

    if (res.status === 401 || res.status === 403) {
      available = false;
      warnSafe(`[llm] autentikasi LLM ditolak (HTTP ${res.status}); dinonaktifkan`);
      return { ok: false, reason: `HTTP_${res.status}` };
    }

    if (!res.ok) {
      warnSafe(`[llm] endpoint LLM mengembalikan HTTP ${res.status}`);
      return { ok: false, reason: `HTTP_${res.status}` };
    }

    let body: unknown;
    try {
      body = await res.json();
    } catch {
      warnSafe("[llm] respons HTTP LLM bukan JSON valid");
      return { ok: false, reason: "INVALID_RESPONSE_JSON" };
    }

    const content =
      typeof body === "object" &&
      body !== null &&
      Array.isArray((body as { choices?: unknown }).choices) &&
      typeof (
        body as {
          choices: Array<{ message?: { content?: unknown } }>;
        }
      ).choices[0]?.message?.content === "string"
        ? (
            body as {
              choices: Array<{ message: { content: string } }>;
            }
          ).choices[0]!.message.content
        : "";

    const extracted = extractJsonObject(content);
    if (!extracted) {
      warnSafe("[llm] konten jawaban LLM tidak mengandung objek JSON valid");
      return { ok: false, reason: "MALFORMED_JSON_CONTENT" };
    }

    return { ok: true, data: extracted, model };
  }

  async function analyzeRekomendasi(text: string): Promise<RekomendasiAnalysis> {
    const cleanText = String(text ?? "");
    const hash = createHash("sha256").update(cleanText).digest("hex");

    const cached = analysisCache.get(hash);
    if (cached) {
      return cached;
    }

    let analysis: RekomendasiAnalysis | null = null;

    if (isEnabled() && cleanText.trim().length > 0) {
      const llmRes = await chatJson({
        systemPrompt: REKOMENDASI_SYSTEM_PROMPT,
        userPrompt: cleanText,
      });

      if (llmRes.ok) {
        const validZones = validateLlmZonesPayload(llmRes.data);
        if (validZones) {
          analysis = summarizeRekomendasi(cleanText, validZones, `llm:${model}`);
        } else {
          warnSafe(
            "[rekomendasi] keluaran JSON LLM gagal validasi skema; fallback ke heuristik",
          );
        }
      }
    }

    if (!analysis) {
      const heuristicZones = parseHeuristic(cleanText);
      analysis = summarizeRekomendasi(cleanText, heuristicZones, "heuristik");
    }

    analysis.sha256 = hash;
    analysisCache.set(hash, analysis);
    if (analysisCache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = analysisCache.keys().next().value;
      if (oldestKey !== undefined) {
        analysisCache.delete(oldestKey);
      }
    }

    return analysis;
  }

  async function getStatus(): Promise<LlmStatus> {
    const day = wibDateKey(now());
    let todayRequests = 0;
    try {
      todayRequests = await usageStore.getCount(day, provider);
    } catch {
      todayRequests = 0;
    }
    return {
      enabled: isEnabled(),
      available: isEnabled() && available && now() >= rateLimitedUntil,
      provider,
      model: model || null,
      daily_limit: dailyLimit,
      today_requests: todayRequests,
      rate_limited_until:
        now() < rateLimitedUntil
          ? new Date(rateLimitedUntil).toISOString()
          : null,
    };
  }

  return {
    isEnabled,
    getStatus,
    chatJson,
    analyzeRekomendasi,
  };
}

let defaultLlmClient: LlmClient | null = null;

export function getLlmClient(): LlmClient {
  if (!defaultLlmClient) {
    defaultLlmClient = createLlmClient();
  }
  return defaultLlmClient;
}
