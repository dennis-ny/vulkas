import type { VulnerabilityCategory } from "@prisma/client";
import { volcanoCodeSchema } from "@vulkas/shared";
import { Hono } from "hono";
import { buildSources } from "../../magma/sources";
import {
  isProductionCookieMode,
  requireOperator,
  type VulkasSessionVariables,
} from "../../middleware";
import {
  classifyOperatorBucket,
  classifySignalFreshness,
  type OperatorPriorityBucket,
} from "../citizen/mobility";
import {
  createOperatorSessionMiddleware,
  type OperatorRoutesOptions,
} from "./auth";
import {
  createPrismaOperatorRadarStore,
  DRILL_BANNER_TEXT,
  isRadarPrivacyLocked,
  resolveActiveIncidentRef,
  type EvacuationDrillRecord,
  type OperatorRadarStore,
} from "./radar-store";

export interface OperatorRadarRoutesOptions extends OperatorRoutesOptions {
  radarStore?: OperatorRadarStore;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === "object" && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function extractZonesAndPrimaryRadius(
  extracted: Record<string, unknown> | null,
): { zones: unknown[]; primaryRadiusKm: number | null } {
  if (!extracted) {
    return { zones: [], primaryRadiusKm: null };
  }

  const zones = Array.isArray(extracted.zones) ? extracted.zones : [];
  let primaryRadiusKm: number | null =
    typeof extracted.main_radius_km === "number" &&
    Number.isFinite(extracted.main_radius_km)
      ? extracted.main_radius_km
      : null;

  if (primaryRadiusKm === null) {
    for (const raw of zones) {
      const z = asRecord(raw);
      if (!z) continue;
      const r = z.radius_km;
      if (typeof r !== "number" || !Number.isFinite(r) || r <= 0) continue;
      const dirs = Array.isArray(z.directions)
        ? z.directions
        : Array.isArray(z.sectors)
          ? z.sectors
          : [];
      const isCircle =
        z.type === "circle" ||
        (z.type === undefined && dirs.length === 0 && !z.along);
      if (isCircle && (primaryRadiusKm === null || r > primaryRadiusKm)) {
        primaryRadiusKm = r;
      }
    }
  }

  return { zones, primaryRadiusKm };
}

function extractGeohazardTags(payload: Record<string, unknown> | null): {
  krb_level: string | null;
  landslide_class: string | null;
} {
  const geoVolcano = asRecord(payload?.volcano);
  const geoGm = asRecord(payload?.ground_movement);

  const krb_level =
    typeof geoVolcano?.indga === "string" || typeof geoVolcano?.indga === "number"
      ? `KRB ${geoVolcano.indga}`
      : null;
  const landslide_class =
    typeof geoGm?.unsur === "string" ? geoGm.unsur : null;

  return { krb_level, landslide_class };
}

function serializeActiveDrill(drill: EvacuationDrillRecord | null) {
  if (!drill) return null;
  return {
    id: drill.id,
    incident_ref: `DRILL-${drill.id}`,
    is_drill: true as const,
    banner_text: DRILL_BANNER_TEXT,
    started_at: drill.startedAt.toISOString(),
    expires_at: drill.expiresAt.toISOString(),
    triggered_by: drill.triggeredBy,
    triggered_by_name: drill.triggeredByName,
  };
}

export function createOperatorRadarRoutes(
  options: OperatorRadarRoutesOptions = {},
) {
  const radarStore = options.radarStore ?? createPrismaOperatorRadarStore();
  const isProd = options.isProd ?? isProductionCookieMode();
  const now = options.now ?? (() => Date.now());

  const router = new Hono<{
    Variables: Partial<VulkasSessionVariables> & {
      operatorTokenHash?: Buffer | null;
    };
  }>();

  // C-RADAR-01: Seluruh endpoint /api/operator/radar/* wajib sesi login operator aktif
  router.use(
    "*",
    createOperatorSessionMiddleware({
      store: options.store,
      isProd,
      now,
    }),
  );
  router.use("*", requireOperator());

  async function loadSources(updatedAt?: Date | null) {
    const staleSources = await radarStore.getStaleSources();
    return buildSources({
      updatedAt: updatedAt ?? new Date(now()),
      staleSources,
    });
  }

  // PENTING: /overview didaftarkan sebelum /:volcanoCode
  router.get("/overview", async (c) => {
    const nowDate = new Date(now());
    const rows = await radarStore.listRadarOverview(nowDate);

    let latestFetched: Date | null = null;
    let totalDevices24h = 0;
    let activeAlertsTotal = 0;
    let activeDrillsCount = 0;

    const mapped = rows
      .map((row) => {
        const v = row.volcano;
        if (!latestFetched || v.fetchedAt.getTime() > latestFetched.getTime()) {
          latestFetched = v.fetchedAt;
        }
        totalDevices24h += row.totalDevices24h;

        const privacyLocked = isRadarPrivacyLocked(v);
        const isCritical =
          v.statusLevel >= 3 || v.hasVen24h || v.activeDrill !== null;

        if (v.statusLevel >= 4 || v.activeDrill !== null) {
          activeAlertsTotal += 1;
        }
        if (v.activeDrill !== null) {
          activeDrillsCount += 1;
        }

        return {
          code: v.code,
          name: v.name,
          regency: v.regency,
          province: v.province,
          lat: v.lat,
          lng: v.lng,
          official_status_level: v.statusLevel,
          official_status_label: v.statusLabel,
          status_since: v.statusSince
            ? v.statusSince.toISOString().slice(0, 10)
            : null,
          has_ven_24h: v.hasVen24h,
          privacy_locked: privacyLocked,
          is_critical: isCritical,
          active_drill: serializeActiveDrill(v.activeDrill),
          total_devices_24h: row.totalDevices24h,
          vulnerable_count_24h: row.vulnerableCount24h,
        };
      })
      .filter((item) => item.total_devices_24h > 0 || item.is_critical)
      .sort((a, b) => {
        const aDrill = a.active_drill ? 1 : 0;
        const bDrill = b.active_drill ? 1 : 0;
        if (aDrill !== bDrill) return bDrill - aDrill;
        if (a.official_status_level !== b.official_status_level) {
          return b.official_status_level - a.official_status_level;
        }
        if (a.has_ven_24h !== b.has_ven_24h) {
          return Number(b.has_ven_24h) - Number(a.has_ven_24h);
        }
        return b.total_devices_24h - a.total_devices_24h;
      });

    const criticalVolcanoes = mapped.filter((item) => item.is_critical);
    const sources = await loadSources(latestFetched);

    return c.json({
      volcanoes: mapped,
      critical_volcanoes: criticalVolcanoes,
      active_alerts_total: activeAlertsTotal,
      active_drills_count: activeDrillsCount,
      total_devices_24h: totalDevices24h,
      sources,
    });
  });

  router.get("/:volcanoCode", async (c) => {
    const parsedCode = volcanoCodeSchema.safeParse(c.req.param("volcanoCode"));
    if (!parsedCode.success) {
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message:
            "Kode gunung api tidak valid (harus 2–6 karakter huruf besar atau angka).",
        },
        400,
      );
    }

    const nowDate = new Date(now());
    const data = await radarStore.getVolcanoRadar(parsedCode.data, nowDate);
    if (!data) {
      return c.json(
        {
          error: "VOLCANO_NOT_FOUND",
          message: `Gunung api dengan kode ${parsedCode.data} tidak ditemukan.`,
        },
        404,
      );
    }

    const { volcano, devices24h } = data;
    const privacyLocked = isRadarPrivacyLocked(volcano);
    const { zones, primaryRadiusKm } = extractZonesAndPrimaryRadius(
      volcano.latestRecommendation?.extracted ?? null,
    );

    const summary = {
      total_devices_24h: devices24h.length,
      vulnerable_count_24h: devices24h.filter(
        (d) => d.vulnerability !== "general",
      ).length,
    };

    const volcanoMeta = {
      code: volcano.code,
      name: volcano.name,
      regency: volcano.regency,
      province: volcano.province,
      lat: volcano.lat,
      lng: volcano.lng,
      official_status_level: volcano.statusLevel,
      official_status_label: volcano.statusLabel,
      status_since: volcano.statusSince
        ? volcano.statusSince.toISOString().slice(0, 10)
        : null,
      has_ven_24h: volcano.hasVen24h,
      primary_radius_km: primaryRadiusKm,
      zones,
      recommendation_text: volcano.latestRecommendation?.recommendation ?? null,
      recommendation_published_at: volcano.latestRecommendation
        ? volcano.latestRecommendation.publishedAt.toISOString()
        : null,
    };

    const sources = await loadSources(volcano.fetchedAt);

    // C-RADAR-02: Kunci Privasi Server-Side untuk Level I–II tanpa VEN 24 jam & tanpa Drill
    if (privacyLocked) {
      return c.json({
        privacy_locked: true,
        volcano: volcanoMeta,
        active_incident_ref: null,
        active_drill: null,
        summary,
        stats: null,
        pins: [],
        sources,
      });
    }

    const activeIncidentRef = resolveActiveIncidentRef(volcano, nowDate);

    const byBucket: Record<OperatorPriorityBucket, number> = {
      need_help_active: 0,
      need_help_stale: 0,
      moving_or_evacuating: 0,
      safe_or_exited: 0,
      unresponsive: 0,
    };
    const byVulnerability: Record<VulnerabilityCategory, number> = {
      general: 0,
      elderly: 0,
      disability: 0,
      pregnant: 0,
    };
    const byFreshness = { live: 0, stale: 0 };
    let insidePrimaryCount = 0;
    let inSectorCount = 0;

    const pins = devices24h
      .filter(
        (d): d is typeof d & { lat: number; lng: number } =>
          d.lat !== null && d.lng !== null,
      )
      .map((d) => {
        const { ageSeconds, freshness } = classifySignalFreshness(
          d.locationUpdatedAt,
          nowDate,
        );
        const matchingState =
          activeIncidentRef !== null &&
          d.emergencyState !== null &&
          d.emergencyState.incidentRef === activeIncidentRef
            ? d.emergencyState
            : null;

        const effectiveBucket = classifyOperatorBucket({
          activeIncidentRef,
          emergencyState: matchingState,
          freshness,
        });

        byBucket[effectiveBucket] += 1;
        byVulnerability[d.vulnerability] += 1;
        byFreshness[freshness] += 1;
        if (d.insidePrimaryZone) insidePrimaryCount += 1;
        if (d.inSectorWarning) inSectorCount += 1;

        const geoTags = extractGeohazardTags(d.geohazardPayload);

        return {
          public_tag: d.publicTag,
          vulnerability: d.vulnerability,
          lat: d.lat,
          lng: d.lng,
          accuracy_m: d.accuracyM,
          distance_km: d.distanceKm,
          bearing_deg: d.bearingDeg,
          sector_name: d.sectorName,
          inside_primary_zone: d.insidePrimaryZone,
          in_sector_warning: d.inSectorWarning,
          krb_level: geoTags.krb_level,
          landslide_class: geoTags.landslide_class,
          freshness,
          location_age_sec: Number.isFinite(ageSeconds) ? ageSeconds : null,
          location_updated_at: d.locationUpdatedAt
            ? d.locationUpdatedAt.toISOString()
            : null,
          emergency: {
            reported_status: matchingState?.reportedStatus ?? null,
            mobility_state: matchingState?.mobilityState ?? null,
            displacement_m: matchingState?.displacementM ?? 0,
            effective_bucket: effectiveBucket,
            reported_at: matchingState
              ? matchingState.reportedAt.toISOString()
              : null,
          },
        };
      });

    return c.json({
      privacy_locked: false,
      volcano: volcanoMeta,
      active_incident_ref: activeIncidentRef,
      active_drill: serializeActiveDrill(volcano.activeDrill),
      summary,
      stats: {
        by_bucket: byBucket,
        by_vulnerability: byVulnerability,
        by_freshness: byFreshness,
        inside_primary_zone: insidePrimaryCount,
        in_sector_warning: inSectorCount,
      },
      pins,
      sources,
    });
  });

  return router;
}
