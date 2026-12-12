import { randomUUID } from "node:crypto";
import type {
  CircleMemberRole,
  EmergencyReportedStatus,
  JoinRequestType,
  LocationSource,
  PrismaClient,
} from "@prisma/client";
import { gridKey, haversineKm } from "@vulkas/shared";
import { prisma } from "../../db";
import type { RiskVolcanoRecord } from "../../risk";

export const MAX_FIXED_PINS = 10;
export const HISTORY_MIN_MOVE_M = 50;
export const HISTORY_MIN_INTERVAL_MS = 5 * 60_000; // 5 menit
export const HISTORY_RETENTION_MS = 24 * 60 * 60_000; // 24 jam
export const OLD_DEVICE_RECENT_MS = 60 * 60_000; // 1 jam
export const EMERGENCY_RADIUS_KM = 30;
export const EMERGENCY_DURATION_DAYS = 7;
export const EMERGENCY_LOCATION_LOOKBACK_MS = 7 * 24 * 60 * 60_000; // 7 hari

export interface FixedPinRecord {
  id: string;
  circleId: string;
  label: string;
  lat: number;
  lng: number;
  createdBy: string | null;
  createdAt: Date;
}

export interface LastLocationRecord {
  memberId: string;
  source: LocationSource;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  pinId: string | null;
  withMemberId: string | null;
  reportedBy: string | null;
  recordedAt: Date;
}

export interface SafetyStatusRecord {
  memberId: string;
  status: EmergencyReportedStatus;
  reportedBy: string | null;
  createdAt: Date;
}

export interface PendingRequestStateRow {
  id: string;
  type: JoinRequestType;
  nickname: string;
  verificationCode: string;
  deviceLabel: string | null;
  createdAt: Date;
  oldDeviceActiveRecently: boolean;
  oldDeviceLastSeenAt: Date | null;
}

export interface CircleStateSnapshot {
  circle: {
    id: string;
    name: string;
    code: string;
    emergencyUntil: Date | null;
    emergencyVolcanoCode: string | null;
    emergencyReason: string | null;
  };
  members: Array<{
    id: string;
    nickname: string;
    role: CircleMemberRole;
    lastSeenAt: Date;
    lastLocation: LastLocationRecord | null;
    safetyStatus: SafetyStatusRecord | null;
  }>;
  fixedPins: FixedPinRecord[];
  pendingRequests: PendingRequestStateRow[];
  volcanoes: RiskVolcanoRecord[];
  geohazardByGridKey: Map<string, { payload: Record<string, unknown>; fetchedAt: Date }>;
  staleSources: string[];
}

export interface UpsertLocationInput {
  circleId: string;
  memberId: string;
  source: LocationSource;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  pinId: string | null;
  withMemberId: string | null;
  reportedBy: string | null;
  recordedAt: Date;
}

export interface UpsertLocationResult {
  updatedLastLocation: boolean;
  recordedHistory: boolean;
}

export interface TriggerEmergencyInput {
  volcanoCode: string;
  volcanoLat: number;
  volcanoLng: number;
  reason: string;
  now: Date;
  radiusKm?: number;
  durationDays?: number;
}

export interface CircleStateStore {
  memberExistsInCircle(circleId: string, memberId: string): Promise<boolean>;

  upsertMemberLocation(input: UpsertLocationInput): Promise<UpsertLocationResult>;

  upsertSafetyStatus(input: {
    circleId: string;
    memberId: string;
    status: EmergencyReportedStatus;
    reportedBy: string;
    now: Date;
  }): Promise<SafetyStatusRecord | null>;

  listFixedPins(circleId: string): Promise<FixedPinRecord[]>;
  getFixedPin(circleId: string, pinId: string): Promise<FixedPinRecord | null>;
  createFixedPin(input: {
    circleId: string;
    label: string;
    lat: number;
    lng: number;
    createdBy: string;
    now: Date;
  }): Promise<
    { ok: true; pin: FixedPinRecord } | { ok: false; code: "PINS_LIMIT_REACHED" }
  >;
  updateFixedPin(input: {
    circleId: string;
    pinId: string;
    label?: string;
    lat?: number;
    lng?: number;
  }): Promise<FixedPinRecord | null>;
  deleteFixedPin(circleId: string, pinId: string): Promise<boolean>;

