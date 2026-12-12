import { randomUUID } from "node:crypto";
import type {
  EmergencyMobilityState,
  EmergencyReportedStatus,
  Prisma,
  PrismaClient,
  VulnerabilityCategory,
} from "@prisma/client";
import { prisma } from "../../db";

export const RADAR_LOOKBACK_MS = 24 * 60 * 60 * 1000; // 24 jam
export const DRILL_BANNER_TEXT =
  "SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA";

export type DrillDurationMinutes = 5 | 10 | 15;

export interface RadarRecommendationSummary {
  source: string;
  sourceRef: string;
  publishedAt: Date;
  recommendation: string;
  extracted: Record<string, unknown> | null;
  extractionStatus: string;
}

export interface EvacuationDrillRecord {
  id: string;
  volcanoCode: string;
  triggeredBy: string;
  triggeredByName: string | null;
  startedAt: Date;
  expiresAt: Date;
  stoppedAt: Date | null;
}

export interface RadarVolcanoRecord {
  code: string;
  name: string;
  regency: string | null;
  province: string | null;
  lat: number;
  lng: number;
  statusLevel: number;
  statusLabel: string;
  statusSince: Date | null;
  fetchedAt: Date;
  latestRecommendation: RadarRecommendationSummary | null;
  hasVen24h: boolean;
  activeDrill: EvacuationDrillRecord | null;
}

export interface RadarCitizenEmergencyRecord {
  incidentRef: string;
  reportedStatus: EmergencyReportedStatus;
  reportedAt: Date;
  anchorLat: number | null;
  anchorLng: number | null;
  anchorDistanceKm: number | null;
  mobilityState: EmergencyMobilityState;
  displacementM: number;
  reconfirmedAt: Date;
}

export interface RadarCitizenDeviceRecord {
  id: string;
  publicTag: string;
  vulnerability: VulnerabilityCategory;
  nearestVolcanoCode: string | null;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  distanceKm: number | null;
  bearingDeg: number | null;
  sectorName: string | null;
  insidePrimaryZone: boolean;
  inSectorWarning: boolean;
  gridKey: string | null;
  locationUpdatedAt: Date | null;
  lastSeenAt: Date;
  emergencyState: RadarCitizenEmergencyRecord | null;
  geohazardPayload: Record<string, unknown> | null;
}

export interface RadarOverviewRow {
  volcano: RadarVolcanoRecord;
  totalDevices24h: number;
  vulnerableCount24h: number;
}

export interface StartDrillResult {
  drill: EvacuationDrillRecord;
  volcano: {
    code: string;
    name: string;
    statusLevel: number;
    statusLabel: string;
  };
  closedDrillIds: string[];
}

export interface StopDrillResult {
  drill: EvacuationDrillRecord;
  volcano: {
    code: string;
    name: string;
    statusLevel: number;
    statusLabel: string;
  };
  alreadyStopped: boolean;
}

export interface OperatorRadarStore {
  listRadarOverview(now: Date): Promise<RadarOverviewRow[]>;
  getVolcanoRadar(
    volcanoCode: string,
    now: Date,
  ): Promise<{
    volcano: RadarVolcanoRecord;
    devices24h: RadarCitizenDeviceRecord[];
  } | null>;
  startDrill(input: {
    volcanoCode: string;
    triggeredBy: string;
    triggeredByName?: string | null;
    durationMinutes: DrillDurationMinutes;
    now: Date;
  }): Promise<StartDrillResult | null>;
  stopDrill(input: {
    drillId: string;
    stoppedBy: string;
    now: Date;
  }): Promise<StopDrillResult | null>;
  getStaleSources(): Promise<string[]>;
}

function asJsonRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function isRadarPrivacyLocked(volcano: {
  statusLevel: number;
  hasVen24h: boolean;
  activeDrill: EvacuationDrillRecord | null;
}): boolean {
  return (
    volcano.statusLevel <= 2 &&
    !volcano.hasVen24h &&
    volcano.activeDrill === null
  );
}

