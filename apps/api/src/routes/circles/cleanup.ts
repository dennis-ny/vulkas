import { VOLCANO_LEVEL_LABELS, type VolcanoLevel } from "@vulkas/shared";
import { prisma } from "../../db";
import {
  createPrismaGeohazardCacheStore,
  GEOHAZARD_PURGE_AGE_MS,
  type GeohazardCacheStore,
} from "../../risk/geohazard-cache";
import type { MagmaSyncWorker, SyncActivityEvent } from "../../worker";
import {
  createPrismaCircleStateStore,
  type CircleStateStore,
} from "./state-store";
import {
  createPrismaCircleStore,
  type CircleStore,
  type CleanupJoinRequestsResult,
} from "./store";

/** Job J6 (expireJoinRequests): setiap 15 menit (Bagian 10.1). */
export const JOIN_REQUEST_CLEANUP_INTERVAL_MS = 15 * 60_000;

/** Job J5 (purgeHistory): setiap 1 jam (Bagian 10.1). */
export const HISTORY_PURGE_INTERVAL_MS = 60 * 60_000;

/** Job J8 (purgeGeohazardCache): setiap 24 jam (Bagian 10.1). */
export const GEOHAZARD_PURGE_INTERVAL_MS = 24 * 60 * 60_000;

/** Job J7 (purgeInactiveMembers): setiap 24 jam, batas tidak aktif 30 hari (Bagian 10.1). */
export const INACTIVE_MEMBER_PURGE_INTERVAL_MS = 24 * 60 * 60_000;
export const INACTIVE_MEMBER_DAYS = Math.max(
  1,
  Number(process.env.INACTIVE_MEMBER_DAYS ?? 30) || 30,
);
export const INACTIVE_MEMBER_RETENTION_MS =
  INACTIVE_MEMBER_DAYS * 24 * 60 * 60_000;

export interface JoinRequestCleanupScheduler {
  runOnce(): Promise<CleanupJoinRequestsResult>;
  start(): void;
  stop(): void;
}

export function createJoinRequestCleanupScheduler(options?: {
  store?: Pick<CircleStore, "cleanupExpiredJoinRequests">;
  intervalMs?: number;
  now?: () => number;
}): JoinRequestCleanupScheduler {
  const store = options?.store ?? createPrismaCircleStore();
  const intervalMs = Math.max(
    1_000,
    options?.intervalMs ?? JOIN_REQUEST_CLEANUP_INTERVAL_MS,
  );
  const now = options?.now ?? (() => Date.now());

  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;

  async function runOnce(): Promise<CleanupJoinRequestsResult> {
    if (running) {
      return { expiredRequests: 0, deletedSessions: 0 };
    }
    running = true;
    try {
      return await store.cleanupExpiredJoinRequests(new Date(now()));
    } finally {
      running = false;
    }
  }

  return {
    runOnce,
    start() {
      if (timer) return;
      timer = setInterval(() => {
        void runOnce().catch((err) => {
          console.warn(
            "[circle-cleanup] J6 expireJoinRequests error:",
            err instanceof Error ? err.message : String(err),
          );
        });
      }, intervalMs);
      if (typeof timer.unref === "function") {
        timer.unref();
      }
    },
    stop() {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    },
  };
}

export interface HistoryPurgeScheduler {
  runOnce(): Promise<number>;
  start(): void;
  stop(): void;
}

/**
 * Job J5 (purgeHistory): menghapus jejak `location_history` > 24 jam
 * kecuali untuk lingkar yang sedang berada dalam Mode Darurat aktif.
 */
export function createHistoryPurgeScheduler(options?: {
  stateStore?: Pick<CircleStateStore, "purgeLocationHistory">;
  intervalMs?: number;
  now?: () => number;
}): HistoryPurgeScheduler {
  const stateStore = options?.stateStore ?? createPrismaCircleStateStore();
  const intervalMs = Math.max(
    1_000,
    options?.intervalMs ?? HISTORY_PURGE_INTERVAL_MS,
  );
  const now = options?.now ?? (() => Date.now());

  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;

  async function runOnce(): Promise<number> {
    if (running) return 0;
    running = true;
    try {
      return await stateStore.purgeLocationHistory(new Date(now()));
    } finally {
      running = false;
    }
  }

  return {
    runOnce,
    start() {
      if (timer) return;
      timer = setInterval(() => {
        void runOnce().catch((err) => {
          console.warn(
            "[circle-cleanup] J5 purgeHistory error:",
            err instanceof Error ? err.message : String(err),
          );
        });
      }, intervalMs);
      if (typeof timer.unref === "function") {
        timer.unref();
      }
    },
    stop() {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    },
  };
}

