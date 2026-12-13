import {
  OFFICIAL_ATTRIBUTION,
  VOLCANO_LEVEL_LABELS,
  type VolcanoLevel,
} from "@vulkas/shared";
import {
  sendNotification,
  type PushSubscription,
  type RequestOptions,
} from "web-push";
import type { CitizenStore, PushSubscriberRecord } from "../routes/citizen/store";
import type { DrillEmergencyAlertEvent } from "../routes/operator/drills";
import type { MagmaSyncWorker } from "../worker/sync-worker";
import {
  defaultFcmTransport,
  extractFcmToken,
  isFcmEndpoint,
  readFcmConfigFromEnv,
  type FcmConfig,
  type FcmTransport,
} from "./fcm";

export const PUSH_NOTIFICATION_TTL_SEC = 300;
export const PUSH_BATCH_SIZE = 20;

export interface VapidConfig {
  subject: string;
  publicKey: string;
  privateKey: string;
}

export interface EmergencyPushInput {
  volcanoCode: string;
  volcanoName: string;
  officialStatusLevel: number;
  officialStatusLabel?: string;
  isDrill: boolean;
  isEruptionVen?: boolean;
  incidentRef: string;
  drillId?: string | null;
  drillExpiresAt?: Date | string | null;
  broadcastAll?: boolean;
}

export interface EmergencyPushPayload {
  title: string;
  body: string;
  tag: string;
  requireInteraction: true;
  renotify: true;
  vibrate: number[];
  data: {
    type: "emergency_alert";
    is_drill: boolean;
    drill_id: string | null;
    drill_expires_at: string | null;
    incident_ref: string;
    volcano_code: string;
    volcano_name: string;
    official_status_level: number;
    official_status_label: string;
    url: string;
    attribution: string;
    disclaimer: string;
  };
}

export interface PushDispatchResult {
  ok: boolean;
  skipped: boolean;
  reason?: "VAPID_NOT_CONFIGURED";
  total: number;
  sent: number;
  cleanedUp: number;
  failed: number;
  payload: EmergencyPushPayload | null;
}

export interface PushTransport {
  sendNotification(
    subscription: PushSubscription,
    payload: string,
    options: RequestOptions,
  ): Promise<unknown>;
}

export interface EmergencyPushLogger {
  warn(message: string): void;
  error(message: string): void;
}

export interface EmergencyPushSenderOptions {
  store: Pick<
    CitizenStore,
    | "listPushSubscribersByVolcano"
    | "listAllPushSubscribers"
    | "clearPushSubscription"
  >;
  vapidConfig?: VapidConfig | null | (() => VapidConfig | null);
  fcmConfig?: FcmConfig | null | (() => FcmConfig | null);
  transport?: PushTransport;
  fcmTransport?: FcmTransport;
  logger?: EmergencyPushLogger;
  batchSize?: number;
}

export interface EmergencyPushSender {
  isConfigured(): boolean;
  getPublicKey(): string | null;
  sendEmergencyAlert(input: EmergencyPushInput): Promise<PushDispatchResult>;
}

const defaultLogger: EmergencyPushLogger = {
  warn: (m) => console.warn(m),
  error: (m) => console.error(m),
};

const defaultTransport: PushTransport = {
  sendNotification(subscription, payload, options) {
    return sendNotification(subscription, payload, options);
  },
};

function isValidVapidSubject(subject: string): boolean {
  return subject.startsWith("mailto:") || subject.startsWith("https://");
}

/**
 * Membaca konfigurasi VAPID dari environment secara aman.
 * Mengembalikan null apabila VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, atau VAPID_SUBJECT kosong/tidak valid.
 */
export function readVapidConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): VapidConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = env.VAPID_PRIVATE_KEY?.trim() ?? "";
  if (!publicKey || !privateKey) {
    return null;
  }

  const subject =
    env.VAPID_SUBJECT === undefined
      ? "mailto:tim@example.id"
      : env.VAPID_SUBJECT.trim();
  if (!subject || !isValidVapidSubject(subject)) {
    return null;
  }

  return { subject, publicKey, privateKey };
}

function resolveStatusLabel(level: number, explicitLabel?: string): string {
  if (explicitLabel?.trim()) {
    return explicitLabel.trim();
  }
  if (level === 1 || level === 2 || level === 3 || level === 4) {
    return VOLCANO_LEVEL_LABELS[level as VolcanoLevel];
  }
  return `Level ${level}`;
}

