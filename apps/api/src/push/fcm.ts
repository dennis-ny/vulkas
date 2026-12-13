import { createSign } from "node:crypto";
import type { EmergencyPushPayload } from "./vapid";

export const FCM_ENDPOINT_PREFIX = "fcm://";
const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const TOKEN_CACHE_BUFFER_MS = 5 * 60_000;

export interface FcmConfig {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

export type FcmDeliveryOutcome = "sent" | "cleaned" | "failed";

export interface FcmTransport {
  sendEmergencyDataMessage(
    config: FcmConfig,
    token: string,
    payload: EmergencyPushPayload,
  ): Promise<FcmDeliveryOutcome>;
}

interface CachedAccessToken {
  cacheKey: string;
  accessToken: string;
  expiresAtMs: number;
}

let cachedToken: CachedAccessToken | null = null;

export function isFcmEndpoint(endpoint: string): boolean {
  return endpoint.startsWith(FCM_ENDPOINT_PREFIX);
}

export function extractFcmToken(endpoint: string): string | null {
  if (!isFcmEndpoint(endpoint)) return null;
  const token = endpoint.slice(FCM_ENDPOINT_PREFIX.length).trim();
  return token.length > 0 ? token : null;
}

/**
 * Membaca kredensial Firebase Service Account untuk FCM HTTP v1 API.
 * Mengembalikan null (no-op) jika variabel FCM_* belum dikonfigurasi.
 */
export function readFcmConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): FcmConfig | null {
  const projectId = env.FCM_PROJECT_ID?.trim() ?? "";
  const clientEmail = env.FCM_CLIENT_EMAIL?.trim() ?? "";
  const rawPrivateKey = env.FCM_PRIVATE_KEY?.trim() ?? "";

  if (!projectId || !clientEmail || !rawPrivateKey) {
    return null;
  }

  const privateKey = rawPrivateKey.replace(/\\n/g, "\n");
  if (!privateKey.includes("BEGIN PRIVATE KEY")) {
    return null;
  }

  return { projectId, clientEmail, privateKey };
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function createGoogleJwtAssertion(config: FcmConfig, nowSec: number): string {
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: config.clientEmail,
      scope: FCM_SCOPE,
      aud: GOOGLE_OAUTH_TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const unsigned = `${header}.${claimSet}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const signature = base64UrlEncode(signer.sign(config.privateKey));
  return `${unsigned}.${signature}`;
}

async function getGoogleAccessToken(
  config: FcmConfig,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const nowMs = Date.now();
  const cacheKey = `${config.projectId}:${config.clientEmail}`;
  if (
    cachedToken &&
    cachedToken.cacheKey === cacheKey &&
    cachedToken.expiresAtMs > nowMs + TOKEN_CACHE_BUFFER_MS
  ) {
    return cachedToken.accessToken;
  }

  const assertion = createGoogleJwtAssertion(config, Math.floor(nowMs / 1000));
  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  const res = await fetchFn(GOOGLE_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    throw new Error(`OAuth2 FCM gagal (HTTP ${res.status})`);
  }

  const json = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!json.access_token) {
    throw new Error("OAuth2 FCM tidak mengembalikan access_token");
  }

  const expiresInMs = Math.max(60, json.expires_in ?? 3600) * 1000;
  cachedToken = {
    cacheKey,
    accessToken: json.access_token,
    expiresAtMs: nowMs + expiresInMs,
  };
  return json.access_token;
}

/**
 * Mengubah payload darurat VULKAS menjadi FCM HTTP v1 data-only message
 * agar VulkasFirebaseMessagingService di Android selalu dieksekusi (termasuk saat layar terkunci)
 * dan dapat memicu Full-Screen Intent alarm.
 */
export function buildFcmDataMap(
  payload: EmergencyPushPayload,
): Record<string, string> {
  return {
    type: payload.data.type,
    title: payload.title,
    body: payload.body,
    tag: payload.tag,
    is_drill: payload.data.is_drill ? "true" : "false",
    drill_id: payload.data.drill_id ?? "",
    drill_expires_at: payload.data.drill_expires_at ?? "",
    incident_ref: payload.data.incident_ref,
    volcano_code: payload.data.volcano_code,
    volcano_name: payload.data.volcano_name,
    official_status_level: String(payload.data.official_status_level),
    official_status_label: payload.data.official_status_label,
    url: payload.data.url,
    attribution: payload.data.attribution,
    disclaimer: payload.data.disclaimer,
  };
}

export async function sendFcmEmergencyDataMessage(
  config: FcmConfig,
  token: string,
  payload: EmergencyPushPayload,
  fetchFn: typeof fetch = fetch,
): Promise<FcmDeliveryOutcome> {
  const accessToken = await getGoogleAccessToken(config, fetchFn);
  const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/messages:send`;

  const res = await fetchFn(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: {
        token,
        android: {
          priority: "HIGH",
          ttl: "300s",
        },
        data: buildFcmDataMap(payload),
      },
    }),
  });

  if (res.ok) {
    return "sent";
  }

  const errText = await res.text().catch(() => "");
  if (
    res.status === 404 ||
    errText.includes("UNREGISTERED") ||
    errText.includes("INVALID_ARGUMENT")
  ) {
    return "cleaned";
  }

  return "failed";
}

export const defaultFcmTransport: FcmTransport = {
  sendEmergencyDataMessage(config, token, payload) {
    return sendFcmEmergencyDataMessage(config, token, payload);
  },
};
