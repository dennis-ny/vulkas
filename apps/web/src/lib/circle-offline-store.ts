import { type DBSchema, type IDBPDatabase, openDB } from "idb";
import type {
  CircleCheckinPayload,
  CircleStateResponse,
} from "./circle-api";

export const CIRCLE_OFFLINE_DB_NAME = "vulkas-circle-offline";
export const CIRCLE_OFFLINE_DB_VERSION = 1;
export const LATEST_SNAPSHOT_KEY = "latest";
export const LATEST_LOCATION_OUTBOX_KEY = "latest-location";

export interface CircleOfflineSnapshot {
  key: typeof LATEST_SNAPSHOT_KEY;
  state: CircleStateResponse;
  saved_at: string;
}

export type CircleOutboxItem =
  | {
      id: typeof LATEST_LOCATION_OUTBOX_KEY;
      kind: "location";
      recorded_at: string;
      payload: {
        lat: number;
        lng: number;
        accuracy_m?: number;
        recorded_at: string;
      };
    }
  | {
      id: string;
      kind: "checkin";
      recorded_at: string;
      payload: CircleCheckinPayload;
    }
  | {
      id: string;
      kind: "safety_status";
      recorded_at: string;
      payload: {
        member_id: string;
        status: "safe" | "evacuating" | "need_help";
      };
    };

interface CircleOfflineDbSchema extends DBSchema {
  snapshot: {
    key: string;
    value: CircleOfflineSnapshot;
  };
  outbox: {
    key: string;
    value: CircleOutboxItem;
  };
}

export interface CircleOfflineStorageAdapter {
  saveSnapshot(state: CircleStateResponse, savedAt?: string): Promise<CircleOfflineSnapshot>;
  loadSnapshot(): Promise<CircleOfflineSnapshot | null>;
  enqueueLocation(payload: {
    lat: number;
    lng: number;
    accuracy_m?: number;
    recorded_at?: string;
  }): Promise<CircleOutboxItem>;
  enqueueCheckin(
    payload: CircleCheckinPayload,
    recordedAt?: string,
  ): Promise<CircleOutboxItem>;
  enqueueSafetyStatus(
    payload: { member_id: string; status: "safe" | "evacuating" | "need_help" },
    recordedAt?: string,
  ): Promise<CircleOutboxItem>;
  listOutbox(): Promise<CircleOutboxItem[]>;
  removeOutboxItem(id: string): Promise<void>;
  clearAll(): Promise<void>;
}

function makeOutboxId(prefix: "checkin" | "safety"): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function sortOutboxChronologically(items: CircleOutboxItem[]): CircleOutboxItem[] {
  return [...items].sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
}

/**
 * Adapter in-memory (fallback bila IndexedDB tidak tersedia & dipakai untuk unit test).
 */
export function createMemoryCircleOfflineStore(): CircleOfflineStorageAdapter {
  let snapshot: CircleOfflineSnapshot | null = null;
  const outbox = new Map<string, CircleOutboxItem>();

  return {
    async saveSnapshot(state, savedAt = new Date().toISOString()) {
      snapshot = { key: LATEST_SNAPSHOT_KEY, state, saved_at: savedAt };
      return snapshot;
    },
    async loadSnapshot() {
      return snapshot;
    },
    async enqueueLocation(payload) {
      const recorded_at = payload.recorded_at ?? new Date().toISOString();
      const item: CircleOutboxItem = {
        id: LATEST_LOCATION_OUTBOX_KEY,
        kind: "location",
        recorded_at,
        payload: {
          lat: payload.lat,
          lng: payload.lng,
          accuracy_m: payload.accuracy_m,
          recorded_at,
        },
      };
      // Selalu menimpa sehingga hanya 1 lokasi GPS terbaru yang tersimpan
      outbox.set(LATEST_LOCATION_OUTBOX_KEY, item);
      return item;
    },
    async enqueueCheckin(payload, recordedAt = new Date().toISOString()) {
      const item: CircleOutboxItem = {
        id: makeOutboxId("checkin"),
        kind: "checkin",
        recorded_at: recordedAt,
        payload,
      };
      outbox.set(item.id, item);
      return item;
    },
    async enqueueSafetyStatus(payload, recordedAt = new Date().toISOString()) {
      const item: CircleOutboxItem = {
        id: makeOutboxId("safety"),
        kind: "safety_status",
        recorded_at: recordedAt,
        payload,
      };
      outbox.set(item.id, item);
      return item;
    },
    async listOutbox() {
      return sortOutboxChronologically(Array.from(outbox.values()));
    },
    async removeOutboxItem(id) {
      outbox.delete(id);
    },
    async clearAll() {
      snapshot = null;
      outbox.clear();
    },
  };
}

let dbPromise: Promise<IDBPDatabase<CircleOfflineDbSchema>> | null = null;

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

function getCircleOfflineDb(): Promise<IDBPDatabase<CircleOfflineDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<CircleOfflineDbSchema>(
      CIRCLE_OFFLINE_DB_NAME,
      CIRCLE_OFFLINE_DB_VERSION,
      {
        upgrade(db) {
          if (!db.objectStoreNames.contains("snapshot")) {
            db.createObjectStore("snapshot", { keyPath: "key" });
          }
          if (!db.objectStoreNames.contains("outbox")) {
            db.createObjectStore("outbox", { keyPath: "id" });
          }
        },
      },
    );
  }
  return dbPromise;
}