function toIsoOrNull(value?: Date | string | null): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return value;
}

/**
 * Menyusun payload Web Push darurat dengan `requireInteraction: true`
 * serta penanda tegas `[SIMULASI LATIHAN]` apabila dipicu oleh Drill Level IV.
 */
export function buildEmergencyPushPayload(
  input: EmergencyPushInput,
): EmergencyPushPayload {
  const statusLabel = resolveStatusLabel(
    input.officialStatusLevel,
    input.officialStatusLabel,
  );
  const drillExpiresAt = toIsoOrNull(input.drillExpiresAt);

  if (input.isDrill) {
    return {
      title: `[SIMULASI LATIHAN] Peringatan Evakuasi G. ${input.volcanoName}`,
      body: `[SIMULASI LATIHAN] SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA. Status resmi MAGMA untuk G. ${input.volcanoName} saat ini adalah ${statusLabel}.`,
      tag: `vulkas-drill-${input.volcanoCode}`,
      requireInteraction: true,
      renotify: true,
      vibrate: [500, 200, 500, 200, 1000],
      data: {
        type: "emergency_alert",
        is_drill: true,
        drill_id: input.drillId ?? null,
        drill_expires_at: drillExpiresAt,
        incident_ref: input.incidentRef,
        volcano_code: input.volcanoCode,
        volcano_name: input.volcanoName,
        official_status_level: input.officialStatusLevel,
        official_status_label: statusLabel,
        url: "/?alert=1",
        attribution: `Sumber: ${OFFICIAL_ATTRIBUTION.provider}`,
        disclaimer: OFFICIAL_ATTRIBUTION.disclaimer,
      },
    };
  }

  if (input.isEruptionVen) {
    return {
      title: `Informasi Letusan Baru: G. ${input.volcanoName}`,
      body: `Terpantau letusan (VEN) pada G. ${input.volcanoName} (${statusLabel}). Posisi Anda berada di dalam zona rekomendasi resmi. Segera periksa jarak dan patuhi arahan PVMBG/BPBD.`,
      tag: `vulkas-ven-${input.volcanoCode}`,
      requireInteraction: true,
      renotify: true,
      vibrate: [500, 200, 500, 200, 1000],
      data: {
        type: "emergency_alert",
        is_drill: false,
        drill_id: null,
        drill_expires_at: null,
        incident_ref: input.incidentRef,
        volcano_code: input.volcanoCode,
        volcano_name: input.volcanoName,
        official_status_level: input.officialStatusLevel,
        official_status_label: statusLabel,
        url: "/?alert=1",
        attribution: `Sumber: ${OFFICIAL_ATTRIBUTION.provider}`,
        disclaimer: OFFICIAL_ATTRIBUTION.disclaimer,
      },
    };
  }

  return {
    title: `Peringatan Darurat Level IV: G. ${input.volcanoName}`,
    body: `Status G. ${input.volcanoName} (${input.volcanoCode}) berada pada ${statusLabel}. Ketuk untuk melihat jarak ke radius rekomendasi resmi dan laporkan kondisi Anda.`,
    tag: `vulkas-l4-${input.volcanoCode}`,
    requireInteraction: true,
    renotify: true,
    vibrate: [500, 200, 500, 200, 1000],
    data: {
      type: "emergency_alert",
      is_drill: false,
      drill_id: null,
      drill_expires_at: null,
      incident_ref: input.incidentRef,
      volcano_code: input.volcanoCode,
      volcano_name: input.volcanoName,
      official_status_level: input.officialStatusLevel,
      official_status_label: statusLabel,
      url: "/?alert=1",
      attribution: `Sumber: ${OFFICIAL_ATTRIBUTION.provider}`,
      disclaimer: OFFICIAL_ATTRIBUTION.disclaimer,
    },
  };
}

function extractHttpStatusCode(err: unknown): number | null {
  if (typeof err === "object" && err !== null && "statusCode" in err) {
    const code = (err as { statusCode?: unknown }).statusCode;
    if (typeof code === "number" && Number.isInteger(code)) {
      return code;
    }
  }
  return null;
}

function sanitizePushError(err: unknown): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : "Unknown Web Push error";
  return message.replace(/https?:\/\/\S+/g, "[redacted-url]").slice(0, 200);
}

/**
 * Membuat pengirim Web Push VAPID asinkron yang aman menjadi no-op jika VAPID_* kosong
 * dan otomatis membersihkan subscription kedaluwarsa (HTTP 404/410).
 */