export function resolveActiveIncidentRef(
  volcano: {
    code: string;
    statusLevel: number;
    statusSince: Date | null;
    activeDrill: EvacuationDrillRecord | null;
  },
  now: Date,
): string | null {
  if (volcano.activeDrill) {
    return `DRILL-${volcano.activeDrill.id}`;
  }
  if (volcano.statusLevel >= 4) {
    const since = volcano.statusSince
      ? volcano.statusSince.toISOString().slice(0, 10)
      : now.toISOString().slice(0, 10);
    return `LIVE-L4-${volcano.code}-${since}`;
  }
  return null;
}

export function createPrismaOperatorRadarStore(
  db: PrismaClient = prisma,
): OperatorRadarStore {
  return {
    async listRadarOverview(now) {
      const cutoff24h = new Date(now.getTime() - RADAR_LOOKBACK_MS);

      const [volcanoes, activeDrills, recentVenRecs, deviceGroups] =
        await Promise.all([
          db.volcano.findMany({
            include: {
              recommendations: {
                orderBy: { publishedAt: "desc" },
              },
            },
          }),
          db.evacuationDrill.findMany({
            where: {
              stoppedAt: null,
              expiresAt: { gt: now },
            },
            orderBy: { startedAt: "desc" },
            include: {
              operator: {
                select: { displayName: true },
              },
            },
          }),
          db.recommendation.findMany({
            where: {
              category: "VEN",
              publishedAt: { gte: cutoff24h },
              volcanoCode: { not: null },
            },
            select: { volcanoCode: true },
          }),
          db.citizenDevice.groupBy({
            by: ["nearestVolcanoCode", "vulnerability"],
            where: {
              nearestVolcanoCode: { not: null },
              locationUpdatedAt: { gte: cutoff24h },
            },
            _count: { _all: true },
          }),
        ]);

      const activeDrillByVolcano = new Map<string, EvacuationDrillRecord>();
      for (const d of activeDrills) {
        if (!activeDrillByVolcano.has(d.volcanoCode)) {
          activeDrillByVolcano.set(d.volcanoCode, {
            id: d.id,
            volcanoCode: d.volcanoCode,
            triggeredBy: d.triggeredBy,
            triggeredByName: d.operator.displayName,
            startedAt: d.startedAt,
            expiresAt: d.expiresAt,
            stoppedAt: d.stoppedAt,
          });
        }
      }

      const venVolcanoCodes = new Set<string>();
      for (const r of recentVenRecs) {
        if (r.volcanoCode) venVolcanoCodes.add(r.volcanoCode);
      }

      const countsByVolcano = new Map<
        string,
        { total: number; vulnerable: number }
      >();
      for (const grp of deviceGroups) {
        if (!grp.nearestVolcanoCode) continue;
        const curr = countsByVolcano.get(grp.nearestVolcanoCode) ?? {
          total: 0,
          vulnerable: 0,
        };
        curr.total += grp._count._all;
        if (grp.vulnerability !== "general") {
          curr.vulnerable += grp._count._all;
        }
        countsByVolcano.set(grp.nearestVolcanoCode, curr);
      }

      return volcanoes.map((v) => {
        const latestRec = v.recommendations[0] ?? null;
        const hasVenFromVolcanoRec = v.recommendations.some(
          (rec) =>
            rec.source.toUpperCase() === "VEN" &&
            rec.publishedAt.getTime() >= cutoff24h.getTime(),
        );
        const counts = countsByVolcano.get(v.code) ?? {
          total: 0,
          vulnerable: 0,
        };

        return {
          volcano: {
            code: v.code,
            name: v.name,
            regency: v.regency,
            province: v.province,
            lat: v.lat,
            lng: v.lng,
            statusLevel: v.statusLevel,
            statusLabel: v.statusLabel,
            statusSince: v.statusSince,
            fetchedAt: v.fetchedAt,
            latestRecommendation: latestRec
              ? {
                  source: latestRec.source,
                  sourceRef: latestRec.sourceRef,
                  publishedAt: latestRec.publishedAt,
                  recommendation: latestRec.recommendation,
                  extracted: asJsonRecord(latestRec.extracted),
                  extractionStatus: latestRec.extractionStatus,
                }
              : null,
            hasVen24h: hasVenFromVolcanoRec || venVolcanoCodes.has(v.code),
            activeDrill: activeDrillByVolcano.get(v.code) ?? null,
          },
          totalDevices24h: counts.total,
          vulnerableCount24h: counts.vulnerable,
        };
      });
    },

    async getVolcanoRadar(volcanoCode, now) {
      const cutoff24h = new Date(now.getTime() - RADAR_LOOKBACK_MS);

      const volcano = await db.volcano.findUnique({
        where: { code: volcanoCode },
        include: {
          recommendations: {
            orderBy: { publishedAt: "desc" },
          },
        },
      });
      if (!volcano) return null;

      const [activeDrillRow, venCount, devices] = await Promise.all([
        db.evacuationDrill.findFirst({
          where: {
            volcanoCode,
            stoppedAt: null,
            expiresAt: { gt: now },
          },
          orderBy: { startedAt: "desc" },
          include: {
            operator: { select: { displayName: true } },
          },
        }),
        db.recommendation.count({
          where: {
            category: "VEN",
            volcanoCode,
            publishedAt: { gte: cutoff24h },
          },
        }),
        db.citizenDevice.findMany({
          where: {
            nearestVolcanoCode: volcanoCode,
            locationUpdatedAt: { gte: cutoff24h },
          },
          include: {
            emergencyState: true,
          },
          orderBy: { locationUpdatedAt: "desc" },
        }),
      ]);

      const gridKeys = Array.from(
        new Set(
          devices
            .map((d) => d.gridKey)
            .filter((k): k is string => typeof k === "string" && k.length > 0),
        ),
      );
      const geoRows =
        gridKeys.length > 0
          ? await db.geohazardCache.findMany({
              where: { gridKey: { in: gridKeys } },
            })
          : [];
      const geoByGridKey = new Map<string, Record<string, unknown> | null>(
        geoRows.map((g) => [g.gridKey, asJsonRecord(g.payload)]),
      );

      const latestRec = volcano.recommendations[0] ?? null;
      const hasVenFromVolcanoRec = volcano.recommendations.some(
        (rec) =>
          rec.source.toUpperCase() === "VEN" &&
          rec.publishedAt.getTime() >= cutoff24h.getTime(),
      );

      const radarVolcano: RadarVolcanoRecord = {
        code: volcano.code,
        name: volcano.name,
        regency: volcano.regency,
        province: volcano.province,
        lat: volcano.lat,
        lng: volcano.lng,
        statusLevel: volcano.statusLevel,
        statusLabel: volcano.statusLabel,
        statusSince: volcano.statusSince,
        fetchedAt: volcano.fetchedAt,
        latestRecommendation: latestRec
          ? {
              source: latestRec.source,
              sourceRef: latestRec.sourceRef,
              publishedAt: latestRec.publishedAt,
              recommendation: latestRec.recommendation,
              extracted: asJsonRecord(latestRec.extracted),
              extractionStatus: latestRec.extractionStatus,
            }
          : null,
        hasVen24h: hasVenFromVolcanoRec || venCount > 0,
        activeDrill: activeDrillRow
          ? {
              id: activeDrillRow.id,
              volcanoCode: activeDrillRow.volcanoCode,
              triggeredBy: activeDrillRow.triggeredBy,
              triggeredByName: activeDrillRow.operator.displayName,
              startedAt: activeDrillRow.startedAt,
              expiresAt: activeDrillRow.expiresAt,
              stoppedAt: activeDrillRow.stoppedAt,
            }
          : null,
      };

      const devices24h: RadarCitizenDeviceRecord[] = devices.map((d) => ({
        id: d.id,
        publicTag: d.publicTag,
        vulnerability: d.vulnerability,
        nearestVolcanoCode: d.nearestVolcanoCode,
        lat: d.lat,
        lng: d.lng,
        accuracyM: d.accuracyM,
        distanceKm: d.distanceKm,
        bearingDeg: d.bearingDeg,
        sectorName: d.sectorName,
        insidePrimaryZone: d.insidePrimaryZone,
        inSectorWarning: d.inSectorWarning,
        gridKey: d.gridKey,
        locationUpdatedAt: d.locationUpdatedAt,
        lastSeenAt: d.lastSeenAt,
        emergencyState: d.emergencyState
          ? {
              incidentRef: d.emergencyState.incidentRef,
              reportedStatus: d.emergencyState.reportedStatus,
              reportedAt: d.emergencyState.reportedAt,
              anchorLat: d.emergencyState.anchorLat,
              anchorLng: d.emergencyState.anchorLng,
              anchorDistanceKm: d.emergencyState.anchorDistanceKm,
              mobilityState: d.emergencyState.mobilityState,
              displacementM: d.emergencyState.displacementM,
              reconfirmedAt: d.emergencyState.reconfirmedAt,
            }
          : null,
        geohazardPayload: d.gridKey
          ? (geoByGridKey.get(d.gridKey) ?? null)
          : null,
      }));

      return { volcano: radarVolcano, devices24h };
    },

    async startDrill(input) {
      return db.$transaction(async (tx) => {
        // C-RADAR-03: Hanya membaca tabel volcanoes — DILARANG mengubah status_level!
        const volcano = await tx.volcano.findUnique({
          where: { code: input.volcanoCode },
        });
        if (!volcano) return null;

        const existingActive = await tx.evacuationDrill.findMany({
          where: {
            volcanoCode: input.volcanoCode,
            stoppedAt: null,
            expiresAt: { gt: input.now },
          },
          select: { id: true },
        });
        const closedDrillIds = existingActive.map((d) => d.id);

        if (closedDrillIds.length > 0) {
          await tx.evacuationDrill.updateMany({
            where: { id: { in: closedDrillIds } },
            data: { stoppedAt: input.now },
          });
        }

        const expiresAt = new Date(
          input.now.getTime() + input.durationMinutes * 60_000,
        );
        const created = await tx.evacuationDrill.create({
          data: {
            volcanoCode: input.volcanoCode,
            triggeredBy: input.triggeredBy,
            startedAt: input.now,
            expiresAt,
          },
          include: {
            operator: { select: { displayName: true } },
          },
        });

        await tx.auditLog.create({
          data: {
            operatorId: input.triggeredBy,
            action: "drill.started",
            target: created.id,
            detail: {
              volcano_code: input.volcanoCode,
              duration_minutes: input.durationMinutes,
              expires_at: expiresAt.toISOString(),
              closed_drill_ids: closedDrillIds,
            } as Prisma.InputJsonValue,
          },
        });

        return {
          drill: {
            id: created.id,
            volcanoCode: created.volcanoCode,
            triggeredBy: created.triggeredBy,
            triggeredByName: created.operator.displayName,
            startedAt: created.startedAt,
            expiresAt: created.expiresAt,
            stoppedAt: created.stoppedAt,
          },
          volcano: {
            code: volcano.code,
            name: volcano.name,
            statusLevel: volcano.statusLevel,
            statusLabel: volcano.statusLabel,
          },
          closedDrillIds,
        };
      });
    },

    async stopDrill(input) {
      return db.$transaction(async (tx) => {
        const existing = await tx.evacuationDrill.findUnique({
          where: { id: input.drillId },
          include: {
            volcano: true,
            operator: { select: { displayName: true } },
          },
        });
        if (!existing) return null;

        const alreadyStopped = existing.stoppedAt !== null;
        const stoppedAt = existing.stoppedAt ?? input.now;

        if (!alreadyStopped) {
          await tx.evacuationDrill.update({
            where: { id: existing.id },
            data: { stoppedAt },
          });
        }

        await tx.auditLog.create({
          data: {
            operatorId: input.stoppedBy,
            action: "drill.stopped",
            target: existing.id,
            detail: {
              volcano_code: existing.volcanoCode,
              already_stopped: alreadyStopped,
            } as Prisma.InputJsonValue,
          },
        });

        return {
          drill: {
            id: existing.id,
            volcanoCode: existing.volcanoCode,
            triggeredBy: existing.triggeredBy,
            triggeredByName: existing.operator.displayName,
            startedAt: existing.startedAt,
            expiresAt: existing.expiresAt,
            stoppedAt,
          },
          volcano: {
            code: existing.volcano.code,
            name: existing.volcano.name,
            statusLevel: existing.volcano.statusLevel,
            statusLabel: existing.volcano.statusLabel,
          },
          alreadyStopped,
        };
      });
    },

    async getStaleSources() {
      const rows = await db.syncState.findMany({
        where: { consecutiveFails: { gte: 2 } },
        select: { job: true },
        orderBy: { job: "asc" },
      });
      return rows.map((r) => r.job);
    },
  };
}

