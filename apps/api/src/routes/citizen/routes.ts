import { randomBytes } from "node:crypto";
import { zValidator } from "@hono/zod-validator";
import {
  accuracyMSchema,
  CIRCLE_CODE_ALPHABET,
  indonesiaLatSchema,
  indonesiaLngSchema,
  safetyStatusSchema,
  vulnerabilityCategorySchema,
} from "@vulkas/shared";
import { Hono } from "hono";
import { z } from "zod";
import { buildSources } from "../../magma/sources";
import {
  clearSessionCookie,
  generateSessionToken,
  hashSessionToken,
  isProductionCookieMode,
  readSessionCookie,
  setSessionCookie,
} from "../../middleware";
import {
  FCM_ENDPOINT_PREFIX,
  readVapidConfigFromEnv,
  type VapidConfig,
} from "../../push";
import { evaluateEmergencyMobility } from "./mobility";
import {
  buildCitizenRiskProfile,
  type CitizenRiskProfile,
} from "./risk";
import {
  createPrismaCitizenStore,
  type CitizenDeviceRecord,
  type CitizenStore,
} from "./store";

export const LOCATION_RATE_LIMIT_MS = 15_000; // 1 kiriman per 15 detik per perangkat

const profileBodySchema = z
  .object({
    consent: z.literal(true, {
      errorMap: () => ({
        message: "Persetujuan (consent: true) wajib diberikan.",
      }),
    }),
    vulnerability: vulnerabilityCategorySchema.default("general"),
  })
  .strict();

const locationBodySchema = z
  .object({
    lat: indonesiaLatSchema,
    lng: indonesiaLngSchema,
    accuracy_m: accuracyMSchema.optional(),
  })
  .strict();

const emergencyResponseBodySchema = z
  .object({
    incident_ref: z
      .string()
      .trim()
      .min(3, "incident_ref wajib diisi.")
      .max(128, "incident_ref terlalu panjang."),
    status: safetyStatusSchema,
    lat: indonesiaLatSchema.optional(),
    lng: indonesiaLngSchema.optional(),
    accuracy_m: accuracyMSchema.optional(),
  })
  .strict();