export function createEmergencyPushSender(
  options: EmergencyPushSenderOptions,
): EmergencyPushSender {
  const transport = options.transport ?? defaultTransport;
  const fcmTransport = options.fcmTransport ?? defaultFcmTransport;
  const logger = options.logger ?? defaultLogger;
  const batchSize = Math.max(1, options.batchSize ?? PUSH_BATCH_SIZE);

  function resolveVapidConfig(): VapidConfig | null {
    if (typeof options.vapidConfig === "function") {
      return options.vapidConfig();
    }
    if (options.vapidConfig !== undefined) {
      return options.vapidConfig;
    }
    return readVapidConfigFromEnv();
  }

  function resolveFcmConfig(): FcmConfig | null {
    if (typeof options.fcmConfig === "function") {
      return options.fcmConfig();
    }
    if (options.fcmConfig !== undefined) {
      return options.fcmConfig;
    }
    return readFcmConfigFromEnv();
  }

  async function deliverToSubscriber(
    subscriber: PushSubscriberRecord,
    payload: EmergencyPushPayload,
    serializedPayload: string,
    vapidConfig: VapidConfig | null,
    fcmConfig: FcmConfig | null,
  ): Promise<"sent" | "cleaned" | "failed"> {
    if (isFcmEndpoint(subscriber.pushEndpoint)) {
      if (!fcmConfig) {
        return "failed";
      }
      const token = extractFcmToken(subscriber.pushEndpoint);
      if (!token) {
        await options.store.clearPushSubscription(subscriber.deviceId);
        return "cleaned";
      }
      try {
        const outcome = await fcmTransport.sendEmergencyDataMessage(
          fcmConfig,
          token,
          payload,
        );
        if (outcome === "cleaned") {
          await options.store.clearPushSubscription(subscriber.deviceId);
        }
        return outcome;
      } catch (err) {
        logger.warn(
          `[push:fcm] gagal kirim ke perangkat ${subscriber.publicTag}: ${sanitizePushError(err)}`,
        );
        return "failed";
      }
    }

    if (!vapidConfig) {
      return "failed";
    }

    try {
      await transport.sendNotification(
        {
          endpoint: subscriber.pushEndpoint,
          keys: {
            p256dh: subscriber.pushP256dh,
            auth: subscriber.pushAuth,
          },
        },
        serializedPayload,
        {
          vapidDetails: vapidConfig,
          TTL: PUSH_NOTIFICATION_TTL_SEC,
          urgency: "high",
        },
      );
      return "sent";
    } catch (err) {
      const statusCode = extractHttpStatusCode(err);
      if (statusCode === 404 || statusCode === 410) {
        await options.store.clearPushSubscription(subscriber.deviceId);
        return "cleaned";
      }
      logger.warn(
        `[push] gagal kirim ke perangkat ${subscriber.publicTag} (status=${statusCode ?? "network"}): ${sanitizePushError(err)}`,
      );
      return "failed";
    }
  }

  return {
    isConfigured() {
      return resolveVapidConfig() !== null || resolveFcmConfig() !== null;
    },

    getPublicKey() {
      return resolveVapidConfig()?.publicKey ?? null;
    },

    async sendEmergencyAlert(input) {
      const vapidConfig = resolveVapidConfig();
      const fcmConfig = resolveFcmConfig();
      if (!vapidConfig && !fcmConfig) {
        return {
          ok: true,
          skipped: true,
          reason: "VAPID_NOT_CONFIGURED",
          total: 0,
          sent: 0,
          cleanedUp: 0,
          failed: 0,
          payload: null,
        };
      }

      const subscribers =
        input.broadcastAll && options.store.listAllPushSubscribers
          ? await options.store.listAllPushSubscribers()
          : await options.store.listPushSubscribersByVolcano(input.volcanoCode);
      const payload = buildEmergencyPushPayload(input);
      if (subscribers.length === 0) {
        return {
          ok: true,
          skipped: false,
          total: 0,
          sent: 0,
          cleanedUp: 0,
          failed: 0,
          payload,
        };
      }

      const serializedPayload = JSON.stringify(payload);
      let sent = 0;
      let cleanedUp = 0;
      let failed = 0;

      for (let i = 0; i < subscribers.length; i += batchSize) {
        const batch = subscribers.slice(i, i + batchSize);
        const outcomes = await Promise.all(
          batch.map((sub) =>
            deliverToSubscriber(
              sub,
              payload,
              serializedPayload,
              vapidConfig,
              fcmConfig,
            ),
          ),
        );
        for (const outcome of outcomes) {
          if (outcome === "sent") sent += 1;
          else if (outcome === "cleaned") cleanedUp += 1;
          else failed += 1;
        }
      }

      return {
        ok: true,
        skipped: false,
        total: subscribers.length,
        sent,
        cleanedUp,
        failed,
        payload,
      };
    },
  };
}