  loadCircleStateSnapshot(
    circleId: string,
    includePendingRequests: boolean,
    now: Date,
  ): Promise<CircleStateSnapshot | null>;

  triggerCircleEmergencyMode(
    input: TriggerEmergencyInput,
  ): Promise<{ affectedCircleIds: string[] }>;

  purgeLocationHistory(now: Date): Promise<number>;
}

function asJsonRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function shouldRecordHistory(
  lastHistory: { lat: number | null; lng: number | null; recordedAt: Date } | null,
  next: { lat: number | null; lng: number | null; recordedAt: Date },
): boolean {
  if (!lastHistory) return true;
  if (
    next.recordedAt.getTime() - lastHistory.recordedAt.getTime() >=
    HISTORY_MIN_INTERVAL_MS
  ) {
    return true;
  }
  if (
    lastHistory.lat !== null &&
    lastHistory.lng !== null &&
    next.lat !== null &&
    next.lng !== null
  ) {
    const movedM =
      haversineKm([lastHistory.lng, lastHistory.lat], [next.lng, next.lat]) *
      1000;
    if (movedM >= HISTORY_MIN_MOVE_M) {
      return true;
    }
  }
  return false;
}

export function createPrismaCircleStateStore(
  db: PrismaClient = prisma,
): CircleStateStore {
  return {
    async memberExistsInCircle(circleId, memberId) {
      const m = await db.member.findFirst({
        where: { id: memberId, circleId },
        select: { id: true },
      });
      return m !== null;
    },

    async upsertMemberLocation(input) {
      return db.$transaction(async (tx) => {
        const existing = await tx.lastLocation.findUnique({
          where: { memberId: input.memberId },
        });

        let updatedLastLocation = false;
        if (
          !existing ||
          input.recordedAt.getTime() > existing.recordedAt.getTime()
        ) {
          await tx.lastLocation.upsert({
            where: { memberId: input.memberId },
            create: {
              memberId: input.memberId,
              source: input.source,
              lat: input.lat,
              lng: input.lng,
              accuracyM: input.accuracyM,
              pinId: input.pinId,
              withMemberId: input.withMemberId,
              reportedBy: input.reportedBy,
              recordedAt: input.recordedAt,
            },
            update: {
              source: input.source,
              lat: input.lat,
              lng: input.lng,
              accuracyM: input.accuracyM,
              pinId: input.pinId,
              withMemberId: input.withMemberId,
              reportedBy: input.reportedBy,
              recordedAt: input.recordedAt,
            },
          });
          updatedLastLocation = true;
        }

        let recordedHistory = false;
        if (updatedLastLocation) {
          const lastHistory = await tx.locationHistory.findFirst({
            where: { memberId: input.memberId },
            orderBy: { recordedAt: "desc" },
            select: { lat: true, lng: true, recordedAt: true },
          });

          if (
            shouldRecordHistory(lastHistory, {
              lat: input.lat,
              lng: input.lng,
              recordedAt: input.recordedAt,
            })
          ) {
            await tx.locationHistory.create({
              data: {
                circleId: input.circleId,
                memberId: input.memberId,
                source: input.source,
                lat: input.lat,
                lng: input.lng,
                accuracyM: input.accuracyM,
                recordedAt: input.recordedAt,
              },
            });
            recordedHistory = true;
          }
        }

        return { updatedLastLocation, recordedHistory };
      });
    },

    async upsertSafetyStatus(input) {
      const target = await db.member.findFirst({
        where: { id: input.memberId, circleId: input.circleId },
        select: { id: true },
      });
      if (!target) return null;

      const row = await db.safetyStatus.upsert({
        where: { memberId: input.memberId },
        create: {
          memberId: input.memberId,
          status: input.status,
          reportedBy: input.reportedBy,
          createdAt: input.now,
        },
        update: {
          status: input.status,
          reportedBy: input.reportedBy,
          createdAt: input.now,
        },
      });
      return {
        memberId: row.memberId,
        status: row.status,
        reportedBy: row.reportedBy,
        createdAt: row.createdAt,
      };
    },

    async listFixedPins(circleId) {
      return db.fixedPin.findMany({
        where: { circleId },
        orderBy: { createdAt: "asc" },
      });
    },

    async getFixedPin(circleId, pinId) {
      return db.fixedPin.findFirst({
        where: { id: pinId, circleId },
      });
    },

    async createFixedPin(input) {
      return db.$transaction(async (tx) => {
        const count = await tx.fixedPin.count({
          where: { circleId: input.circleId },
        });
        if (count >= MAX_FIXED_PINS) {
          return { ok: false, code: "PINS_LIMIT_REACHED" };
        }
        const pin = await tx.fixedPin.create({
          data: {
            circleId: input.circleId,
            label: input.label,
            lat: input.lat,
            lng: input.lng,
            createdBy: input.createdBy,
            createdAt: input.now,
          },
        });
        return { ok: true, pin };
      });
    },

    async updateFixedPin(input) {
      const existing = await db.fixedPin.findFirst({
        where: { id: input.pinId, circleId: input.circleId },
      });
      if (!existing) return null;

      return db.fixedPin.update({
        where: { id: existing.id },
        data: {
          ...(input.label !== undefined ? { label: input.label } : {}),
          ...(input.lat !== undefined ? { lat: input.lat } : {}),
          ...(input.lng !== undefined ? { lng: input.lng } : {}),
        },
      });
    },

    async deleteFixedPin(circleId, pinId) {
      const res = await db.fixedPin.deleteMany({
        where: { id: pinId, circleId },
      });
      return res.count > 0;
    },

    async loadCircleStateSnapshot(circleId, includePendingRequests, now) {
      const circle = await db.circle.findUnique({
        where: { id: circleId },
        include: {
          members: {
            orderBy: { createdAt: "asc" },
            include: {
              lastLocation: true,
              safetyStatus: true,
            },
          },
          fixedPins: {
            orderBy: { createdAt: "asc" },
          },
        },
      });
      if (!circle) return null;

      const [volcanoRows, staleRows, pendingRows] = await Promise.all([
        db.volcano.findMany({
          include: {
            recommendations: {
              orderBy: { publishedAt: "desc" },
              take: 1,
            },
          },
        }),
        db.syncState.findMany({
          where: { consecutiveFails: { gte: 2 } },
          select: { job: true },
          orderBy: { job: "asc" },
        }),
        includePendingRequests
          ? db.joinRequest.findMany({
              where: {
                circleId,
                status: "pending",
                expiresAt: { gt: now },
              },
              orderBy: { createdAt: "asc" },
            })
          : Promise.resolve([]),
      ]);

      // Kumpulkan seluruh gridKey yang dibutuhkan (anggota & pin) untuk 1 query DB saja
      const gridKeys = new Set<string>();
      for (const m of circle.members) {
        if (
          m.lastLocation &&
          m.lastLocation.lat !== null &&
          m.lastLocation.lng !== null
        ) {
          gridKeys.add(gridKey(m.lastLocation.lat, m.lastLocation.lng));
        }
      }
      for (const p of circle.fixedPins) {
        gridKeys.add(gridKey(p.lat, p.lng));
      }

      const geoRows =
        gridKeys.size > 0
          ? await db.geohazardCache.findMany({
              where: { gridKey: { in: [...gridKeys] } },
            })
          : [];
      const geohazardByGridKey = new Map<
        string,
        { payload: Record<string, unknown>; fetchedAt: Date }
      >();
      for (const g of geoRows) {
        const rec = asJsonRecord(g.payload);
        if (rec) {
          geohazardByGridKey.set(g.gridKey, {
            payload: rec,
            fetchedAt: g.fetchedAt,
          });
        }
      }

      // Deteksi old_device_active_recently untuk pending device_change
      const targetIds = pendingRows
        .filter((r) => r.type === "device_change" && r.targetMemberId)
        .map((r) => r.targetMemberId!);
      const activeSessions =
        targetIds.length > 0
          ? await db.circleSession.findMany({
              where: {
                memberId: { in: targetIds },
                revokedAt: null,
              },
              orderBy: { lastSeenAt: "desc" },
              select: { memberId: true, lastSeenAt: true },
            })
          : [];
      const latestSessionByMember = new Map<string, Date>();
      for (const s of activeSessions) {
        if (s.memberId && !latestSessionByMember.has(s.memberId)) {
          latestSessionByMember.set(s.memberId, s.lastSeenAt);
        }
      }

      const pendingRequests: PendingRequestStateRow[] = pendingRows.map((r) => {
        const oldSeen = r.targetMemberId
          ? (latestSessionByMember.get(r.targetMemberId) ?? null)
          : null;
        const activeRecently = Boolean(
          oldSeen && now.getTime() - oldSeen.getTime() < OLD_DEVICE_RECENT_MS,
        );
        return {
          id: r.id,
          type: r.type,
          nickname: r.nickname,
          verificationCode: r.verificationCode,
          deviceLabel: r.deviceLabel,
          createdAt: r.createdAt,
          oldDeviceActiveRecently: activeRecently,
          oldDeviceLastSeenAt: oldSeen,
        };
      });

      const volcanoes: RiskVolcanoRecord[] = volcanoRows.map((v) => {
        const latest = v.recommendations[0] ?? null;
        return {
          code: v.code,
          name: v.name,
          nameNorm: v.nameNorm,
          lat: v.lat,
          lng: v.lng,
          statusLevel: v.statusLevel,
          statusLabel: v.statusLabel,
          statusSince: v.statusSince,
          fetchedAt: v.fetchedAt,
          latestRecommendation: latest
            ? {
                source: latest.source,
                sourceRef: latest.sourceRef,
                publishedAt: latest.publishedAt,
                recommendation: latest.recommendation,
                extracted: asJsonRecord(latest.extracted),
                extractionStatus: latest.extractionStatus,
              }
            : null,
        };
      });

      return {
        circle: {
          id: circle.id,
          name: circle.name,
          code: circle.code,
          emergencyUntil: circle.emergencyUntil,
          emergencyVolcanoCode: circle.emergencyVolcanoCode,
          emergencyReason: circle.emergencyReason,
        },
        members: circle.members.map((m) => ({
          id: m.id,
          nickname: m.nickname,
          role: m.role,
          lastSeenAt: m.lastSeenAt,
          lastLocation: m.lastLocation,
          safetyStatus: m.safetyStatus,
        })),
        fixedPins: circle.fixedPins,
        pendingRequests,
        volcanoes,
        geohazardByGridKey,
        staleSources: staleRows.map((s) => s.job),
      };
    },

    async triggerCircleEmergencyMode(input) {
      const radiusKm = input.radiusKm ?? EMERGENCY_RADIUS_KM;
      const durationDays = input.durationDays ?? EMERGENCY_DURATION_DAYS;
      const lookbackCutoff = new Date(
        input.now.getTime() - EMERGENCY_LOCATION_LOOKBACK_MS,
      );
      const nextUntil = new Date(
        input.now.getTime() + durationDays * 24 * 60 * 60_000,
      );

      const circles = await db.circle.findMany({
        include: {
          members: {
            include: { lastLocation: true },
          },
          fixedPins: true,
        },
      });

      const affectedCircleIds: string[] = [];

      for (const c of circles) {
        const locByMember = new Map<string, LastLocationRecord>();
        for (const m of c.members) {
          if (m.lastLocation) locByMember.set(m.id, m.lastLocation);
        }

        let affected = false;

        // 1. Cek anggota dalam 7 hari terakhir (termasuk resolve with_member)
        for (const m of c.members) {
          const loc = m.lastLocation;
          if (!loc || loc.recordedAt.getTime() < lookbackCutoff.getTime()) {
            continue;
          }
          let lat = loc.lat;
          let lng = loc.lng;
          if (loc.source === "with_member" && loc.withMemberId) {
            const hostLoc = locByMember.get(loc.withMemberId);
            if (hostLoc && hostLoc.lat !== null && hostLoc.lng !== null) {
              lat = hostLoc.lat;
              lng = hostLoc.lng;
            }
          }
          if (lat !== null && lng !== null) {
            const d = haversineKm([input.volcanoLng, input.volcanoLat], [lng, lat]);
            if (d <= radiusKm) {
              affected = true;
              break;
            }
          }
        }

        // 2. Cek titik tetap keluarga dalam radius
        if (!affected) {
          for (const pin of c.fixedPins) {
            const d = haversineKm(
              [input.volcanoLng, input.volcanoLat],
              [pin.lng, pin.lat],
            );
            if (d <= radiusKm) {
              affected = true;
              break;
            }
          }
        }

        if (affected) {
          const finalUntil =
            c.emergencyUntil && c.emergencyUntil.getTime() > nextUntil.getTime()
              ? c.emergencyUntil
              : nextUntil;
          await db.circle.update({
            where: { id: c.id },
            data: {
              emergencyUntil: finalUntil,
              emergencyVolcanoCode: input.volcanoCode,
              emergencyReason: input.reason,
            },
          });
          affectedCircleIds.push(c.id);
        }
      }

      return { affectedCircleIds };
    },

    async purgeLocationHistory(now) {
      const cutoff = new Date(now.getTime() - HISTORY_RETENTION_MS);
      const deleted = await db.locationHistory.deleteMany({
        where: {
          recordedAt: { lt: cutoff },
          circle: {
            OR: [{ emergencyUntil: null }, { emergencyUntil: { lt: now } }],
          },
        },
      });
      return deleted.count;
    },
  };
}