const memoryFallback = createMemoryCircleOfflineStore();

export const circleOfflineStore: CircleOfflineStorageAdapter = {
  async saveSnapshot(state, savedAt = new Date().toISOString()) {
    if (!isIndexedDbAvailable()) {
      return memoryFallback.saveSnapshot(state, savedAt);
    }
    const record: CircleOfflineSnapshot = {
      key: LATEST_SNAPSHOT_KEY,
      state,
      saved_at: savedAt,
    };
    const db = await getCircleOfflineDb();
    await db.put("snapshot", record);
    return record;
  },

  async loadSnapshot() {
    if (!isIndexedDbAvailable()) {
      return memoryFallback.loadSnapshot();
    }
    const db = await getCircleOfflineDb();
    return (await db.get("snapshot", LATEST_SNAPSHOT_KEY)) ?? null;
  },

  async enqueueLocation(payload) {
    if (!isIndexedDbAvailable()) {
      return memoryFallback.enqueueLocation(payload);
    }
    const recorded_at = payload.recorded_at ?? new Date().toISOString();
    const item: CircleOutboxItem = {
      id: LATEST_LOCATION_OUTBOX_KEY,
      kind: "location",
      recorded_at,
      payload: {
        lat: payload.lat,
        lng: payload.lng,
        accuracy_m: payload.accuracy_m,
        recorded_at,
      },
    };
    const db = await getCircleOfflineDb();
    await db.put("outbox", item);
    return item;
  },

  async enqueueCheckin(payload, recordedAt = new Date().toISOString()) {
    if (!isIndexedDbAvailable()) {
      return memoryFallback.enqueueCheckin(payload, recordedAt);
    }
    const item: CircleOutboxItem = {
      id: makeOutboxId("checkin"),
      kind: "checkin",
      recorded_at: recordedAt,
      payload,
    };
    const db = await getCircleOfflineDb();
    await db.put("outbox", item);
    return item;
  },

  async enqueueSafetyStatus(payload, recordedAt = new Date().toISOString()) {
    if (!isIndexedDbAvailable()) {
      return memoryFallback.enqueueSafetyStatus(payload, recordedAt);
    }
    const item: CircleOutboxItem = {
      id: makeOutboxId("safety"),
      kind: "safety_status",
      recorded_at: recordedAt,
      payload,
    };
    const db = await getCircleOfflineDb();
    await db.put("outbox", item);
    return item;
  },

  async listOutbox() {
    if (!isIndexedDbAvailable()) {
      return memoryFallback.listOutbox();
    }
    const db = await getCircleOfflineDb();
    const items = await db.getAll("outbox");
    return sortOutboxChronologically(items);
  },

  async removeOutboxItem(id) {
    if (!isIndexedDbAvailable()) {
      return memoryFallback.removeOutboxItem(id);
    }
    const db = await getCircleOfflineDb();
    await db.delete("outbox", id);
  },

  async clearAll() {
    if (!isIndexedDbAvailable()) {
      return memoryFallback.clearAll();
    }
    const db = await getCircleOfflineDb();
    const tx = db.transaction(["snapshot", "outbox"], "readwrite");
    await Promise.all([
      tx.objectStore("snapshot").clear(),
      tx.objectStore("outbox").clear(),
      tx.done,
    ]);
  },
};

export interface OutboxFlushResult {
  sentCount: number;
  droppedCount: number;
  remainingCount: number;
}

export type OutboxSendOutcome = "sent" | "retry" | "drop";

/**
 * Mengirim ulang seluruh item outbox secara kronologis.
 * - "sent": hapus dari outbox & hitung sebagai terkirim
 * - "drop": error permanen (mis. 400/404), hapus agar tidak menyumbat antrean
 * - "retry": jaringan masih putus / 429 / 5xx, hentikan flush & coba lagi saat online
 */
export async function flushCircleOutbox(
  store: CircleOfflineStorageAdapter,
  sendItem: (item: CircleOutboxItem) => Promise<OutboxSendOutcome>,
): Promise<OutboxFlushResult> {
  const items = await store.listOutbox();
  let sentCount = 0;
  let droppedCount = 0;

  for (const item of items) {
    let outcome: OutboxSendOutcome;
    try {
      outcome = await sendItem(item);
    } catch {
      outcome = "retry";
    }

    if (outcome === "sent") {
      await store.removeOutboxItem(item.id);
      sentCount += 1;
    } else if (outcome === "drop") {
      await store.removeOutboxItem(item.id);
      droppedCount += 1;
    } else {
      break;
    }
  }

  const remaining = await store.listOutbox();
  return {
    sentCount,
    droppedCount,
    remainingCount: remaining.length,
  };
}

/**
 * Meminta izin penyimpanan persisten browser (Bagian 11.4) secara best-effort.
 */
export async function requestCirclePersistentStorage(): Promise<boolean> {
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.storage &&
      typeof navigator.storage.persist === "function"
    ) {
      return await navigator.storage.persist();
    }
  } catch {
    // Abaikan jika browser tidak mengizinkan
  }
  return false;
}
