import { randomUUID } from "node:crypto";
import type {
  EmergencyMobilityState,
  EmergencyReportedStatus,
  PrismaClient,
  VulnerabilityCategory,
} from "@prisma/client";
import { prisma } from "../../db";
import { isBroadcastAllDrill } from "../operator/radar-store";

export interface CitizenDeviceRecord {
  id: string;
  publicTag: string;
  sessionTokenHash: Buffer;
  vulnerability: VulnerabilityCategory;
  consentGivenAt: Date;
  pushEndpoint: string | null;
  pushP256dh: string | null;
  pushAuth: string | null;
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
  createdAt: Date;
}

export interface PushSubscriberRecord {
  deviceId: string;
  publicTag: string;
  nearestVolcanoCode: string;
  distanceKm: number | null;
  pushEndpoint: string;
  pushP256dh: string;
  pushAuth: string;
}

export interface VolcanoCacheRecord {
  code: string;
  name: string;
  nameNorm: string;
  lat: number;
  lng: number;
  statusLevel: number;
  statusLabel: string;
  statusSince: Date | null;
  fetchedAt: Date;
  latestRecommendation: {
    source: string;
    sourceRef: string;
    publishedAt: Date;
    recommendation: string;
    extracted: Record<string, unknown> | null;
    extractionStatus: string;
  } | null;
}

export interface ActiveEmergencyInfo {
  incident_ref: string;
  is_drill: boolean;
  drill_id: string | null;
  drill_expires_at: string | null;
  volcano: {
    code: string;
    name: string;
    status_level: number;
    status_label: string;
  };
  my_state: {
    reported_status: EmergencyReportedStatus;
    mobility_state: EmergencyMobilityState;
    displacement_m: number;
    reported_at: string;
  } | null;
  prompt_reconfirm: "exited_zone" | null;
}

export interface CitizenEmergencyStateRecord {
  deviceId: string;
  volcanoCode: string;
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

export interface CitizenLocationUpdate {
  nearestVolcanoCode: string | null;
  lat: number;
  lng: number;
  accuracyM: number | null;
  distanceKm: number | null;
  bearingDeg: number | null;
  sectorName: string | null;
  insidePrimaryZone: boolean;
  inSectorWarning: boolean;
  gridKey: string;
  locationUpdatedAt: Date;
  lastSeenAt: Date;
}

export interface CitizenStore {
  findDeviceByTokenHash(tokenHash: Buffer): Promise<CitizenDeviceRecord | null>;
  createDevice(input: {
    sessionTokenHash: Buffer;
    publicTag: string;
    vulnerability: VulnerabilityCategory;
    consentGivenAt: Date;
    now: Date;
  }): Promise<CitizenDeviceRecord>;
  updateDeviceProfile(
    id: string,
    input: {
      vulnerability: VulnerabilityCategory;
      consentGivenAt: Date;
      now: Date;
    },
  ): Promise<CitizenDeviceRecord | null>;
  updateDeviceLocation(
    id: string,
    patch: CitizenLocationUpdate,
  ): Promise<CitizenDeviceRecord | null>;
  savePushSubscription(
    id: string,
    subscription: { endpoint: string; p256dh: string; auth: string },
    now: Date,
  ): Promise<CitizenDeviceRecord | null>;
  clearPushSubscription(id: string): Promise<void>;
  listPushSubscribersByVolcano(
    volcanoCode: string,
  ): Promise<PushSubscriberRecord[]>;
  listAllPushSubscribers?(): Promise<PushSubscriberRecord[]>;
  deleteDevice(id: string): Promise<void>;