// ============================================================================
// In-memory store untuk uji integrasi deterministik CIRCLE-03
// ============================================================================

export interface MemoryLocationHistoryRow {
  circleId: string;
  memberId: string;
  source: LocationSource;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  recordedAt: Date;
}

export interface MemoryCircleStateStore extends CircleStateStore {
  seedCircle(circle: {
    id: string;
    name: string;
    code: string;
    emergencyUntil?: Date | null;
    emergencyVolcanoCode?: string | null;
    emergencyReason?: string | null;
  }): void;
  seedMember(member: {
    id: string;
    circleId: string;
    nickname: string;
    role: CircleMemberRole;
    lastSeenAt?: Date;
  }): void;
  seedPendingRequest(req: PendingRequestStateRow & { circleId: string }): void;
  seedVolcanoes(volcanoes: RiskVolcanoRecord[]): void;
  seedGeohazard(
    key: string,
    payload: Record<string, unknown>,
    fetchedAt?: Date,
  ): void;
  setStaleSources(sources: string[]): void;
  getHistory(memberId?: string): MemoryLocationHistoryRow[];
  getLastLocation(memberId: string): LastLocationRecord | undefined;
}

export function createMemoryCircleStateStore(): MemoryCircleStateStore {
  const circles = new Map<
    string,
    {
      id: string;
      name: string;
      code: string;
      emergencyUntil: Date | null;
      emergencyVolcanoCode: string | null;
      emergencyReason: string | null;
    }
  >();
  const members = new Map<
    string,
    {
      id: string;
      circleId: string;
      nickname: string;
      role: CircleMemberRole;
      lastSeenAt: Date;
    }
  >();
  const lastLocations = new Map<string, LastLocationRecord>();
  const locationHistory: MemoryLocationHistoryRow[] = [];
  const safetyStatuses = new Map<string, SafetyStatusRecord>();
  const fixedPins = new Map<string, FixedPinRecord>();
  const pendingRequests = new Map<
    string,
    PendingRequestStateRow & { circleId: string }
  >();
  let volcanoes: RiskVolcanoRecord[] = [];
  const geohazard = new Map<
    string,
    { payload: Record<string, unknown>; fetchedAt: Date }
  >();
  let staleSources: string[] = [];

  return {
    seedCircle(c) {
      circles.set(c.id, {
        id: c.id,
        name: c.name,
        code: c.code,
        emergencyUntil: c.emergencyUntil ?? null,
        emergencyVolcanoCode: c.emergencyVolcanoCode ?? null,
        emergencyReason: c.emergencyReason ?? null,
      });
    },
    seedMember(m) {
      members.set(m.id, {
        ...m,
        lastSeenAt: m.lastSeenAt ?? new Date(),
      });
    },
    seedPendingRequest(r) {
      pendingRequests.set(r.id, { ...r });
    },
    seedVolcanoes(list) {
      volcanoes = [...list];
    },
    seedGeohazard(key, payload, fetchedAt = new Date()) {
      geohazard.set(key, { payload, fetchedAt });
    },
    setStaleSources(list) {
      staleSources = [...list];
    },
    getHistory(memberId) {
      return memberId
        ? locationHistory.filter((h) => h.memberId === memberId)
        : [...locationHistory];
    },
    getLastLocation(memberId) {
      return lastLocations.get(memberId);
    },

    async memberExistsInCircle(circleId, memberId) {
      const m = members.get(memberId);
      return Boolean(m && m.circleId === circleId);
    },

    async upsertMemberLocation(input) {
      const existing = lastLocations.get(input.memberId);
      let updatedLastLocation = false;
      if (
        !existing ||
        input.recordedAt.getTime() > existing.recordedAt.getTime()
      ) {
        lastLocations.set(input.memberId, {
          memberId: input.memberId,
          source: input.source,
          lat: input.lat,
          lng: input.lng,
          accuracyM: input.accuracyM,
          pinId: input.pinId,
          withMemberId: input.withMemberId,
          reportedBy: input.reportedBy,
          recordedAt: input.recordedAt,
        });
        updatedLastLocation = true;
      }

      let recordedHistory = false;
      if (updatedLastLocation) {
        const memberHist = locationHistory
          .filter((h) => h.memberId === input.memberId)
          .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
        const lastHist = memberHist[0] ?? null;

        if (
          shouldRecordHistory(lastHist, {
            lat: input.lat,
            lng: input.lng,
            recordedAt: input.recordedAt,
          })
        ) {
          locationHistory.push({
            circleId: input.circleId,
            memberId: input.memberId,
            source: input.source,
            lat: input.lat,
            lng: input.lng,
            accuracyM: input.accuracyM,
            recordedAt: input.recordedAt,
          });
          recordedHistory = true;
        }
      }

      return { updatedLastLocation, recordedHistory };
    },

    async upsertSafetyStatus(input) {
      const m = members.get(input.memberId);
      if (!m || m.circleId !== input.circleId) return null;
      const rec: SafetyStatusRecord = {
        memberId: input.memberId,
        status: input.status,
        reportedBy: input.reportedBy,
        createdAt: input.now,
      };
      safetyStatuses.set(input.memberId, rec);
      return rec;
    },

    async listFixedPins(circleId) {
      return [...fixedPins.values()]
        .filter((p) => p.circleId === circleId)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    },

    async getFixedPin(circleId, pinId) {
      const p = fixedPins.get(pinId);
      return p && p.circleId === circleId ? p : null;
    },

    async createFixedPin(input) {
      const count = [...fixedPins.values()].filter(
        (p) => p.circleId === input.circleId,
      ).length;
      if (count >= MAX_FIXED_PINS) {
        return { ok: false, code: "PINS_LIMIT_REACHED" };
      }
      const pin: FixedPinRecord = {
        id: randomUUID(),
        circleId: input.circleId,
        label: input.label,
        lat: input.lat,
        lng: input.lng,
        createdBy: input.createdBy,
        createdAt: input.now,
      };
      fixedPins.set(pin.id, pin);
      return { ok: true, pin };
    },

    async updateFixedPin(input) {
      const p = fixedPins.get(input.pinId);
      if (!p || p.circleId !== input.circleId) return null;
      if (input.label !== undefined) p.label = input.label;
      if (input.lat !== undefined) p.lat = input.lat;
      if (input.lng !== undefined) p.lng = input.lng;
      return { ...p };
    },

    async deleteFixedPin(circleId, pinId) {
      const p = fixedPins.get(pinId);
      if (!p || p.circleId !== circleId) return false;
      fixedPins.delete(pinId);
      return true;
    },

    async loadCircleStateSnapshot(circleId, includePendingRequests) {
      const c = circles.get(circleId);
      if (!c) return null;

      const circleMembers = [...members.values()]
        .filter((m) => m.circleId === circleId)
        .map((m) => ({
          ...m,
          lastLocation: lastLocations.get(m.id) ?? null,
          safetyStatus: safetyStatuses.get(m.id) ?? null,
        }));

      const pins = [...fixedPins.values()].filter(
        (p) => p.circleId === circleId,
      );

      const pending = includePendingRequests
        ? [...pendingRequests.values()]
            .filter((r) => r.circleId === circleId)
            .map(({ circleId: _cid, ...rest }) => rest)
        : [];

      return {
        circle: { ...c },
        members: circleMembers,
        fixedPins: pins,
        pendingRequests: pending,
        volcanoes: [...volcanoes],
        geohazardByGridKey: new Map(geohazard),
        staleSources: [...staleSources],
      };
    },

    async triggerCircleEmergencyMode(input) {
      const radiusKm = input.radiusKm ?? EMERGENCY_RADIUS_KM;
      const durationDays = input.durationDays ?? EMERGENCY_DURATION_DAYS;
      const lookbackCutoff = new Date(
        input.now.getTime() - EMERGENCY_LOCATION_LOOKBACK_MS,
      );
      const nextUntil = new Date(
        input.now.getTime() + durationDays * 24 * 60 * 60_000,
      );

      const affectedCircleIds: string[] = [];

      for (const c of circles.values()) {
        const cMembers = [...members.values()].filter(
          (m) => m.circleId === c.id,
        );
        let affected = false;

        for (const m of cMembers) {
          const loc = lastLocations.get(m.id);
          if (!loc || loc.recordedAt.getTime() < lookbackCutoff.getTime()) {
            continue;
          }
          let lat = loc.lat;
          let lng = loc.lng;
          if (loc.source === "with_member" && loc.withMemberId) {
            const host = lastLocations.get(loc.withMemberId);
            if (host && host.lat !== null && host.lng !== null) {
              lat = host.lat;
              lng = host.lng;
            }
          }
          if (lat !== null && lng !== null) {
            const d = haversineKm([input.volcanoLng, input.volcanoLat], [lng, lat]);
            if (d <= radiusKm) {
              affected = true;
              break;
            }
          }
        }

        if (!affected) {
          for (const pin of fixedPins.values()) {
            if (pin.circleId !== c.id) continue;
            const d = haversineKm(
              [input.volcanoLng, input.volcanoLat],
              [pin.lng, pin.lat],
            );
            if (d <= radiusKm) {
              affected = true;
              break;
            }
          }
        }

        if (affected) {
          c.emergencyUntil =
            c.emergencyUntil && c.emergencyUntil.getTime() > nextUntil.getTime()
              ? c.emergencyUntil
              : nextUntil;
          c.emergencyVolcanoCode = input.volcanoCode;
          c.emergencyReason = input.reason;
          affectedCircleIds.push(c.id);
        }
      }

      return { affectedCircleIds };
    },

    async purgeLocationHistory(now) {
      const cutoffMs = now.getTime() - HISTORY_RETENTION_MS;
      let deleted = 0;
      for (let i = locationHistory.length - 1; i >= 0; i--) {
        const row = locationHistory[i]!;
        if (row.recordedAt.getTime() >= cutoffMs) continue;
        const c = circles.get(row.circleId);
        const emergencyActive = Boolean(
          c?.emergencyUntil && c.emergencyUntil.getTime() >= now.getTime(),
        );
        if (emergencyActive) continue;
        locationHistory.splice(i, 1);
        deleted += 1;
      }
      return deleted;
    },
  };
}