const pushEndpointSchema = z
  .string()
  .trim()
  .min(1, "endpoint Web Push wajib diisi.")
  .max(2048, "endpoint Web Push terlalu panjang.")
  .refine(
    (val) => {
      try {
        const parsed = new URL(val);
        return parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "endpoint Web Push harus berupa URL HTTPS yang valid." },
  );

const webPushSubscribeBodySchema = z
  .object({
    endpoint: pushEndpointSchema,
    expirationTime: z.number().finite().nullable().optional(),
    keys: z
      .object({
        p256dh: z
          .string()
          .trim()
          .min(16, "keys.p256dh tidak valid.")
          .max(512, "keys.p256dh terlalu panjang."),
        auth: z
          .string()
          .trim()
          .min(8, "keys.auth tidak valid.")
          .max(256, "keys.auth terlalu panjang."),
      })
      .strict(),
  })
  .strict();

const androidFcmSubscribeBodySchema = z
  .object({
    platform: z.literal("android_fcm"),
    fcm_token: z
      .string()
      .trim()
      .min(20, "fcm_token tidak valid.")
      .max(512, "fcm_token terlalu panjang."),
  })
  .strict();

const pushSubscribeBodySchema = z.union([
  webPushSubscribeBodySchema,
  androidFcmSubscribeBodySchema,
]);

export function generatePublicTag(): string {
  const bytes = randomBytes(4);
  let tag = "";
  for (let i = 0; i < 4; i++) {
    tag += CIRCLE_CODE_ALPHABET[bytes[i]! & 31]!;
  }
  return tag;
}

function serializeDevice(device: CitizenDeviceRecord) {
  return {
    id: device.id,
    public_tag: device.publicTag,
    vulnerability: device.vulnerability,
    consent_given_at: device.consentGivenAt.toISOString(),
    nearest_volcano_code: device.nearestVolcanoCode,
    distance_km: device.distanceKm,
    bearing_deg: device.bearingDeg,
    sector_name: device.sectorName,
    inside_primary_zone: device.insidePrimaryZone,
    in_sector_warning: device.inSectorWarning,
    push_subscribed: Boolean(
      device.pushEndpoint && device.pushP256dh && device.pushAuth,
    ),
    location_updated_at: device.locationUpdatedAt
      ? device.locationUpdatedAt.toISOString()
      : null,
  };
}

export interface CitizenRoutesOptions {
  store?: CitizenStore;
  isProd?: boolean;
  now?: () => number;
  locationRateLimitMs?: number;
  riskBuilder?: typeof buildCitizenRiskProfile;
  vapidConfig?: VapidConfig | null | (() => VapidConfig | null);
  onLocationChanged?: (event: {
    deviceId: string;
    volcanoCode: string | null;
    inHazardZone: boolean;
  }) => void | Promise<void>;
  onPinUpdated?: (event: {
    volcanoCode: string;
    deviceId: string;
    publicTag: string;
    reason: "location" | "emergency_response";
  }) => void | Promise<void>;
}

export function createCitizenRoutes(options: CitizenRoutesOptions = {}) {
  const store = options.store ?? createPrismaCitizenStore();
  const isProd = options.isProd ?? isProductionCookieMode();
  const now = options.now ?? (() => Date.now());
  const locationRateLimitMs =
    options.locationRateLimitMs ?? LOCATION_RATE_LIMIT_MS;
  const riskBuilder = options.riskBuilder ?? buildCitizenRiskProfile;

  // Rate limit per deviceId: maksimal 1 kiriman per 15 detik
  const lastLocationSubmitAt = new Map<string, number>();

  const router = new Hono();

  async function loadSources(updatedAt?: Date | null) {
    const staleSources = await store.getStaleSources();
    return buildSources({
      updatedAt: updatedAt ?? new Date(now()),
      staleSources,
    });
  }

  function resolveVapidConfig(): VapidConfig | null {
    if (typeof options.vapidConfig === "function") {
      return options.vapidConfig();
    }
    if (options.vapidConfig !== undefined) {
      return options.vapidConfig;
    }
    return readVapidConfigFromEnv();
  }

  async function resolveAuthenticatedDevice(
    rawToken: string | null,
  ): Promise<CitizenDeviceRecord | null> {
    if (!rawToken) return null;
    return store.findDeviceByTokenHash(hashSessionToken(rawToken));
  }

  router.get("/push-key", (c) => {
    const config = resolveVapidConfig();
    return c.json({
      enabled: config !== null,
      public_key: config?.publicKey ?? null,
    });
  });

  router.get("/me", async (c) => {
    const rawToken = readSessionCookie(c, "citizen", isProd);
    const sources = await loadSources();

    if (!rawToken) {
      return c.json({
        registered: false,
        device: null,
        active_emergency: null,
        sources,
      });
    }

    const device = await store.findDeviceByTokenHash(hashSessionToken(rawToken));
    if (!device) {
      return c.json({
        registered: false,
        device: null,
        active_emergency: null,
        sources,
      });
    }

    const nowDate = new Date(now());
    const rawEmergency = device.nearestVolcanoCode
      ? await store.getActiveEmergencyForVolcano(
          device.nearestVolcanoCode,
          device.id,
          nowDate,
        )
      : null;
    const inHazardZone = device.insidePrimaryZone || device.inSectorWarning;
    const activeEmergency =
      (rawEmergency && (inHazardZone || rawEmergency.my_state !== null)
        ? rawEmergency
        : null) ??
      (await store.getActiveBroadcastDrill?.(device.id, nowDate)) ??
      null;

    return c.json({
      registered: true,
      device: serializeDevice(device),
      active_emergency: activeEmergency,
      sources,
    });
  });

  router.post(
    "/profile",
    zValidator("json", profileBodySchema, (result, c) => {
      if (!result.success) {
        const msg =
          result.error.issues[0]?.message ?? "Data profil warga tidak valid.";
        return c.json({ error: "VALIDATION_ERROR", message: msg }, 400);
      }
    }),
    async (c) => {
      const body = c.req.valid("json");
      const nowDate = new Date(now());
      const existingToken = readSessionCookie(c, "citizen", isProd);

      if (existingToken) {
        const existingDevice = await store.findDeviceByTokenHash(
          hashSessionToken(existingToken),
        );
        if (existingDevice) {
          const updated = await store.updateDeviceProfile(existingDevice.id, {
            vulnerability: body.vulnerability,
            consentGivenAt: nowDate,
            now: nowDate,
          });
          if (updated) {
            return c.json({
              device: serializeDevice(updated),
              sources: await loadSources(nowDate),
            });
          }
        }
      }

      const rawToken = generateSessionToken();
      const created = await store.createDevice({
        sessionTokenHash: hashSessionToken(rawToken),
        publicTag: generatePublicTag(),
        vulnerability: body.vulnerability,
        consentGivenAt: nowDate,
        now: nowDate,
      });

      setSessionCookie(c, "citizen", rawToken, isProd);

      return c.json(
        {
          device: serializeDevice(created),
          sources: await loadSources(nowDate),
        },
        201,
      );
    },
  );

  router.post(
    "/location",
    zValidator("json", locationBodySchema, (result, c) => {
      if (!result.success) {
        const msg =
          result.error.issues[0]?.message ??
          "Koordinat lokasi tidak valid (harus berada di wilayah Indonesia).";
        return c.json({ error: "VALIDATION_ERROR", message: msg }, 400);
      }
    }),
    async (c) => {
      const rawToken = readSessionCookie(c, "citizen", isProd);
      if (!rawToken) {
        return c.json(
          {
            error: "UNAUTHORIZED",
            message:
              "Perangkat belum terdaftar. Simpan persetujuan & profil kerentanan terlebih dahulu.",
          },
          401,
        );
      }

      const device = await store.findDeviceByTokenHash(
        hashSessionToken(rawToken),
      );
      if (!device) {
        return c.json(
          {
            error: "UNAUTHORIZED",
            message: "Sesi perangkat warga tidak valid atau sudah dihapus.",
          },
          401,
        );
      }

      const nowMs = now();
      const prevSubmit = lastLocationSubmitAt.get(device.id);
      if (prevSubmit !== undefined && nowMs - prevSubmit < locationRateLimitMs) {
        const retryAfterSec = Math.max(
          1,
          Math.ceil((locationRateLimitMs - (nowMs - prevSubmit)) / 1000),
        );
        c.header("Retry-After", String(retryAfterSec));
        return c.json(
          {
            error: "RATE_LIMITED",
            message:
              "Pembaruan lokasi dibatasi maksimal 1 kali setiap 15 detik.",
          },
          429,
        );
      }
      lastLocationSubmitAt.set(device.id, nowMs);

      const { lat, lng, accuracy_m } = c.req.valid("json");
      const nowDate = new Date(nowMs);
      const volcanoes = await store.listVolcanoesWithRecommendations();
      const tempProfile: CitizenRiskProfile = riskBuilder({
        lat,
        lng,
        volcanoes,
        geohazardPayload: null,
      });

      const geohazardPayload = await store.getGeohazardPayload(
        tempProfile.grid_key,
      );
      const riskProfile = geohazardPayload
        ? riskBuilder({
            lat,
            lng,
            volcanoes,
            geohazardPayload,
          })
        : tempProfile;

      const nearestCode =
        riskProfile.within_volcano_area && riskProfile.volcano
          ? riskProfile.volcano.code
          : null;

      const inHazardZone =
        riskProfile.exclusion.inside_primary_zone ||
        riskProfile.exclusion.in_sector_warning;

      await store.updateDeviceLocation(device.id, {
        nearestVolcanoCode: nearestCode,
        lat,
        lng,
        accuracyM: accuracy_m ?? null,
        distanceKm: riskProfile.volcano?.distance_km ?? null,
        bearingDeg: riskProfile.volcano?.bearing_deg ?? null,
        sectorName: riskProfile.volcano?.sector_name ?? null,
        insidePrimaryZone: riskProfile.exclusion.inside_primary_zone,
        inSectorWarning: riskProfile.exclusion.in_sector_warning,
        gridKey: riskProfile.grid_key,
        locationUpdatedAt: nowDate,
        lastSeenAt: nowDate,
      });

      if (options.onLocationChanged) {
        await options.onLocationChanged({
          deviceId: device.id,
          volcanoCode: nearestCode,
          inHazardZone,
        });
      }

      const rawEmergency = nearestCode
        ? await store.getActiveEmergencyForVolcano(
            nearestCode,
            device.id,
            nowDate,
          )
        : null;
      let activeEmergency =
        (rawEmergency && (inHazardZone || rawEmergency.my_state !== null)
          ? rawEmergency
          : null) ??
        (await store.getActiveBroadcastDrill?.(device.id, nowDate)) ??
        null;

      // Evaluasi anti-status-basi (evaluateEmergencyMobility) jika ada emergency state aktif
      if (activeEmergency) {
        const existingEmergency = await store.getEmergencyState(device.id);
        if (
          existingEmergency &&
          existingEmergency.incidentRef === activeEmergency.incident_ref
        ) {
          const mobility = evaluateEmergencyMobility({
            reportedStatus: existingEmergency.reportedStatus,
            anchorLat: existingEmergency.anchorLat,
            anchorLng: existingEmergency.anchorLng,
            anchorDistanceKm: existingEmergency.anchorDistanceKm,
            newLat: lat,
            newLng: lng,
            newDistanceKm: riskProfile.volcano?.distance_km ?? null,
            primaryRadiusKm: riskProfile.exclusion.primary_radius_km,
            inSectorWarning: riskProfile.exclusion.in_sector_warning,
          });

          const updatedState = await store.upsertEmergencyState({
            ...existingEmergency,
            mobilityState: mobility.mobilityState,
            displacementM: mobility.displacementM,
          });

          activeEmergency = {
            ...activeEmergency,
            my_state: {
              reported_status: updatedState.reportedStatus,
              mobility_state: updatedState.mobilityState,
              displacement_m: updatedState.displacementM,
              reported_at: updatedState.reportedAt.toISOString(),
            },
            prompt_reconfirm: mobility.promptReconfirm,
          };
        }

        if (nearestCode && options.onPinUpdated) {
          await options.onPinUpdated({
            volcanoCode: nearestCode,
            deviceId: device.id,
            publicTag: device.publicTag,
            reason: "location",
          });
        }
      }

      const latestVolcanoFetchedAt =
        volcanoes.find((v) => v.code === riskProfile.volcano?.code)?.fetchedAt ??
        nowDate;

      return c.json({
        risk_profile: riskProfile,
        active_emergency: activeEmergency,
        sources: await loadSources(latestVolcanoFetchedAt),
      });
    },
  );

  router.post(
    "/emergency-response",
    zValidator("json", emergencyResponseBodySchema, (result, c) => {
      if (!result.success) {
        const msg =
          result.error.issues[0]?.message ??
          "Data respons darurat tidak valid.";
        return c.json({ error: "VALIDATION_ERROR", message: msg }, 400);
      }
    }),
    async (c) => {
      const rawToken = readSessionCookie(c, "citizen", isProd);
      if (!rawToken) {
        return c.json(
          {
            error: "UNAUTHORIZED",
            message: "Perangkat belum terdaftar.",
          },
          401,
        );
      }

      let device = await store.findDeviceByTokenHash(
        hashSessionToken(rawToken),
      );
      if (!device) {
        return c.json(
          {
            error: "UNAUTHORIZED",
            message: "Sesi perangkat warga tidak valid.",
          },
          401,
        );
      }

      const body = c.req.valid("json");
      const nowDate = new Date(now());

      // Jika koordinat baru ikut dikirim, perbarui lokasi perangkat lebih dulu
      if (body.lat !== undefined && body.lng !== undefined) {
        const volcanoes = await store.listVolcanoesWithRecommendations();
        const rp = riskBuilder({
          lat: body.lat,
          lng: body.lng,
          volcanoes,
          geohazardPayload: null,
        });
        const nearestCode =
          rp.within_volcano_area && rp.volcano ? rp.volcano.code : null;
        const updatedDevice = await store.updateDeviceLocation(device.id, {
          nearestVolcanoCode: nearestCode,
          lat: body.lat,
          lng: body.lng,
          accuracyM: body.accuracy_m ?? null,
          distanceKm: rp.volcano?.distance_km ?? null,
          bearingDeg: rp.volcano?.bearing_deg ?? null,
          sectorName: rp.volcano?.sector_name ?? null,
          insidePrimaryZone: rp.exclusion.inside_primary_zone,
          inSectorWarning: rp.exclusion.in_sector_warning,
          gridKey: rp.grid_key,
          locationUpdatedAt: nowDate,
          lastSeenAt: nowDate,
        });
        if (updatedDevice) {
          device = updatedDevice;
        }
        if (options.onLocationChanged) {
          await options.onLocationChanged({
            deviceId: device.id,
            volcanoCode: nearestCode,
            inHazardZone:
              rp.exclusion.inside_primary_zone ||
              rp.exclusion.in_sector_warning,
          });
        }
      }

      const volcanoCode =
        device.nearestVolcanoCode ??
        body.incident_ref.match(/^LIVE-L4-([A-Z0-9]{2,6})-/)?.[1] ??
        "UNKNOWN";

      const isNeedHelp = body.status === "need_help";
      const savedState = await store.upsertEmergencyState({
        deviceId: device.id,
        volcanoCode,
        incidentRef: body.incident_ref,
        reportedStatus: body.status,
        reportedAt: nowDate,
        anchorLat: isNeedHelp ? device.lat : null,
        anchorLng: isNeedHelp ? device.lng : null,
        anchorDistanceKm: isNeedHelp ? device.distanceKm : null,
        mobilityState: "stationary",
        displacementM: 0,
        reconfirmedAt: nowDate,
      });

      if (volcanoCode !== "UNKNOWN" && options.onPinUpdated) {
        await options.onPinUpdated({
          volcanoCode,
          deviceId: device.id,
          publicTag: device.publicTag,
          reason: "emergency_response",
        });
      }

      return c.json({
        emergency_state: {
          volcano_code: savedState.volcanoCode,
          incident_ref: savedState.incidentRef,
          reported_status: savedState.reportedStatus,
          reported_at: savedState.reportedAt.toISOString(),
          anchor_lat: savedState.anchorLat,
          anchor_lng: savedState.anchorLng,
          anchor_distance_km: savedState.anchorDistanceKm,
          mobility_state: savedState.mobilityState,
          displacement_m: savedState.displacementM,
          reconfirmed_at: savedState.reconfirmedAt.toISOString(),
        },
        sources: await loadSources(nowDate),
      });
    },
  );

  router.post(
    "/push-subscribe",
    zValidator("json", pushSubscribeBodySchema, (result, c) => {
      if (!result.success) {
        const msg =
          result.error.issues[0]?.message ??
          "Data langganan Web Push (VAPID) tidak valid.";
        return c.json({ error: "VALIDATION_ERROR", message: msg }, 400);
      }
    }),
    async (c) => {
      const device = await resolveAuthenticatedDevice(
        readSessionCookie(c, "citizen", isProd),
      );
      if (!device) {
        return c.json(
          {
            error: "UNAUTHORIZED",
            message:
              "Perangkat belum terdaftar atau sesi warga tidak valid.",
          },
          401,
        );
      }

      const body = c.req.valid("json");
      const nowDate = new Date(now());
      const subscription =
        "fcm_token" in body
          ? {
              endpoint: `${FCM_ENDPOINT_PREFIX}${body.fcm_token}`,
              p256dh: "fcm",
              auth: "fcm",
            }
          : {
              endpoint: body.endpoint,
              p256dh: body.keys.p256dh,
              auth: body.keys.auth,
            };
      const updated = await store.savePushSubscription(
        device.id,
        subscription,
        nowDate,
      );
      if (!updated) {
        return c.json(
          {
            error: "UNAUTHORIZED",
            message: "Perangkat tidak ditemukan.",
          },
          401,
        );
      }

      return c.json({
        subscribed: true,
        vapid_enabled: resolveVapidConfig() !== null,
        device: serializeDevice(updated),
        sources: await loadSources(nowDate),
      });
    },
  );

  router.delete("/push-subscribe", async (c) => {
    const device = await resolveAuthenticatedDevice(
      readSessionCookie(c, "citizen", isProd),
    );
    if (!device) {
      return c.json(
        {
          error: "UNAUTHORIZED",
          message: "Perangkat belum terdaftar atau sesi warga tidak valid.",
        },
        401,
      );
    }

    await store.clearPushSubscription(device.id);
    const nowDate = new Date(now());
    return c.json({
      subscribed: false,
      sources: await loadSources(nowDate),
    });
  });

  router.delete("/data", async (c) => {
    const rawToken = readSessionCookie(c, "citizen", isProd);
    if (rawToken) {
      const device = await store.findDeviceByTokenHash(
        hashSessionToken(rawToken),
      );
      if (device) {
        lastLocationSubmitAt.delete(device.id);
        await store.deleteDevice(device.id);
      }
    }

    clearSessionCookie(c, "citizen", isProd);
    return c.body(null, 204);
  });

  return router;
}
