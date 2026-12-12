import type {
  Prisma,
  PrismaClient,
  RecommendationCategory,
  WorkPriority,
} from "@prisma/client";
import { prisma } from "../db";

export type SyncJobName =
  | "volcano_list"
  | "var"
  | "ven"
  | "vona"
  | "ground_movement"
  | "earthquake";

export interface SyncStateRecord {
  job: SyncJobName;
  lastSuccessAt: Date | null;
  lastAttemptAt: Date | null;
  consecutiveFails: number;
  lastError: string | null;
  notBefore: Date | null;
}

export interface VolcanoUpsertInput {
  code: string;
  name: string;
  nameNorm: string;
  regency: string | null;
  province: string | null;
  nearestCity: string | null;
  elevationM: number | null;
  lat: number;
  lng: number;
  statusLevel: number;
  statusLabel: string;
  statusSince: Date | null;
  statusTz: string | null;
  hasVona: boolean;
  smithsonianId: number | null;
  fetchedAt: Date;
}

export interface VolcanoRecommendationUpsertInput {
  volcanoCode: string;
  source: "VAR" | "VEN";
  sourceRef: string;
  publishedAt: Date;
  recommendation: string;
  extracted: Record<string, unknown> | null;
  extractionStatus: "pending" | "ok" | "heuristic" | "failed";
  fetchedAt: Date;
}

export interface RecommendationUpsertInput {
  id: string;
  category: RecommendationCategory;
  sourceRef: string;
  title: string;
  location: string;
  province: string | null;
  lat: number | null;
  lng: number | null;
  officialStatus: string;
  officialStatusSince: string | null;
  volcanoCode: string | null;
  magnitude: number | null;
  depthKm: number | null;
  tsunamiPotential: boolean | null;
  publishedAt: Date;
  publishedTz: string | null;
  reporter: string | null;
  recommendationText: string;
  recommendationPts: string[];
  sourceUrl: string | null;
  priority: WorkPriority;
  contentHash: string;
  isCurrent: boolean;
  fetchedAt: Date;
}

export interface SyncStorage {
  getSyncState(job: SyncJobName): Promise<SyncStateRecord | null>;
  listSyncStates(): Promise<SyncStateRecord[]>;
  saveSyncState(record: SyncStateRecord): Promise<void>;

  countVolcanoes(): Promise<number>;
  getVolcanoLevels(): Promise<Map<string, number>>;
  upsertVolcano(input: VolcanoUpsertInput): Promise<void>;

  getVolcanoRecommendationRef(
    volcanoCode: string,
    source: "VAR" | "VEN",
  ): Promise<string | null>;
  upsertVolcanoRecommendation(
    input: VolcanoRecommendationUpsertInput,
  ): Promise<void>;

  upsertRecommendation(input: RecommendationUpsertInput): Promise<void>;

  hasSeenEvent(source: "VEN" | "VONA", ref: string): Promise<boolean>;
  markEventSeen(source: "VEN" | "VONA", ref: string, seenAt: Date): Promise<void>;
}