export interface GeohazardPurgeScheduler {
  runOnce(): Promise<number>;
  start(): void;
  stop(): void;
}

/**
 * Job J8 (purgeGeohazardCache): menghapus entri `geohazard_cache` > 7 hari.
 */
export function createGeohazardPurgeScheduler(options?: {
  cacheStore?: Pick<GeohazardCacheStore, "purgeOlderThan">;
  intervalMs?: number;
  maxAgeMs?: number;
  now?: () => number;
}): GeohazardPurgeScheduler {
  const cacheStore = options?.cacheStore ?? createPrismaGeohazardCacheStore();
  const intervalMs = Math.max(
    1_000,
    options?.intervalMs ?? GEOHAZARD_PURGE_INTERVAL_MS,
  );
  const maxAgeMs = Math.max(
    60_000,
    options?.maxAgeMs ?? GEOHAZARD_PURGE_AGE_MS,
  );
  const now = options?.now ?? (() => Date.now());

  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;

  async function runOnce(): Promise<number> {
    if (running) return 0;
    running = true;
    try {
      const cutoff = new Date(now() - maxAgeMs);
      return await cacheStore.purgeOlderThan(cutoff);
    } finally {
      running = false;
    }
  }

  return {
    runOnce,
    start() {
      if (timer) return;
      timer = setInterval(() => {
        void runOnce().catch((err) => {
          console.warn(
            "[circle-cleanup] J8 purgeGeohazardCache error:",
            err instanceof Error ? err.message : String(err),
          );
        });
      }, intervalMs);
      if (typeof timer.unref === "function") {
        timer.unref();
      }
    },
    stop() {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    },
  };
}

export interface InactiveMemberPurgeResult {
  deletedMembers: number;
  promotedAdmins: number;
  dissolvedCircles: number;
}

export interface InactiveMemberPurgeScheduler {
  runOnce(): Promise<InactiveMemberPurgeResult>;
  start(): void;
  stop(): void;
}

/**
 * Job J7 (purgeInactiveMembers): menghapus anggota tidak aktif > 30 hari.
 * - Jika pengelola terakhir terhapus sementara masih ada anggota lain,
 *   promosikan anggota dengan `lastSeenAt` terbaru menjadi `admin`.
 * - Hapus circle yang tidak lagi memiliki anggota.
 */
export function createInactiveMemberPurgeScheduler(options?: {
  intervalMs?: number;
  retentionMs?: number;
  now?: () => number;
}): InactiveMemberPurgeScheduler {
  const intervalMs = Math.max(
    1_000,
    options?.intervalMs ?? INACTIVE_MEMBER_PURGE_INTERVAL_MS,
  );
  const retentionMs = Math.max(
    60_000,
    options?.retentionMs ?? INACTIVE_MEMBER_RETENTION_MS,
  );
  const now = options?.now ?? (() => Date.now());

  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;

  async function runOnce(): Promise<InactiveMemberPurgeResult> {
    if (running) {
      return { deletedMembers: 0, promotedAdmins: 0, dissolvedCircles: 0 };
    }
    running = true;
    try {
      const cutoff = new Date(now() - retentionMs);
      const staleMembers = await prisma.member.findMany({
        where: { lastSeenAt: { lt: cutoff } },
        select: { id: true, circleId: true },
      });
      if (staleMembers.length === 0) {
        return { deletedMembers: 0, promotedAdmins: 0, dissolvedCircles: 0 };
      }

      const affectedCircleIds = Array.from(
        new Set(staleMembers.map((m) => m.circleId)),
      );

      let deletedMembers = 0;
      let promotedAdmins = 0;
      let dissolvedCircles = 0;

      for (const circleId of affectedCircleIds) {
        await prisma.$transaction(async (tx) => {
          const del = await tx.member.deleteMany({
            where: { circleId, lastSeenAt: { lt: cutoff } },
          });
          deletedMembers += del.count;

          const remaining = await tx.member.findMany({
            where: { circleId },
            orderBy: { lastSeenAt: "desc" },
            select: { id: true, role: true },
          });

          if (remaining.length === 0) {
            await tx.circle.deleteMany({ where: { id: circleId } });
            dissolvedCircles += 1;
            return;
          }

          const hasAdmin = remaining.some((m) => m.role === "admin");
          if (!hasAdmin && remaining[0]) {
            await tx.member.update({
              where: { id: remaining[0].id },
              data: { role: "admin" },
            });
            promotedAdmins += 1;
          }
        });
      }

      return { deletedMembers, promotedAdmins, dissolvedCircles };
    } finally {
      running = false;
    }
  }

  return {
    runOnce,
    start() {
      if (timer) return;
      timer = setInterval(() => {
        void runOnce().catch((err) => {
          console.warn(
            "[circle-cleanup] J7 purgeInactiveMembers error:",
            err instanceof Error ? err.message : String(err),
          );
        });
      }, intervalMs);
      if (typeof timer.unref === "function") {
        timer.unref();
      }
    },
    stop() {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    },
  };
}