export interface DrillPushHandlerOptions {
  /** Jika true, pengiriman push berjalan fire-and-forget agar tidak menahan respons HTTP operator. */
  async?: boolean;
  logger?: EmergencyPushLogger;
}

/**
 * Mengadaptasi event `emergency_alert` dari route Admin Drill (`POST /api/operator/drills`)
 * menjadi pengiriman Web Push bertanda `[SIMULASI LATIHAN]` ke perangkat warga di kawasan gunung terkait.
 */
export function createDrillEmergencyPushHandler(
  pushSender: Pick<EmergencyPushSender, "sendEmergencyAlert">,
  options: DrillPushHandlerOptions = {},
): (event: DrillEmergencyAlertEvent) => Promise<void> {
  const logger = options.logger ?? defaultLogger;
  const runAsync = options.async ?? false;

  const dispatch = async (event: DrillEmergencyAlertEvent): Promise<void> => {
    try {
      await pushSender.sendEmergencyAlert({
        volcanoCode: event.volcano_code,
        volcanoName: event.volcano_name,
        officialStatusLevel: event.official_status_level,
        officialStatusLabel: event.official_status_label,
        isDrill: true,
        incidentRef: event.incident_ref,
        drillId: event.drill_id,
        drillExpiresAt: event.expires_at,
        broadcastAll: Boolean(event.broadcast_all),
      });
    } catch (err) {
      logger.error(
        `[push] error hook Drill ${event.volcano_code}: ${sanitizePushError(err)}`,
      );
    }
  };

  return async (event) => {
    if (runAsync) {
      void dispatch(event);
      return;
    }
    await dispatch(event);
  };
}

const FRESH_VEN_MAX_AGE_MS = 30 * 60_000;

/**
 * Menghubungkan hook kenaikan status gunung ke Level IV maupun letusan (VEN) segar
 * pada MagmaSyncWorker agar otomatis memicu pengiriman push notification
 * khusus ke perangkat warga di dalam radius larangan atau sektor bahaya gunung terkait.
 */
export function attachEmergencyPushToSyncWorker(
  worker: Pick<MagmaSyncWorker, "onEvent">,
  pushSender: Pick<EmergencyPushSender, "sendEmergencyAlert">,
  logger: EmergencyPushLogger = defaultLogger,
  options: {
    store?: Pick<CitizenStore, "getVolcanoSummary">;
  } = {},
): () => void {
  return worker.onEvent(async (event) => {
    if (event.type === "volcano_status_escalated" && event.isLevelIV) {
      try {
        await pushSender.sendEmergencyAlert({
          volcanoCode: event.volcanoCode,
          volcanoName: event.volcanoName,
          officialStatusLevel: event.newLevel,
          officialStatusLabel: VOLCANO_LEVEL_LABELS[4],
          isDrill: false,
          incidentRef: `LIVE-L4-${event.volcanoCode}-${event.detectedAt.toISOString().slice(0, 10)}`,
        });
      } catch (err) {
        logger.error(
          `[push] error hook Level IV ${event.volcanoCode}: ${sanitizePushError(err)}`,
        );
      }
      return;
    }

    if (event.type === "new_ven") {
      const ageMs = event.detectedAt.getTime() - event.publishedAt.getTime();
      if (ageMs > FRESH_VEN_MAX_AGE_MS || ageMs < -5 * 60_000) {
        return;
      }
      try {
        const volcano = await options.store?.getVolcanoSummary?.(
          event.volcanoCode,
        );
        await pushSender.sendEmergencyAlert({
          volcanoCode: event.volcanoCode,
          volcanoName: volcano?.name ?? event.volcanoCode,
          officialStatusLevel: volcano?.statusLevel ?? 3,
          officialStatusLabel: volcano?.statusLabel,
          isDrill: false,
          isEruptionVen: true,
          incidentRef: `VEN-${event.venId}`,
        });
      } catch (err) {
        logger.error(
          `[push] error hook VEN ${event.volcanoCode}: ${sanitizePushError(err)}`,
        );
      }
    }
  });
}
