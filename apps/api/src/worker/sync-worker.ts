import {
  OFFICIAL_ATTRIBUTION,
  type DataMode,
  type SourcesMetadata,
} from "@vulkas/shared";
import type { LlmClient } from "../llm";
import { getMagmaClient, type MagmaClient } from "../magma";
import {
  formatStatusSince,
  loadPostmanEndpointList,
  mapEarthquakeToRecommendation,
  mapGroundMovementToRecommendation,
  mapVarToRecommendation,
  mapVenToRecommendation,
  mapVolcanoItem,
  type RawRecord,
} from "./mappers";
import {
  createPrismaSyncStorage,
  type ProposalProcessSummary,
  type PurgeRetentionSummary,
  type RefreshCurrentSummary,
  type SyncJobName,
  type SyncStateRecord,
  type SyncStorage,
} from "./storage";

export const SYNC_INTERVALS_MS: Readonly<Record<SyncJobName, number>> = {
  volcano_list: 15 * 60_000, // 15 menit
  var: 60 * 60_000, // 60 menit
  ven: 10 * 60_000, // 10 menit
  vona: 10 * 60_000, // 10 menit
  ground_movement: 30 * 60_000, // 30 menit
  earthquake: 10 * 60_000, // 10 menit
};

export const PIC_INTERVALS_MS = {
  process_proposals: 60_000, // J6: 1 menit
  refresh_current: 60 * 60_000, // J7: 60 menit
  purge: 24 * 60 * 60_000, // J8: 24 jam
} as const;

export const DEFAULT_MIN_CALL_DELAY_MS = 3_500;
export const DEFAULT_STALE_FAIL_THRESHOLD = 2;

export type SyncActivityEvent =
  | {
      type: "volcano_status_escalated";
      volcanoCode: string;
      volcanoName: string;
      previousLevel: number;
      newLevel: number;
      isLevelIV: boolean;
      detectedAt: Date;
    }
  | {
      type: "volcano_status_lowered";
      volcanoCode: string;
      previousLevel?: number;
      newLevel?: number;
      detectedAt: Date;
    }
  | {
      type: "new_ven";
      venId: string;
      volcanoCode: string;
      publishedAt: Date;
      detectedAt: Date;
    }
  | {
      type: "alert_vona";
      vonaUuid: string;
      volcanoCode: string;
      aviationColor: "ORANGE" | "RED";
      issuedAt: Date;
      detectedAt: Date;
    };

export type SyncEventListener = (
  event: SyncActivityEvent,
) => void | Promise<void>;

export interface SyncDataProvider {
  fetchVolcanoList(): Promise<RawRecord[]>;
  fetchVarAll(): Promise<RawRecord[]>;
  fetchVenPage1(): Promise<RawRecord[]>;
  fetchVonaPage1(): Promise<RawRecord[]>;
  fetchGroundMovement(): Promise<RawRecord[]>;
  fetchEarthquake(): Promise<RawRecord[]>;
}

export type RecommendationExtractor = (
  text: string,
) => Promise<{
  extracted: Record<string, unknown> | null;
  status: "ok" | "heuristic" | "failed";
}>;

export interface SyncJobResult {
  job: SyncJobName;
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  processed: number;
  eventsEmitted: number;
  error?: string;
}

export interface SyncWorkerLogger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface SyncWorkerOptions {
  storage?: SyncStorage;
  provider?: SyncDataProvider;
  extractor?: RecommendationExtractor;
  llmClient?: LlmClient | null;
  minCallDelayMs?: number;
  staleFailThreshold?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  logger?: SyncWorkerLogger;
  dataMode?: DataMode;
}

