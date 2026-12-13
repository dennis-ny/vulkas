import { randomUUID } from "node:crypto";

/** Interval keep-alive comment `: ping` agar Cloudflare Tunnel (idle 100s) tidak memutus koneksi. */
export const SSE_HEARTBEAT_INTERVAL_MS = 20_000;

export type CitizenSseEventName = "emergency_alert" | "emergency_cleared";

export type OperatorSseEventName =
  | "pin_updated"
  | "drill_changed"
  | "volcano_level_changed"
  | "proposal_ready";

export interface SseMessage {
  id: string;
  event: string;
  data: string;
}

export type SseSender = (message: SseMessage) => void | Promise<void>;

interface CitizenSubscriber {
  id: string;
  deviceId: string;
  volcanoCode: string | null;
  inHazardZone: boolean;
  send: SseSender;
}

interface OperatorSubscriber {
  id: string;
  operatorId: string;
  send: SseSender;
}

export interface SseHubStats {
  citizenConnections: number;
  operatorConnections: number;
  byVolcano: Record<string, number>;
}

export interface SseBroadcastHub {
  subscribeCitizen(input: {
    deviceId: string;
    volcanoCode: string | null;
    inHazardZone?: boolean;
    send: SseSender;
  }): () => void;
  updateCitizenVolcano(
    deviceId: string,
    volcanoCode: string | null,
    inHazardZone?: boolean,
  ): void;
  subscribeOperator(input: {
    operatorId: string;
    send: SseSender;
  }): () => void;
  broadcastToVolcano(
    volcanoCode: string,
    event: CitizenSseEventName,
    payload: unknown,
  ): number;
  broadcastToVolcanoZone(
    volcanoCode: string,
    event: CitizenSseEventName,
    payload: unknown,
  ): number;
  broadcastToAllCitizens(
    event: CitizenSseEventName,
    payload: unknown,
  ): number;
  broadcastToOperators(event: OperatorSseEventName, payload: unknown): number;
  stats(): SseHubStats;
}