  listVolcanoesWithRecommendations(): Promise<VolcanoCacheRecord[]>;
  getVolcanoSummary?(volcanoCode: string): Promise<{
    code: string;
    name: string;
    statusLevel: number;
    statusLabel: string;
  } | null>;
  getGeohazardPayload(gridKey: string): Promise<Record<string, unknown> | null>;
  getActiveEmergencyForVolcano(
    volcanoCode: string,
    deviceId: string | null,
    now: Date,
  ): Promise<ActiveEmergencyInfo | null>;
  getActiveBroadcastDrill?(
    deviceId: string | null,
    now: Date,
  ): Promise<ActiveEmergencyInfo | null>;
  getEmergencyState(
    deviceId: string,
  ): Promise<CitizenEmergencyStateRecord | null>;
  upsertEmergencyState(
    input: CitizenEmergencyStateRecord,
  ): Promise<CitizenEmergencyStateRecord>;
  getStaleSources(): Promise<string[]>;
}

export function createPrismaCitizenStore(
  db: PrismaClient = prisma,
): CitizenStore {
  return {
    async findDeviceByTokenHash(tokenHash) {
      const row = await db.citizenDevice.findUnique({
        where: { sessionTokenHash: new Uint8Array(tokenHash) },
      });
      if (!row) return null;
      return {
        ...row,
        sessionTokenHash: Buffer.from(row.sessionTokenHash),
      };
    },

    async createDevice(input) {
      const row = await db.citizenDevice.create({
        data: {
          sessionTokenHash: new Uint8Array(input.sessionTokenHash),
          publicTag: input.publicTag,
          vulnerability: input.vulnerability,
          consentGivenAt: input.consentGivenAt,
          lastSeenAt: input.now,
          createdAt: input.now,
        },
      });
      return {
        ...row,
        sessionTokenHash: Buffer.from(row.sessionTokenHash),
      };
    },

    async updateDeviceProfile(id, input) {
      const existing = await db.citizenDevice.findUnique({ where: { id } });
      if (!existing) return null;
      const row = await db.citizenDevice.update({
        where: { id },
        data: {
          vulnerability: input.vulnerability,
          consentGivenAt: input.consentGivenAt,
          lastSeenAt: input.now,
        },
      });
      return {
        ...row,
        sessionTokenHash: Buffer.from(row.sessionTokenHash),
      };
    },

    async updateDeviceLocation(id, patch) {
      const existing = await db.citizenDevice.findUnique({ where: { id } });
      if (!existing) return null;
      const row = await db.citizenDevice.update({
        where: { id },
        data: patch,
      });
      return {
        ...row,
        sessionTokenHash: Buffer.from(row.sessionTokenHash),
      };
    },

    async savePushSubscription(id, subscription, now) {
      const existing = await db.citizenDevice.findUnique({ where: { id } });
      if (!existing) return null;
      const row = await db.citizenDevice.update({
        where: { id },
        data: {
          pushEndpoint: subscription.endpoint,
          pushP256dh: subscription.p256dh,
          pushAuth: subscription.auth,
          lastSeenAt: now,
        },
      });
      return {
        ...row,
        sessionTokenHash: Buffer.from(row.sessionTokenHash),
      };
    },

    async clearPushSubscription(id) {
      await db.citizenDevice.updateMany({
        where: { id },
        data: {
          pushEndpoint: null,
          pushP256dh: null,
          pushAuth: null,
        },
      });
    },

    async listPushSubscribersByVolcano(volcanoCode) {
      // Hanya kirim notifikasi ke perangkat yang berada di dalam radius larangan atau sektor bahaya (aliran lava/awan panas)
      const rows = await db.citizenDevice.findMany({
        where: {
          nearestVolcanoCode: volcanoCode,
          pushEndpoint: { not: null },
          pushP256dh: { not: null },
          pushAuth: { not: null },
          OR: [{ insidePrimaryZone: true }, { inSectorWarning: true }],
        },
        select: {
          id: true,
          publicTag: true,
          nearestVolcanoCode: true,
          distanceKm: true,
          pushEndpoint: true,
          pushP256dh: true,
          pushAuth: true,
        },
      });

      return rows.flatMap((row) => {
        if (
          !row.nearestVolcanoCode ||
          !row.pushEndpoint ||
          !row.pushP256dh ||
          !row.pushAuth
        ) {
          return [];
        }
        return [
          {
            deviceId: row.id,
            publicTag: row.publicTag,
            nearestVolcanoCode: row.nearestVolcanoCode,
            distanceKm: row.distanceKm,
            pushEndpoint: row.pushEndpoint,
            pushP256dh: row.pushP256dh,
            pushAuth: row.pushAuth,
          },
        ];
      });
    },

    async listAllPushSubscribers() {
      const rows = await db.citizenDevice.findMany({
        where: {
          pushEndpoint: { not: null },
          pushP256dh: { not: null },
          pushAuth: { not: null },
        },
        select: {
          id: true,
          publicTag: true,
          nearestVolcanoCode: true,
          distanceKm: true,
          pushEndpoint: true,
          pushP256dh: true,
          pushAuth: true,
        },
      });

      return rows.flatMap((row) => {
        if (!row.pushEndpoint || !row.pushP256dh || !row.pushAuth) {
          return [];
        }
        return [
          {
            deviceId: row.id,
            publicTag: row.publicTag,
            nearestVolcanoCode: row.nearestVolcanoCode ?? "ALL",
            distanceKm: row.distanceKm,
            pushEndpoint: row.pushEndpoint,
            pushP256dh: row.pushP256dh,
            pushAuth: row.pushAuth,
          },
        ];
      });
    },

    async deleteDevice(id) {
      await db.citizenDevice.deleteMany({ where: { id } });
    },

    async listVolcanoesWithRecommendations() {
      const rows = await db.volcano.findMany({
        include: {
          recommendations: {
            orderBy: { publishedAt: "desc" },
            take: 1,
          },
        },
      });
      return rows.map((v) => {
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
                extracted:
                  typeof latest.extracted === "object" &&
                  latest.extracted !== null &&
                  !Array.isArray(latest.extracted)
                    ? (latest.extracted as Record<string, unknown>)
                    : null,
                extractionStatus: latest.extractionStatus,
              }
            : null,
        };
      });
    },