export interface MagmaSyncWorker {
  onEvent(listener: SyncEventListener): () => void;
  syncVolcanoes(): Promise<SyncJobResult>;
  syncVAR(): Promise<SyncJobResult>;
  syncVEN(): Promise<SyncJobResult>;
  syncVONA(): Promise<SyncJobResult>;
  syncGroundMovement(): Promise<SyncJobResult>;
  syncEarthquake(): Promise<SyncJobResult>;
  processProposals(): Promise<ProposalProcessSummary>;
  refreshCurrentFlags(): Promise<RefreshCurrentSummary>;
  purgeRetention(): Promise<PurgeRetentionSummary>;
  runJob(job: SyncJobName): Promise<SyncJobResult>;
  seedIfEmpty(): Promise<{ seeded: boolean; results: SyncJobResult[] }>;
  getStaleSources(): Promise<SyncJobName[]>;
  buildSources(modeOverride?: DataMode): Promise<SourcesMetadata>;
  start(): Promise<void>;
  stop(): void;
}

const defaultLogger: SyncWorkerLogger = {
  info: (m) => console.info(m),
  warn: (m) => console.warn(m),
  error: (m) => console.error(m),
};

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createPostmanSyncDataProvider(
  customSnapshotPath?: string,
): SyncDataProvider {
  return {
    async fetchVolcanoList() {
      return loadPostmanEndpointList("/api/v2/volcano/list", customSnapshotPath);
    },
    async fetchVarAll() {
      return loadPostmanEndpointList("/api/v2/volcano/var", customSnapshotPath);
    },
    async fetchVenPage1() {
      return loadPostmanEndpointList("/api/v2/volcano/ven", customSnapshotPath);
    },
    async fetchVonaPage1() {
      return loadPostmanEndpointList("/api/v2/volcano/vona", customSnapshotPath);
    },
    async fetchGroundMovement() {
      return loadPostmanEndpointList(
        "/api/v2/ground-movement",
        customSnapshotPath,
      );
    },
    async fetchEarthquake() {
      return loadPostmanEndpointList(
        "/api/v2/earthquake-tsunami",
        customSnapshotPath,
      );
    },
  };
}

export interface LiveMagmaSyncDataProviderOptions {
  magmaClient?: Pick<MagmaClient, "apiV2" | "getConfigStatus">;
  fallbackProvider?: SyncDataProvider;
  logger?: SyncWorkerLogger;
}

function extractRecordsFromApiResponse(payload: unknown): RawRecord[] {
  if (Array.isArray(payload)) {
    return payload.filter(
      (x): x is RawRecord =>
        typeof x === "object" && x !== null && !Array.isArray(x),
    );
  }
  if (typeof payload === "object" && payload !== null) {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.data)) {
      return obj.data.filter(
        (x): x is RawRecord =>
          typeof x === "object" && x !== null && !Array.isArray(x),
      );
    }
    if (
      typeof obj.data === "object" &&
      obj.data !== null &&
      Array.isArray((obj.data as Record<string, unknown>).data)
    ) {
      return ((obj.data as Record<string, unknown>).data as unknown[]).filter(
        (x): x is RawRecord =>
          typeof x === "object" && x !== null && !Array.isArray(x),
      );
    }
  }
  return [];
}

/**
 * Provider sinkronisasi MAGMA live:
 * - Memakai `magmaClient.apiV2(...)` ke endpoint resmi PVMBG bila kredensial (`MAGMA_APP_ID` + `MAGMA_SECRET_KEY`) tersedia.
 * - Otomatis fallback ke snapshot Postman lokal bila kredensial belum dikonfigurasi (mode dev lokal).
 */
export function createLiveMagmaSyncDataProvider(
  options: LiveMagmaSyncDataProviderOptions = {},
): SyncDataProvider {
  const client = options.magmaClient ?? getMagmaClient();
  const fallback = options.fallbackProvider ?? createPostmanSyncDataProvider();

  async function fetchLiveOrFallback(
    pathname: string,
    fallbackFn: () => Promise<RawRecord[]>,
  ): Promise<RawRecord[]> {
    if (!client.getConfigStatus().hasCredentials) {
      return fallbackFn();
    }
    const payload = await client.apiV2<unknown>(pathname);
    return extractRecordsFromApiResponse(payload);
  }

  return {
    fetchVolcanoList() {
      return fetchLiveOrFallback("/api/v2/volcano/list", () =>
        fallback.fetchVolcanoList(),
      );
    },
    fetchVarAll() {
      return fetchLiveOrFallback("/api/v2/volcano/var", () =>
        fallback.fetchVarAll(),
      );
    },
    fetchVenPage1() {
      return fetchLiveOrFallback("/api/v2/volcano/ven", () =>
        fallback.fetchVenPage1(),
      );
    },
    fetchVonaPage1() {
      return fetchLiveOrFallback("/api/v2/volcano/vona", () =>
        fallback.fetchVonaPage1(),
      );
    },
    fetchGroundMovement() {
      return fetchLiveOrFallback("/api/v2/ground-movement", () =>
        fallback.fetchGroundMovement(),
      );
    },
    fetchEarthquake() {
      return fetchLiveOrFallback("/api/v2/earthquake-tsunami", () =>
        fallback.fetchEarthquake(),
      );
    },
  };
}