function formatWibShort(date: Date): string {
  try {
    return `${new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
      hour12: false,
    }).format(date)} WIB`;
  } catch {
    return date.toISOString();
  }
}

export interface AttachCircleEmergencyListenerOptions {
  stateStore?: Pick<CircleStateStore, "triggerCircleEmergencyMode">;
  getVolcanoCoords?: (
    volcanoCode: string,
  ) => Promise<{ lat: number; lng: number } | null>;
  logger?: { info(msg: string): void; warn(msg: string): void };
}

/**
 * Menghubungkan event `MagmaSyncWorker` (`volcano_status_escalated`, `new_ven`, `alert_vona`)
 * ke `triggerCircleEmergencyMode` agar Mode Darurat Lingkar Keluarga aktif otomatis
 * bagi lingkar di radius terdampak (Bagian 10.3).
 */
export function attachCircleEmergencyListener(
  worker: Pick<MagmaSyncWorker, "onEvent">,
  options: AttachCircleEmergencyListenerOptions = {},
): () => void {
  const stateStore = options.stateStore ?? createPrismaCircleStateStore();
  const getVolcanoCoords =
    options.getVolcanoCoords ??
    (async (volcanoCode: string) => {
      const v = await prisma.volcano.findUnique({
        where: { code: volcanoCode },
        select: { lat: true, lng: true },
      });
      return v ? { lat: v.lat, lng: v.lng } : null;
    });
  const logger = options.logger ?? {
    info: (m) => console.info(m),
    warn: (m) => console.warn(m),
  };

  return worker.onEvent(async (event: SyncActivityEvent) => {
    try {
      if (event.type === "volcano_status_lowered") return;
      let reason: string;
      if (event.type === "volcano_status_escalated") {
        const levelKey = Math.min(4, Math.max(1, event.newLevel)) as VolcanoLevel;
        reason = `Status naik ke ${VOLCANO_LEVEL_LABELS[levelKey]}`;
      } else if (event.type === "new_ven") {
        reason = `Informasi Letusan ${formatWibShort(event.publishedAt)}`;
      } else {
        reason = `VONA ${event.aviationColor} ${formatWibShort(event.issuedAt)}`;
      }

      const coords = await getVolcanoCoords(event.volcanoCode);
      if (!coords) {
        logger.warn(
          `[circle-emergency] Koordinat gunung ${event.volcanoCode} tidak ditemukan; lewati pemicu Mode Darurat`,
        );
        return;
      }

      const { affectedCircleIds } =
        await stateStore.triggerCircleEmergencyMode({
          volcanoCode: event.volcanoCode,
          volcanoLat: coords.lat,
          volcanoLng: coords.lng,
          reason,
          now: event.detectedAt,
        });

      if (affectedCircleIds.length > 0) {
        logger.info(
          `[circle-emergency] Mode Darurat aktif untuk ${affectedCircleIds.length} lingkar (G. ${event.volcanoCode}: ${reason})`,
        );
      }
    } catch (err) {
      logger.warn(
        `[circle-emergency] Gagal memicu Mode Darurat untuk ${event.volcanoCode}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  });
}