    async getVolcanoSummary(volcanoCode) {
      const row = await db.volcano.findUnique({
        where: { code: volcanoCode },
        select: {
          code: true,
          name: true,
          statusLevel: true,
          statusLabel: true,
        },
      });
      return row ?? null;
    },

    async getGeohazardPayload(gridKey) {
      const row = await db.geohazardCache.findUnique({ where: { gridKey } });
      if (
        !row ||
        typeof row.payload !== "object" ||
        row.payload === null ||
        Array.isArray(row.payload)
      ) {
        return null;
      }
      return row.payload as Record<string, unknown>;
    },

    async getActiveEmergencyForVolcano(volcanoCode, deviceId, now) {
      const volcano = await db.volcano.findUnique({
        where: { code: volcanoCode },
      });
      if (!volcano) return null;

      const activeDrill = await db.evacuationDrill.findFirst({
        where: {
          volcanoCode,
          stoppedAt: null,
          expiresAt: { gt: now },
        },
        orderBy: { startedAt: "desc" },
      });

      const isLevelIV = volcano.statusLevel >= 4;
      if (!activeDrill && !isLevelIV) {
        return null;
      }

      const incidentRef = activeDrill
        ? `DRILL-${activeDrill.id}`
        : `LIVE-L4-${volcano.code}-${volcano.statusSince ? volcano.statusSince.toISOString().slice(0, 10) : now.toISOString().slice(0, 10)}`;

      const state = deviceId
        ? await db.citizenEmergencyState.findUnique({
            where: { deviceId },
          })
        : null;

      const matchingState =
        state && state.incidentRef === incidentRef ? state : null;

      return {
        incident_ref: incidentRef,
        is_drill: Boolean(activeDrill),
        drill_id: activeDrill?.id ?? null,
        drill_expires_at: activeDrill ? activeDrill.expiresAt.toISOString() : null,
        volcano: {
          code: volcano.code,
          name: volcano.name,
          status_level: volcano.statusLevel,
          status_label: volcano.statusLabel,
        },
        my_state: matchingState
          ? {
              reported_status: matchingState.reportedStatus,
              mobility_state: matchingState.mobilityState,
              displacement_m: matchingState.displacementM,
              reported_at: matchingState.reportedAt.toISOString(),
            }
          : null,
        prompt_reconfirm:
          matchingState?.mobilityState === "auto_exited_zone"
            ? "exited_zone"
            : null,
      };
    },

    async getActiveBroadcastDrill(deviceId, now) {
      const drills = await db.evacuationDrill.findMany({
        where: {
          stoppedAt: null,
          expiresAt: { gt: now },
        },
        orderBy: { startedAt: "desc" },
        include: { volcano: true },
      });
      const activeDrill = drills.find((d) => isBroadcastAllDrill(d.id));
      if (!activeDrill) return null;

      const incidentRef = `DRILL-${activeDrill.id}`;
      const state = deviceId
        ? await db.citizenEmergencyState.findUnique({
            where: { deviceId },
          })
        : null;
      const matchingState =
        state && state.incidentRef === incidentRef ? state : null;

      return {
        incident_ref: incidentRef,
        is_drill: true,
        drill_id: activeDrill.id,
        drill_expires_at: activeDrill.expiresAt.toISOString(),
        volcano: {
          code: activeDrill.volcano.code,
          name: activeDrill.volcano.name,
          status_level: activeDrill.volcano.statusLevel,
          status_label: activeDrill.volcano.statusLabel,
        },
        my_state: matchingState
          ? {
              reported_status: matchingState.reportedStatus,
              mobility_state: matchingState.mobilityState,
              displacement_m: matchingState.displacementM,
              reported_at: matchingState.reportedAt.toISOString(),
            }
          : null,
        prompt_reconfirm:
          matchingState?.mobilityState === "auto_exited_zone"
            ? "exited_zone"
            : null,
      };
    },

