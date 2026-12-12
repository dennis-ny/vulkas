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
        void runOnce();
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
        void runOnce();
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