function normalizeVolcanoCode(code: string | null | undefined): string | null {
  if (!code) return null;
  const trimmed = code.trim().toUpperCase();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Hub broadcast SSE in-memory:
 * - Mengelompokkan subscriber warga berdasarkan `nearestVolcanoCode`
 * - Menyimpan daftar subscriber operator terautentikasi
 * - Otomatis membersihkan subscriber yang mati atau diputus (`unsubscribe`)
 */
export function createSseBroadcastHub(): SseBroadcastHub {
  let seq = 0;

  const citizenById = new Map<string, CitizenSubscriber>();
  const citizensByVolcano = new Map<string, Set<CitizenSubscriber>>();
  const citizensByDevice = new Map<string, Set<CitizenSubscriber>>();
  const operators = new Map<string, OperatorSubscriber>();

  function nextEventId(): string {
    seq += 1;
    return `${Date.now()}-${seq}`;
  }

  function addToVolcanoIndex(sub: CitizenSubscriber) {
    if (!sub.volcanoCode) return;
    let bucket = citizensByVolcano.get(sub.volcanoCode);
    if (!bucket) {
      bucket = new Set();
      citizensByVolcano.set(sub.volcanoCode, bucket);
    }
    bucket.add(sub);
  }

  function removeFromVolcanoIndex(sub: CitizenSubscriber) {
    if (!sub.volcanoCode) return;
    const bucket = citizensByVolcano.get(sub.volcanoCode);
    if (!bucket) return;
    bucket.delete(sub);
    if (bucket.size === 0) {
      citizensByVolcano.delete(sub.volcanoCode);
    }
  }

  function removeCitizen(subId: string) {
    const sub = citizenById.get(subId);
    if (!sub) return;
    citizenById.delete(subId);
    removeFromVolcanoIndex(sub);

    const byDev = citizensByDevice.get(sub.deviceId);
    if (byDev) {
      byDev.delete(sub);
      if (byDev.size === 0) {
        citizensByDevice.delete(sub.deviceId);
      }
    }
  }

  function removeOperator(subId: string) {
    operators.delete(subId);
  }

  function deliverSafely(
    subId: string,
    send: SseSender,
    msg: SseMessage,
    onDead: (id: string) => void,
  ): boolean {
    try {
      const result = send(msg);
      if (result && typeof (result as Promise<void>).catch === "function") {
        (result as Promise<void>).catch(() => {
          onDead(subId);
        });
      }
      return true;
    } catch {
      onDead(subId);
      return false;
    }
  }

  return {
    subscribeCitizen(input) {
      const sub: CitizenSubscriber = {
        id: randomUUID(),
        deviceId: input.deviceId,
        volcanoCode: normalizeVolcanoCode(input.volcanoCode),
        inHazardZone: input.inHazardZone ?? true,
        send: input.send,
      };

      citizenById.set(sub.id, sub);
      addToVolcanoIndex(sub);

      let devSet = citizensByDevice.get(sub.deviceId);
      if (!devSet) {
        devSet = new Set();
        citizensByDevice.set(sub.deviceId, devSet);
      }
      devSet.add(sub);

      return () => {
        removeCitizen(sub.id);
      };
    },

    updateCitizenVolcano(deviceId, volcanoCode, inHazardZone) {
      const devSet = citizensByDevice.get(deviceId);
      if (!devSet) return;
      const nextCode = normalizeVolcanoCode(volcanoCode);
      for (const sub of devSet) {
        if (inHazardZone !== undefined) {
          sub.inHazardZone = inHazardZone;
        }
        if (sub.volcanoCode === nextCode) continue;
        removeFromVolcanoIndex(sub);
        sub.volcanoCode = nextCode;
        addToVolcanoIndex(sub);
      }
    },

    subscribeOperator(input) {
      const sub: OperatorSubscriber = {
        id: randomUUID(),
        operatorId: input.operatorId,
        send: input.send,
      };
      operators.set(sub.id, sub);
      return () => {
        removeOperator(sub.id);
      };
    },

    broadcastToVolcano(volcanoCode, event, payload) {
      const normalized = normalizeVolcanoCode(volcanoCode);
      if (!normalized) return 0;

      const bucket = citizensByVolcano.get(normalized);
      if (!bucket || bucket.size === 0) return 0;

      const msg: SseMessage = {
        id: nextEventId(),
        event,
        data: JSON.stringify(payload),
      };

      let delivered = 0;
      for (const sub of Array.from(bucket)) {
        if (deliverSafely(sub.id, sub.send, msg, removeCitizen)) {
          delivered += 1;
        }
      }
      return delivered;
    },

    broadcastToVolcanoZone(volcanoCode, event, payload) {
      const normalized = normalizeVolcanoCode(volcanoCode);
      if (!normalized) return 0;

      const bucket = citizensByVolcano.get(normalized);
      if (!bucket || bucket.size === 0) return 0;

      const msg: SseMessage = {
        id: nextEventId(),
        event,
        data: JSON.stringify(payload),
      };

      let delivered = 0;
      for (const sub of Array.from(bucket)) {
        if (!sub.inHazardZone) continue;
        if (deliverSafely(sub.id, sub.send, msg, removeCitizen)) {
          delivered += 1;
        }
      }
      return delivered;
    },

    broadcastToAllCitizens(event, payload) {
      if (citizenById.size === 0) return 0;

      const msg: SseMessage = {
        id: nextEventId(),
        event,
        data: JSON.stringify(payload),
      };

      let delivered = 0;
      for (const sub of Array.from(citizenById.values())) {
        if (deliverSafely(sub.id, sub.send, msg, removeCitizen)) {
          delivered += 1;
        }
      }
      return delivered;
    },

    broadcastToOperators(event, payload) {
      if (operators.size === 0) return 0;

      const msg: SseMessage = {
        id: nextEventId(),
        event,
        data: JSON.stringify(payload),
      };

      let delivered = 0;
      for (const sub of Array.from(operators.values())) {
        if (deliverSafely(sub.id, sub.send, msg, removeOperator)) {
          delivered += 1;
        }
      }
      return delivered;
    },

    stats() {
      const byVolcano: Record<string, number> = {};
      for (const [code, set] of citizensByVolcano.entries()) {
        byVolcano[code] = set.size;
      }
      return {
        citizenConnections: citizenById.size,
        operatorConnections: operators.size,
        byVolcano,
      };
    },
  };
}

let sharedHub: SseBroadcastHub | null = null;

export function getSseBroadcastHub(): SseBroadcastHub {
  if (!sharedHub) {
    sharedHub = createSseBroadcastHub();
  }
  return sharedHub;
}