function sanitizeErrorMessage(err: unknown): string {
  const raw =
    err instanceof Error ? err.message : typeof err === "string" ? err : "Unknown sync error";
  return raw
    .replace(/(secret_key=)[^&\s"']+/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)[^\s"',]+/gi, "$1[REDACTED]")
    .slice(0, 300);
}

function extractRetryAfterMs(err: unknown): number | null {
  if (typeof err === "object" && err !== null && "retryAfterMs" in err) {
    const val = (err as { retryAfterMs?: unknown }).retryAfterMs;
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      return val;
    }
  }
  return null;
}

export function createMagmaSyncWorker(
  options: SyncWorkerOptions = {},
): MagmaSyncWorker {
  const storage = options.storage ?? createPrismaSyncStorage();
  const logger = options.logger ?? defaultLogger;
  const provider =
    options.provider ?? createLiveMagmaSyncDataProvider({ logger });
  const extractor = options.extractor;
  const llmClient = options.llmClient;
  const minCallDelayMs = Math.max(
    0,
    options.minCallDelayMs ?? DEFAULT_MIN_CALL_DELAY_MS,
  );
  const staleFailThreshold =
    options.staleFailThreshold ?? DEFAULT_STALE_FAIL_THRESHOLD;
  const now = options.now ?? (() => Date.now());
  const sleep = options.sleep ?? defaultSleep;
  const defaultDataMode: DataMode =
    options.dataMode ??
    (process.env.MAGMA_APP_ID?.trim() && process.env.MAGMA_SECRET_KEY?.trim()
      ? "LIVE API"
      : "SNAPSHOT LOKAL");

  const runningJobs = new Set<SyncJobName>();
  let runningProposals = false;
  let runningRefreshCurrent = false;
  let runningPurge = false;
  const listeners = new Set<SyncEventListener>();
  const timers: ReturnType<typeof setInterval>[] = [];

  // Serialized pacing gate untuk menjamin jeda minimal 3–5 detik antar panggilan MAGMA
  let pacingChain: Promise<void> = Promise.resolve();
  let lastMagmaCallAt = 0;

  async function paceMagmaCall<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const prev = pacingChain;
    pacingChain = new Promise<void>((resolve) => {
      release = resolve;
    });

    await prev;
    try {
      if (minCallDelayMs > 0 && lastMagmaCallAt > 0) {
        const elapsed = now() - lastMagmaCallAt;
        if (elapsed < minCallDelayMs) {
          await sleep(minCallDelayMs - elapsed);
        }
      }
      lastMagmaCallAt = now();
      return await fn();
    } finally {
      release();
    }
  }

  async function emitEvent(event: SyncActivityEvent): Promise<void> {
    for (const listener of listeners) {
      try {
        await listener(event);
      } catch (err) {
        logger.error(
          `[worker] error pada event listener (${event.type}): ${sanitizeErrorMessage(err)}`,
        );
      }
    }
  }

  async function executeWithMutex(
    job: SyncJobName,
    handler: (attemptDate: Date) => Promise<{ processed: number; eventsEmitted: number }>,
  ): Promise<SyncJobResult> {
    if (runningJobs.has(job)) {
      return {
        job,
        ok: true,
        skipped: true,
        reason: "LOCKED",
        processed: 0,
        eventsEmitted: 0,
      };
    }

    // Kunci mutex secara sinkron SEBELUM await pertama agar panggilan paralel langsung tertahan
    runningJobs.add(job);
    const attemptMs = now();
    const attemptDate = new Date(attemptMs);
    let existingState: SyncStateRecord | null = null;

    try {
      existingState = await storage.getSyncState(job);
      if (
        existingState?.notBefore &&
        attemptMs < existingState.notBefore.getTime()
      ) {
        return {
          job,
          ok: true,
          skipped: true,
          reason: "NOT_BEFORE",
          processed: 0,
          eventsEmitted: 0,
        };
      }

      const { processed, eventsEmitted } = await handler(attemptDate);

      const successState: SyncStateRecord = {
        job,
        lastAttemptAt: attemptDate,
        lastSuccessAt: new Date(now()),
        consecutiveFails: 0,
        lastError: null,
        notBefore: null,
      };
      await storage.saveSyncState(successState);

      return {
        job,
        ok: true,
        processed,
        eventsEmitted,
      };
    } catch (err) {
      const errorMsg = sanitizeErrorMessage(err);
      const retryMs = extractRetryAfterMs(err);
      const nextFails = (existingState?.consecutiveFails ?? 0) + 1;

      const failedState: SyncStateRecord = {
        job,
        lastAttemptAt: attemptDate,
        lastSuccessAt: existingState?.lastSuccessAt ?? null,
        consecutiveFails: nextFails,
        lastError: errorMsg,
        notBefore: retryMs ? new Date(now() + retryMs) : null,
      };
      await storage.saveSyncState(failedState);
      logger.warn(
        `[worker] job ${job} gagal (${nextFails}x berturut-turut): ${errorMsg}`,
      );

      return {
        job,
        ok: false,
        processed: 0,
        eventsEmitted: 0,
        error: errorMsg,
      };
    } finally {
      runningJobs.delete(job);
    }
  }

  async function syncVolcanoes(): Promise<SyncJobResult> {
    return executeWithMutex("volcano_list", async (fetchedAt) => {
      const rawItems = await paceMagmaCall(() => provider.fetchVolcanoList());
      if (!Array.isArray(rawItems) || rawItems.length === 0) {
        throw new Error("Respons volcano/list kosong; cache lama dipertahankan");
      }

      const previousLevels = await storage.getVolcanoLevels();
      const hadExistingData = previousLevels.size > 0;
      let processed = 0;
      let eventsEmitted = 0;

      for (const raw of rawItems) {
        const mapped = mapVolcanoItem(raw, fetchedAt);
        if (!mapped) continue;

        const prevLevel = previousLevels.get(mapped.code);
        await storage.upsertVolcano(mapped);
        if (mapped.statusSince) {
          await storage.updateVarOfficialStatusSince?.(
            mapped.code,
            formatStatusSince(mapped.statusSince),
          );
        }
        processed += 1;

        if (
          hadExistingData &&
          prevLevel !== undefined &&
          mapped.statusLevel !== prevLevel
        ) {
          if (mapped.statusLevel < prevLevel) {
            await emitEvent({
              type: "volcano_status_lowered",
              volcanoCode: mapped.code,
              previousLevel: prevLevel,
              newLevel: mapped.statusLevel,
              detectedAt: new Date(now()),
            });
            eventsEmitted += 1;
            continue;
          }
          await emitEvent({
            type: "volcano_status_escalated",
            volcanoCode: mapped.code,
            volcanoName: mapped.name,
            previousLevel: prevLevel,
            newLevel: mapped.statusLevel,
            isLevelIV: mapped.statusLevel === 4,
            detectedAt: new Date(now()),
          });
          eventsEmitted += 1;
        }
      }

      return { processed, eventsEmitted };
    });
  }

  async function syncVAR(): Promise<SyncJobResult> {
    return executeWithMutex("var", async (fetchedAt) => {
      const rawItems = await paceMagmaCall(() => provider.fetchVarAll());
      if (!Array.isArray(rawItems) || rawItems.length === 0) {
        throw new Error("Respons volcano/var kosong; cache lama dipertahankan");
      }

      let processed = 0;
      for (const raw of rawItems) {
        const mapped = mapVarToRecommendation(raw, fetchedAt);
        if (!mapped) continue;

        const prevRef = await storage.getVolcanoRecommendationRef(
          mapped.volcanoCode,
          "VAR",
        );

        let extracted: Record<string, unknown> | null = null;
        let extractionStatus: "pending" | "ok" | "heuristic" | "failed" =
          "pending";

        if (extractor && prevRef !== mapped.sourceRef) {
          const ex = await extractor(mapped.recommendationText);
          extracted = ex.extracted;
          extractionStatus = ex.status;
        }

        await storage.upsertVolcanoRecommendation({
          volcanoCode: mapped.volcanoCode,
          source: "VAR",
          sourceRef: mapped.sourceRef,
          publishedAt: mapped.publishedAt,
          recommendation: mapped.recommendationText,
          extracted,
          extractionStatus,
          fetchedAt,
        });

        const statusSince = await storage.getVolcanoStatusSince?.(
          mapped.volcanoCode,
        );
        if (statusSince && !mapped.recommendation.officialStatusSince) {
          mapped.recommendation.officialStatusSince = statusSince;
        }

        await storage.upsertRecommendation(mapped.recommendation);
        await storage.applyRecommendationChangeRule?.(
          mapped.recommendation.id,
          mapped.recommendation.contentHash,
          fetchedAt,
        );
        processed += 1;
      }

      return { processed, eventsEmitted: 0 };
    });
  }

  async function syncVEN(): Promise<SyncJobResult> {
    return executeWithMutex("ven", async (fetchedAt) => {
      const rawItems = await paceMagmaCall(() => provider.fetchVenPage1());
      if (!Array.isArray(rawItems)) {
        throw new Error("Respons volcano/ven tidak valid");
      }

      let processed = 0;
      let eventsEmitted = 0;

      for (const raw of rawItems) {
        const mapped = mapVenToRecommendation(raw, fetchedAt);
        if (!mapped) continue;

        const alreadySeen = await storage.hasSeenEvent("VEN", mapped.id);
        await storage.upsertRecommendation(mapped.recommendation);
        await storage.applyRecommendationChangeRule?.(
          mapped.recommendation.id,
          mapped.recommendation.contentHash,
          fetchedAt,
        );
        processed += 1;

        if (!alreadySeen) {
          await storage.markEventSeen("VEN", mapped.id, fetchedAt);

          let extracted: Record<string, unknown> | null = null;
          let extractionStatus: "pending" | "ok" | "heuristic" | "failed" =
            "pending";
          if (extractor && mapped.recommendationText) {
            const ex = await extractor(mapped.recommendationText);
            extracted = ex.extracted;
            extractionStatus = ex.status;
          }

          await storage.upsertVolcanoRecommendation({
            volcanoCode: mapped.volcanoCode,
            source: "VEN",
            sourceRef: mapped.id,
            publishedAt: mapped.publishedAt,
            recommendation: mapped.recommendationText,
            extracted,
            extractionStatus,
            fetchedAt,
          });

          await emitEvent({
            type: "new_ven",
            venId: mapped.id,
            volcanoCode: mapped.volcanoCode,
            publishedAt: mapped.publishedAt,
            detectedAt: new Date(now()),
          });
          eventsEmitted += 1;
        }
      }

      return { processed, eventsEmitted };
    });
  }

  async function syncVONA(): Promise<SyncJobResult> {
    return executeWithMutex("vona", async (fetchedAt) => {
      const rawItems = await paceMagmaCall(() => provider.fetchVonaPage1());
      if (!Array.isArray(rawItems)) {
        throw new Error("Respons volcano/vona tidak valid");
      }

      let processed = 0;
      let eventsEmitted = 0;

      for (const raw of rawItems) {
        const uuid =
          typeof raw.uuid === "string" ? raw.uuid.trim() : "";
        const codeId =
          typeof raw.code_id === "string"
            ? raw.code_id.trim().toUpperCase()
            : "";
        const cuCode =
          typeof raw.cu_code === "string"
            ? raw.cu_code.trim().toUpperCase()
            : "";

        if (!uuid || !codeId) continue;
        processed += 1;

        if (cuCode !== "ORANGE" && cuCode !== "RED") {
          continue;
        }

        const alreadySeen = await storage.hasSeenEvent("VONA", uuid);
        if (!alreadySeen) {
          await storage.markEventSeen("VONA", uuid, fetchedAt);
          const issuedAt =
            typeof raw.issued_utc === "string" &&
            !Number.isNaN(Date.parse(raw.issued_utc))
              ? new Date(raw.issued_utc)
              : fetchedAt;

          await emitEvent({
            type: "alert_vona",
            vonaUuid: uuid,
            volcanoCode: codeId,
            aviationColor: cuCode,
            issuedAt,
            detectedAt: new Date(now()),
          });
          eventsEmitted += 1;
        }
      }

      return { processed, eventsEmitted };
    });
  }

  async function syncGroundMovement(): Promise<SyncJobResult> {
    return executeWithMutex("ground_movement", async (fetchedAt) => {
      const rawItems = await paceMagmaCall(() =>
        provider.fetchGroundMovement(),
      );
      if (!Array.isArray(rawItems)) {
        throw new Error("Respons ground-movement tidak valid");
      }

      let processed = 0;
      for (const raw of rawItems) {
        const mapped = mapGroundMovementToRecommendation(raw, fetchedAt);
        if (!mapped) continue;
        await storage.upsertRecommendation(mapped);
        await storage.applyRecommendationChangeRule?.(
          mapped.id,
          mapped.contentHash,
          fetchedAt,
        );
        processed += 1;
      }

      return { processed, eventsEmitted: 0 };
    });
  }

  async function syncEarthquake(): Promise<SyncJobResult> {
    return executeWithMutex("earthquake", async (fetchedAt) => {
      const rawItems = await paceMagmaCall(() => provider.fetchEarthquake());
      if (!Array.isArray(rawItems)) {
        throw new Error("Respons earthquake-tsunami tidak valid");
      }

      let processed = 0;
      for (const raw of rawItems) {
        const mapped = mapEarthquakeToRecommendation(raw, fetchedAt);
        if (!mapped) continue;
        await storage.upsertRecommendation(mapped);
        await storage.applyRecommendationChangeRule?.(
          mapped.id,
          mapped.contentHash,
          fetchedAt,
        );
        processed += 1;
      }

      return { processed, eventsEmitted: 0 };
    });
  }

  async function processProposals(): Promise<ProposalProcessSummary> {
    if (runningProposals || !storage.processProposalQueue) {
      return { queuedBackfill: 0, processed: 0, proposed: 0, skipped: 0 };
    }
    runningProposals = true;
    try {
      return await storage.processProposalQueue({
        limit: 30,
        llmClient,
        nowDate: new Date(now()),
      });
    } catch (err) {
      logger.warn(
        `[worker] job processProposals gagal: ${sanitizeErrorMessage(err)}`,
      );
      return { queuedBackfill: 0, processed: 0, proposed: 0, skipped: 0 };
    } finally {
      runningProposals = false;
    }
  }

  async function refreshCurrentFlags(): Promise<RefreshCurrentSummary> {
    if (runningRefreshCurrent || !storage.refreshCurrentFlags) {
      return { activated: 0, archived: 0 };
    }
    runningRefreshCurrent = true;
    try {
      return await storage.refreshCurrentFlags(new Date(now()));
    } catch (err) {
      logger.warn(
        `[worker] job refreshCurrentFlags gagal: ${sanitizeErrorMessage(err)}`,
      );
      return { activated: 0, archived: 0 };
    } finally {
      runningRefreshCurrent = false;
    }
  }

  async function purgeRetention(): Promise<PurgeRetentionSummary> {
    if (runningPurge || !storage.purgeRetention) {
      return { sessions: 0, recommendations: 0, auditLogs: 0, llmUsage: 0 };
    }
    runningPurge = true;
    try {
      return await storage.purgeRetention(new Date(now()));
    } catch (err) {
      logger.warn(
        `[worker] job purgeRetention gagal: ${sanitizeErrorMessage(err)}`,
      );
      return { sessions: 0, recommendations: 0, auditLogs: 0, llmUsage: 0 };
    } finally {
      runningPurge = false;
    }
  }

  async function runJob(job: SyncJobName): Promise<SyncJobResult> {
    switch (job) {
      case "volcano_list":
        return syncVolcanoes();
      case "var":
        return syncVAR();
      case "ven":
        return syncVEN();
      case "vona":
        return syncVONA();
      case "ground_movement":
        return syncGroundMovement();
      case "earthquake":
        return syncEarthquake();
    }
  }

  async function seedIfEmpty(): Promise<{
    seeded: boolean;
    results: SyncJobResult[];
  }> {
    const count = await storage.countVolcanoes();
    if (count > 0) {
      return { seeded: false, results: [] };
    }
    const r1 = await syncVolcanoes();
    const r2 = await syncVAR();
    return { seeded: true, results: [r1, r2] };
  }

  async function getStaleSources(): Promise<SyncJobName[]> {
    const states = await storage.listSyncStates();
    return states
      .filter((s) => s.consecutiveFails >= staleFailThreshold)
      .map((s) => s.job)
      .sort();
  }

  async function buildSources(
    modeOverride?: DataMode,
  ): Promise<SourcesMetadata> {
    const states = await storage.listSyncStates();
    const staleSources = states
      .filter((s) => s.consecutiveFails >= staleFailThreshold)
      .map((s) => s.job)
      .sort();

    let latestSuccessMs = 0;
    for (const s of states) {
      const ts = s.lastSuccessAt?.getTime() ?? 0;
      if (ts > latestSuccessMs) {
        latestSuccessMs = ts;
      }
    }

    return {
      provider: OFFICIAL_ATTRIBUTION.provider,
      mode: modeOverride ?? defaultDataMode,
      updated_at: new Date(latestSuccessMs || now()).toISOString(),
      stale: staleSources.length > 0,
      stale_sources: staleSources,
      disclaimer: OFFICIAL_ATTRIBUTION.disclaimer,
    };
  }

  function onEvent(listener: SyncEventListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  async function start(): Promise<void> {
    stop();
    const seed = await seedIfEmpty();

    const jobs: SyncJobName[] = [
      "volcano_list",
      "var",
      "ven",
      "vona",
      "ground_movement",
      "earthquake",
    ];
    if (!seed.seeded) {
      // Jalankan 1 siklus sinkronisasi awal secara berurutan (patuh pacing >= 3,5 dtk)
      // agar data live terbaru langsung masuk saat server baru deploy/restart.
      for (const job of jobs) {
        await runJob(job);
      }
    }
    await processProposals();
    for (const job of jobs) {
      const handle = setInterval(() => {
        void runJob(job);
      }, SYNC_INTERVALS_MS[job]);
      if (typeof handle.unref === "function") {
        handle.unref();
      }
      timers.push(handle);
    }

    const maintenanceJobs: Array<[() => Promise<unknown>, number]> = [
      [processProposals, PIC_INTERVALS_MS.process_proposals],
      [refreshCurrentFlags, PIC_INTERVALS_MS.refresh_current],
      [purgeRetention, PIC_INTERVALS_MS.purge],
    ];
    for (const [fn, intervalMs] of maintenanceJobs) {
      const handle = setInterval(() => {
        void fn();
      }, intervalMs);
      if (typeof handle.unref === "function") {
        handle.unref();
      }
      timers.push(handle);
    }
  }

  function stop(): void {
    while (timers.length > 0) {
      const t = timers.pop();
      if (t) clearInterval(t);
    }
  }

  return {
    onEvent,
    syncVolcanoes,
    syncVAR,
    syncVEN,
    syncVONA,
    syncGroundMovement,
    syncEarthquake,
    processProposals,
    refreshCurrentFlags,
    purgeRetention,
    runJob,
    seedIfEmpty,
    getStaleSources,
    buildSources,
    start,
    stop,
  };
}
