import { randomBytes } from "node:crypto";
import { zValidator } from "@hono/zod-validator";
import {
  accuracyMSchema,
  CIRCLE_CODE_ALPHABET,
  indonesiaLatSchema,
  indonesiaLngSchema,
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

    const activeEmergency = device.nearestVolcanoCode
      ? await store.getActiveEmergencyForVolcano(
          device.nearestVolcanoCode,
          device.id,
          new Date(now()),
        )
      : null;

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

      const activeEmergency = nearestCode
        ? await store.getActiveEmergencyForVolcano(
            nearestCode,
            device.id,
            nowDate,
          )
        : null;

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