export function createPrismaSyncStorage(
  db: PrismaClient = prisma,
): SyncStorage {
  return {
    async getSyncState(job) {
      const row = await db.syncState.findUnique({ where: { job } });
      if (!row) return null;
      return {
        job: row.job as SyncJobName,
        lastSuccessAt: row.lastSuccessAt,
        lastAttemptAt: row.lastAttemptAt,
        consecutiveFails: row.consecutiveFails,
        lastError: row.lastError,
        notBefore: row.notBefore,
      };
    },

    async listSyncStates() {
      const rows = await db.syncState.findMany();
      return rows.map((row) => ({
        job: row.job as SyncJobName,
        lastSuccessAt: row.lastSuccessAt,
        lastAttemptAt: row.lastAttemptAt,
        consecutiveFails: row.consecutiveFails,
        lastError: row.lastError,
        notBefore: row.notBefore,
      }));
    },

    async saveSyncState(record) {
      await db.syncState.upsert({
        where: { job: record.job },
        create: {
          job: record.job,
          lastSuccessAt: record.lastSuccessAt,
          lastAttemptAt: record.lastAttemptAt,
          consecutiveFails: record.consecutiveFails,
          lastError: record.lastError,
          notBefore: record.notBefore,
        },
        update: {
          lastSuccessAt: record.lastSuccessAt,
          lastAttemptAt: record.lastAttemptAt,
          consecutiveFails: record.consecutiveFails,
          lastError: record.lastError,
          notBefore: record.notBefore,
        },
      });
    },

    async countVolcanoes() {
      return db.volcano.count();
    },

    async getVolcanoLevels() {
      const rows = await db.volcano.findMany({
        select: { code: true, statusLevel: true },
      });
      return new Map(rows.map((r) => [r.code, r.statusLevel]));
    },

    async upsertVolcano(input) {
      await db.volcano.upsert({
        where: { code: input.code },
        create: input,
        update: {
          name: input.name,
          nameNorm: input.nameNorm,
          regency: input.regency,
          province: input.province,
          nearestCity: input.nearestCity,
          elevationM: input.elevationM,
          lat: input.lat,
          lng: input.lng,
          statusLevel: input.statusLevel,
          statusLabel: input.statusLabel,
          statusSince: input.statusSince,
          statusTz: input.statusTz,
          hasVona: input.hasVona,
          smithsonianId: input.smithsonianId,
          fetchedAt: input.fetchedAt,
        },
      });
    },

    async getVolcanoRecommendationRef(volcanoCode, source) {
      const row = await db.volcanoRecommendation.findUnique({
        where: { volcanoCode_source: { volcanoCode, source } },
        select: { sourceRef: true },
      });
      return row?.sourceRef ?? null;
    },

    async upsertVolcanoRecommendation(input) {
      const extractedJson = input.extracted
        ? (input.extracted as Prisma.InputJsonValue)
        : undefined;
      await db.volcanoRecommendation.upsert({
        where: {
          volcanoCode_source: {
            volcanoCode: input.volcanoCode,
            source: input.source,
          },
        },
        create: {
          volcanoCode: input.volcanoCode,
          source: input.source,
          sourceRef: input.sourceRef,
          publishedAt: input.publishedAt,
          recommendation: input.recommendation,
          extracted: extractedJson,
          extractionStatus: input.extractionStatus,
          fetchedAt: input.fetchedAt,
        },
        update: {
          sourceRef: input.sourceRef,
          publishedAt: input.publishedAt,
          recommendation: input.recommendation,
          extracted: extractedJson,
          extractionStatus: input.extractionStatus,
          fetchedAt: input.fetchedAt,
        },
      });
    },

    async upsertRecommendation(input) {
      await db.recommendation.upsert({
        where: { id: input.id },
        create: {
          ...input,
          recommendationPts: input.recommendationPts as Prisma.InputJsonValue,
        },
        update: {
          sourceRef: input.sourceRef,
          title: input.title,
          location: input.location,
          province: input.province,
          lat: input.lat,
          lng: input.lng,
          officialStatus: input.officialStatus,
          officialStatusSince: input.officialStatusSince,
          volcanoCode: input.volcanoCode,
          magnitude: input.magnitude,
          depthKm: input.depthKm,
          tsunamiPotential: input.tsunamiPotential,
          publishedAt: input.publishedAt,
          publishedTz: input.publishedTz,
          reporter: input.reporter,
          recommendationText: input.recommendationText,
          recommendationPts: input.recommendationPts as Prisma.InputJsonValue,
          sourceUrl: input.sourceUrl,
          priority: input.priority,
          contentHash: input.contentHash,
          isCurrent: input.isCurrent,
          fetchedAt: input.fetchedAt,
        },
      });
    },

    async hasSeenEvent(source, ref) {
      const row = await db.magmaEventSeen.findUnique({
        where: { source_ref: { source, ref } },
        select: { ref: true },
      });
      return row !== null;
    },

    async markEventSeen(source, ref, seenAt) {
      await db.magmaEventSeen.upsert({
        where: { source_ref: { source, ref } },
        create: { source, ref, seenAt },
        update: {},
      });
    },
  };
}

export interface MemorySyncStorage extends SyncStorage {
  readonly syncStates: Map<SyncJobName, SyncStateRecord>;
  readonly volcanoes: Map<string, VolcanoUpsertInput>;
  readonly volcanoRecommendations: Map<string, VolcanoRecommendationUpsertInput>;
  readonly recommendations: Map<string, RecommendationUpsertInput>;
  readonly seenEvents: Set<string>;
}

export function createMemorySyncStorage(): MemorySyncStorage {
  const syncStates = new Map<SyncJobName, SyncStateRecord>();
  const volcanoes = new Map<string, VolcanoUpsertInput>();
  const volcanoRecommendations = new Map<
    string,
    VolcanoRecommendationUpsertInput
  >();
  const recommendations = new Map<string, RecommendationUpsertInput>();
  const seenEvents = new Set<string>();

  return {
    syncStates,
    volcanoes,
    volcanoRecommendations,
    recommendations,
    seenEvents,

    async getSyncState(job) {
      return syncStates.get(job) ?? null;
    },

    async listSyncStates() {
      return Array.from(syncStates.values());
    },

    async saveSyncState(record) {
      syncStates.set(record.job, { ...record });
    },

    async countVolcanoes() {
      return volcanoes.size;
    },

    async getVolcanoLevels() {
      const out = new Map<string, number>();
      for (const [code, v] of volcanoes.entries()) {
        out.set(code, v.statusLevel);
      }
      return out;
    },

    async upsertVolcano(input) {
      volcanoes.set(input.code, { ...input });
    },

    async getVolcanoRecommendationRef(volcanoCode, source) {
      return volcanoRecommendations.get(`${volcanoCode}|${source}`)?.sourceRef ?? null;
    },

    async upsertVolcanoRecommendation(input) {
      volcanoRecommendations.set(`${input.volcanoCode}|${input.source}`, {
        ...input,
      });
    },

    async upsertRecommendation(input) {
      recommendations.set(input.id, { ...input });
    },

    async hasSeenEvent(source, ref) {
      return seenEvents.has(`${source}|${ref}`);
    },

    async markEventSeen(source, ref) {
      seenEvents.add(`${source}|${ref}`);
    },
  };
}