    async getEmergencyState(deviceId) {
      const row = await db.citizenEmergencyState.findUnique({
        where: { deviceId },
      });
      return row ?? null;
    },

    async upsertEmergencyState(input) {
      return db.citizenEmergencyState.upsert({
        where: { deviceId: input.deviceId },
        create: input,
        update: {
          volcanoCode: input.volcanoCode,
          incidentRef: input.incidentRef,
          reportedStatus: input.reportedStatus,
          reportedAt: input.reportedAt,
          anchorLat: input.anchorLat,
          anchorLng: input.anchorLng,
          anchorDistanceKm: input.anchorDistanceKm,
          mobilityState: input.mobilityState,
          displacementM: input.displacementM,
          reconfirmedAt: input.reconfirmedAt,
        },
      });
    },

    async getStaleSources() {
      const rows = await db.syncState.findMany({
        where: { consecutiveFails: { gte: 2 } },
        select: { job: true },
      });
      return rows.map((r) => r.job).sort();
    },
  };
}

export interface MemoryDrillRecord {
  id: string;
  volcanoCode: string;
  startedAt: Date;
  expiresAt: Date;
  stoppedAt: Date | null;
}

export interface MemoryCitizenStore extends CitizenStore {
  readonly devices: Map<string, CitizenDeviceRecord>;
  readonly emergencyStates: Map<string, CitizenEmergencyStateRecord>;
  readonly volcanoes: Map<string, VolcanoCacheRecord>;
  readonly geohazardCache: Map<string, Record<string, unknown>>;
  readonly drills: MemoryDrillRecord[];
  readonly staleSources: string[];
}