// ============================================================================
// In-Memory Store untuk Unit & Integrasi Test Deterministik
// ============================================================================

export interface MemoryAuditEntry {
  at: Date;
  operatorId: string | null;
  action: string;
  target: string | null;
  detail: Record<string, unknown> | null;
}

export interface MemoryRadarVolcanoInput {
  code: string;
  name: string;
  regency?: string | null;
  province?: string | null;
  lat: number;
  lng: number;
  statusLevel: number;
  statusLabel: string;
  statusSince?: Date | null;
  fetchedAt?: Date;
  latestRecommendation?: RadarRecommendationSummary | null;
  venPublishedAt?: Date | null;
}

export interface MemoryOperatorRadarStore extends OperatorRadarStore {
  seedVolcano(volcano: MemoryRadarVolcanoInput): void;
  seedDevice(device: Omit<RadarCitizenDeviceRecord, "geohazardPayload">): void;
  seedGeohazard(gridKey: string, payload: Record<string, unknown>): void;
  setStaleSources(sources: string[]): void;
  getVolcanoSnapshot(code: string): MemoryRadarVolcanoInput | undefined;
  getAuditLogs(): MemoryAuditEntry[];
}

export function createMemoryOperatorRadarStore(): MemoryOperatorRadarStore {
  const volcanoes = new Map<string, MemoryRadarVolcanoInput>();
  const devices = new Map<string, Omit<RadarCitizenDeviceRecord, "geohazardPayload">>();
  const geohazard = new Map<string, Record<string, unknown>>();
  const drills = new Map<string, EvacuationDrillRecord>();
  const auditLogs: MemoryAuditEntry[] = [];
  let staleSources: string[] = [];

  function findActiveDrill(volcanoCode: string, now: Date): EvacuationDrillRecord | null {
    let latest: EvacuationDrillRecord | null = null;
    for (const d of drills.values()) {
      if (
        d.volcanoCode === volcanoCode &&
        d.stoppedAt === null &&
        d.expiresAt.getTime() > now.getTime()
      ) {
        if (!latest || d.startedAt.getTime() > latest.startedAt.getTime()) {
          latest = d;
        }
      }
    }
    return latest;
  }

  function buildRadarVolcano(
    v: MemoryRadarVolcanoInput,
    now: Date,
  ): RadarVolcanoRecord {
    const cutoff24h = now.getTime() - RADAR_LOOKBACK_MS;
    const hasVenFromRec =
      v.latestRecommendation?.source.toUpperCase() === "VEN" &&
      v.latestRecommendation.publishedAt.getTime() >= cutoff24h;
    const hasVenExplicit =
      v.venPublishedAt !== undefined &&
      v.venPublishedAt !== null &&
      v.venPublishedAt.getTime() >= cutoff24h;

    return {
      code: v.code,
      name: v.name,
      regency: v.regency ?? null,
      province: v.province ?? null,
      lat: v.lat,
      lng: v.lng,
      statusLevel: v.statusLevel,
      statusLabel: v.statusLabel,
      statusSince: v.statusSince ?? null,
      fetchedAt: v.fetchedAt ?? now,
      latestRecommendation: v.latestRecommendation ?? null,
      hasVen24h: Boolean(hasVenFromRec || hasVenExplicit),
      activeDrill: findActiveDrill(v.code, now),
    };
  }

  return {
    seedVolcano(volcano) {
      volcanoes.set(volcano.code, { ...volcano });
    },

    seedDevice(device) {
      devices.set(device.id, { ...device });
    },

    seedGeohazard(gridKey, payload) {
      geohazard.set(gridKey, payload);
    },

    setStaleSources(sources) {
      staleSources = [...sources];
    },

    getVolcanoSnapshot(code) {
      return volcanoes.get(code);
    },

    getAuditLogs() {
      return [...auditLogs];
    },

    async listRadarOverview(now) {
      const cutoff24h = now.getTime() - RADAR_LOOKBACK_MS;
      const rows: RadarOverviewRow[] = [];

      for (const v of volcanoes.values()) {
        let total = 0;
        let vulnerable = 0;
        for (const d of devices.values()) {
          if (
            d.nearestVolcanoCode === v.code &&
            d.locationUpdatedAt &&
            d.locationUpdatedAt.getTime() >= cutoff24h
          ) {
            total += 1;
            if (d.vulnerability !== "general") {
              vulnerable += 1;
            }
          }
        }
        rows.push({
          volcano: buildRadarVolcano(v, now),
          totalDevices24h: total,
          vulnerableCount24h: vulnerable,
        });
      }

      return rows;
    },

    async getVolcanoRadar(volcanoCode, now) {
      const v = volcanoes.get(volcanoCode);
      if (!v) return null;

      const cutoff24h = now.getTime() - RADAR_LOOKBACK_MS;
      const matchedDevices: RadarCitizenDeviceRecord[] = [];
      for (const d of devices.values()) {
        if (
          d.nearestVolcanoCode === volcanoCode &&
          d.locationUpdatedAt &&
          d.locationUpdatedAt.getTime() >= cutoff24h
        ) {
          matchedDevices.push({
            ...d,
            geohazardPayload: d.gridKey
              ? (geohazard.get(d.gridKey) ?? null)
              : null,
          });
        }
      }

      matchedDevices.sort(
        (a, b) =>
          (b.locationUpdatedAt?.getTime() ?? 0) -
          (a.locationUpdatedAt?.getTime() ?? 0),
      );

      return {
        volcano: buildRadarVolcano(v, now),
        devices24h: matchedDevices,
      };
    },

    async startDrill(input) {
      const v = volcanoes.get(input.volcanoCode);
      if (!v) return null;

      const closedDrillIds: string[] = [];
      for (const d of drills.values()) {
        if (
          d.volcanoCode === input.volcanoCode &&
          d.stoppedAt === null &&
          d.expiresAt.getTime() > input.now.getTime()
        ) {
          d.stoppedAt = input.now;
          closedDrillIds.push(d.id);
        }
      }

      const drill: EvacuationDrillRecord = {
        id: randomUUID(),
        volcanoCode: input.volcanoCode,
        triggeredBy: input.triggeredBy,
        triggeredByName: input.triggeredByName ?? null,
        startedAt: input.now,
        expiresAt: new Date(input.now.getTime() + input.durationMinutes * 60_000),
        stoppedAt: null,
      };
      drills.set(drill.id, drill);

      auditLogs.push({
        at: input.now,
        operatorId: input.triggeredBy,
        action: "drill.started",
        target: drill.id,
        detail: {
          volcano_code: input.volcanoCode,
          duration_minutes: input.durationMinutes,
          expires_at: drill.expiresAt.toISOString(),
          closed_drill_ids: closedDrillIds,
        },
      });

      return {
        drill: { ...drill },
        volcano: {
          code: v.code,
          name: v.name,
          statusLevel: v.statusLevel,
          statusLabel: v.statusLabel,
        },
        closedDrillIds,
      };
    },

    async stopDrill(input) {
      const d = drills.get(input.drillId);
      if (!d) return null;
      const v = volcanoes.get(d.volcanoCode);
      if (!v) return null;

      const alreadyStopped = d.stoppedAt !== null;
      if (!alreadyStopped) {
        d.stoppedAt = input.now;
      }

      auditLogs.push({
        at: input.now,
        operatorId: input.stoppedBy,
        action: "drill.stopped",
        target: d.id,
        detail: {
          volcano_code: d.volcanoCode,
          already_stopped: alreadyStopped,
        },
      });

      return {
        drill: { ...d },
        volcano: {
          code: v.code,
          name: v.name,
          statusLevel: v.statusLevel,
          statusLabel: v.statusLabel,
        },
        alreadyStopped,
      };
    },

    async getStaleSources() {
      return [...staleSources];
    },
  };
}