export function createMemoryCitizenStore(options?: {
  volcanoes?: readonly VolcanoCacheRecord[];
  geohazardCache?: ReadonlyMap<string, Record<string, unknown>>;
  drills?: readonly MemoryDrillRecord[];
  staleSources?: readonly string[];
}): MemoryCitizenStore {
  const devices = new Map<string, CitizenDeviceRecord>();
  const emergencyStates = new Map<string, CitizenEmergencyStateRecord>();
  const volcanoes = new Map<string, VolcanoCacheRecord>();
  for (const v of options?.volcanoes ?? []) {
    volcanoes.set(v.code, { ...v });
  }
  const geohazardCache = new Map<string, Record<string, unknown>>(
    options?.geohazardCache ?? [],
  );
  const drills: MemoryDrillRecord[] = [...(options?.drills ?? [])];
  const staleSources: string[] = [...(options?.staleSources ?? [])];

  return {
    devices,
    emergencyStates,
    volcanoes,
    geohazardCache,
    drills,
    staleSources,

    async findDeviceByTokenHash(tokenHash) {
      const hex = tokenHash.toString("hex");
      for (const d of devices.values()) {
        if (d.sessionTokenHash.toString("hex") === hex) {
          return { ...d };
        }
      }
      return null;
    },

    async createDevice(input) {
      const record: CitizenDeviceRecord = {
        id: randomUUID(),
        publicTag: input.publicTag,
        sessionTokenHash: Buffer.from(input.sessionTokenHash),
        vulnerability: input.vulnerability,
        consentGivenAt: input.consentGivenAt,
        pushEndpoint: null,
        pushP256dh: null,
        pushAuth: null,
        nearestVolcanoCode: null,
        lat: null,
        lng: null,
        accuracyM: null,
        distanceKm: null,
        bearingDeg: null,
        sectorName: null,
        insidePrimaryZone: false,
        inSectorWarning: false,
        gridKey: null,
        locationUpdatedAt: null,
        lastSeenAt: input.now,
        createdAt: input.now,
      };
      devices.set(record.id, record);
      return { ...record };
    },

    async updateDeviceProfile(id, input) {
      const existing = devices.get(id);
      if (!existing) return null;
      const updated: CitizenDeviceRecord = {
        ...existing,
        vulnerability: input.vulnerability,
        consentGivenAt: input.consentGivenAt,
        lastSeenAt: input.now,
      };
      devices.set(id, updated);
      return { ...updated };
    },

    async updateDeviceLocation(id, patch) {
      const existing = devices.get(id);
      if (!existing) return null;
      const updated: CitizenDeviceRecord = {
        ...existing,
        ...patch,
      };
      devices.set(id, updated);
      return { ...updated };
    },

    async savePushSubscription(id, subscription, now) {
      const existing = devices.get(id);
      if (!existing) return null;
      const updated: CitizenDeviceRecord = {
        ...existing,
        pushEndpoint: subscription.endpoint,
        pushP256dh: subscription.p256dh,
        pushAuth: subscription.auth,
        lastSeenAt: now,
      };
      devices.set(id, updated);
      return { ...updated };
    },

    async clearPushSubscription(id) {
      const existing = devices.get(id);
      if (!existing) return;
      devices.set(id, {
        ...existing,
        pushEndpoint: null,
        pushP256dh: null,
        pushAuth: null,
      });
    },

    async listPushSubscribersByVolcano(volcanoCode) {
      const list: PushSubscriberRecord[] = [];
      for (const device of devices.values()) {
        if (
          device.nearestVolcanoCode === volcanoCode &&
          (device.insidePrimaryZone || device.inSectorWarning) &&
          device.pushEndpoint &&
          device.pushP256dh &&
          device.pushAuth
        ) {
          list.push({
            deviceId: device.id,
            publicTag: device.publicTag,
            nearestVolcanoCode: device.nearestVolcanoCode,
            distanceKm: device.distanceKm,
            pushEndpoint: device.pushEndpoint,
            pushP256dh: device.pushP256dh,
            pushAuth: device.pushAuth,
          });
        }
      }
      return list;
    },

    async listAllPushSubscribers() {
      const list: PushSubscriberRecord[] = [];
      for (const device of devices.values()) {
        if (device.pushEndpoint && device.pushP256dh && device.pushAuth) {
          list.push({
            deviceId: device.id,
            publicTag: device.publicTag,
            nearestVolcanoCode: device.nearestVolcanoCode ?? "ALL",
            distanceKm: device.distanceKm,
            pushEndpoint: device.pushEndpoint,
            pushP256dh: device.pushP256dh,
            pushAuth: device.pushAuth,
          });
        }
      }
      return list;
    },

    async deleteDevice(id) {
      devices.delete(id);
      emergencyStates.delete(id);
    },

    async listVolcanoesWithRecommendations() {
      return Array.from(volcanoes.values());
    },

    async getVolcanoSummary(volcanoCode) {
      const v = volcanoes.get(volcanoCode);
      return v
        ? {
            code: v.code,
            name: v.name,
            statusLevel: v.statusLevel,
            statusLabel: v.statusLabel,
          }
        : null;
    },

    async getGeohazardPayload(gridKey) {
      return geohazardCache.get(gridKey) ?? null;
    },

    async getActiveEmergencyForVolcano(volcanoCode, deviceId, now) {
      const volcano = volcanoes.get(volcanoCode);
      if (!volcano) return null;

      const activeDrill = drills.find(
        (d) =>
          d.volcanoCode === volcanoCode &&
          d.stoppedAt === null &&
          d.expiresAt.getTime() > now.getTime(),
      );
      const isLevelIV = volcano.statusLevel >= 4;
      if (!activeDrill && !isLevelIV) return null;

      const incidentRef = activeDrill
        ? `DRILL-${activeDrill.id}`
        : `LIVE-L4-${volcano.code}-${volcano.statusSince ? volcano.statusSince.toISOString().slice(0, 10) : now.toISOString().slice(0, 10)}`;

      const state = deviceId ? emergencyStates.get(deviceId) ?? null : null;
      const matchingState =
        state && state.incidentRef === incidentRef ? state : null;

      return {
        incident_ref: incidentRef,
        is_drill: Boolean(activeDrill),
        drill_id: activeDrill?.id ?? null,
        drill_expires_at: activeDrill ? activeDrill.expiresAt.toISOString() : null,
        volcano: {
          code: volcano.code,
          name: volcano.name,
          status_level: volcano.statusLevel,
          status_label: volcano.statusLabel,
        },
        my_state: matchingState
          ? {
              reported_status: matchingState.reportedStatus,
              mobility_state: matchingState.mobilityState,
              displacement_m: matchingState.displacementM,
              reported_at: matchingState.reportedAt.toISOString(),
            }
          : null,
        prompt_reconfirm:
          matchingState?.mobilityState === "auto_exited_zone"
            ? "exited_zone"
            : null,
      };
    },

    async getActiveBroadcastDrill() {
      return null;
    },

    async getEmergencyState(deviceId) {
      const s = emergencyStates.get(deviceId);
      return s ? { ...s } : null;
    },

    async upsertEmergencyState(input) {
      const saved = { ...input };
      emergencyStates.set(input.deviceId, saved);
      return { ...saved };
    },

    async getStaleSources() {
      return [...staleSources].sort();
    },
  };
}
