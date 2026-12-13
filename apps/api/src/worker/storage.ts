import {
  Prisma,
  type AssignmentOrigin,
  type AssignmentStatus,
  type PrismaClient,
  type RecommendationCategory,
  type WorkPriority,
} from "@prisma/client";
import { prisma } from "../db";
import { getSseBroadcastHub } from "../events";
import type { LlmClient } from "../llm";
import { evaluateZonesFromRecommendation } from "../routes/citizen/risk";
import {
  proposeAssignments,
  type PicAgency,
  type PicAssignmentCandidate,
} from "../pic/assignment-engine";
import { AGENCY_SEEDS, seedAgencies } from "../seed/agencies";
import { formatStatusSince, isRecommendationCurrent } from "./mappers";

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

export type RecommendationChangeOutcome =
  | "queued"
  | "needs_review"
  | "restored"
  | "unchanged";

export interface ProposalProcessSummary {
  queuedBackfill: number;
  processed: number;
  proposed: number;
  skipped: number;
}

export interface RefreshCurrentSummary {
  activated: number;
  archived: number;
}

export interface PurgeRetentionSummary {
  sessions: number;
  recommendations: number;
  auditLogs: number;
  llmUsage: number;
}

export interface SyncStorage {
  getSyncState(job: SyncJobName): Promise<SyncStateRecord | null>;
  listSyncStates(): Promise<SyncStateRecord[]>;
  saveSyncState(record: SyncStateRecord): Promise<void>;

  countVolcanoes(): Promise<number>;
  getVolcanoLevels(): Promise<Map<string, number>>;
  upsertVolcano(input: VolcanoUpsertInput): Promise<void>;
  getVolcanoStatusSince?(volcanoCode: string): Promise<string | null>;
  updateVarOfficialStatusSince?(
    volcanoCode: string,
    sinceDate: string | null,
  ): Promise<void>;

  getVolcanoRecommendationRef(
    volcanoCode: string,
    source: "VAR" | "VEN",
  ): Promise<string | null>;
  upsertVolcanoRecommendation(
    input: VolcanoRecommendationUpsertInput,
  ): Promise<void>;

  upsertRecommendation(input: RecommendationUpsertInput): Promise<void>;
  applyRecommendationChangeRule?(
    recommendationId: string,
    contentHash: string,
    nowDate?: Date,
  ): Promise<RecommendationChangeOutcome>;
  processProposalQueue?(options?: {
    limit?: number;
    llmClient?: LlmClient | null;
    nowDate?: Date;
  }): Promise<ProposalProcessSummary>;
  refreshCurrentFlags?(nowDate?: Date): Promise<RefreshCurrentSummary>;
  purgeRetention?(nowDate?: Date): Promise<PurgeRetentionSummary>;

  hasSeenEvent(source: "VEN" | "VONA", ref: string): Promise<boolean>;
  markEventSeen(source: "VEN" | "VONA", ref: string, seenAt: Date): Promise<void>;
}

const PRIORITY_ORDER: Readonly<Record<WorkPriority, number>> = {
  Kritis: 0,
  Tinggi: 1,
  Sedang: 2,
  Rendah: 3,
};

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const EIGHT_DAYS_MS = 8 * 24 * 60 * 60 * 1000;
const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;
const ONE_EIGHTY_DAYS_MS = 180 * 24 * 60 * 60 * 1000;
const THREE_SIXTY_FIVE_DAYS_MS = 365 * 24 * 60 * 60 * 1000;

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function wibDateKeyFromDate(date: Date): string {
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  return new Date(wibMs).toISOString().slice(0, 10);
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

    async getVolcanoStatusSince(volcanoCode) {
      const row = await db.volcano.findUnique({
        where: { code: volcanoCode },
        select: { statusSince: true },
      });
      return formatStatusSince(row?.statusSince);
    },

    async updateVarOfficialStatusSince(volcanoCode, sinceDate) {
      if (!sinceDate) return;
      await db.recommendation.updateMany({
        where: { id: `VAR-${volcanoCode}` },
        data: { officialStatusSince: sinceDate },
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

      // Segarkan status zona warga (radius & sektor bahaya) jika rekomendasi gunung berubah
      if (
        typeof db.citizenDevice?.findMany === "function" &&
        typeof db.volcanoRecommendation?.findFirst === "function"
      ) {
        const latestRec = await db.volcanoRecommendation.findFirst({
          where: { volcanoCode: input.volcanoCode },
          orderBy: { publishedAt: "desc" },
        });
        if (latestRec) {
          const devices = await db.citizenDevice.findMany({
            where: { nearestVolcanoCode: input.volcanoCode },
            select: {
              id: true,
              distanceKm: true,
              bearingDeg: true,
              sectorName: true,
              insidePrimaryZone: true,
              inSectorWarning: true,
            },
          });
          const latestExtracted =
            typeof latestRec.extracted === "object" &&
            latestRec.extracted !== null &&
            !Array.isArray(latestRec.extracted)
              ? (latestRec.extracted as Record<string, unknown>)
              : null;
          const hub = getSseBroadcastHub();

          for (const d of devices) {
            if (
              d.distanceKm === null ||
              d.bearingDeg === null ||
              !d.sectorName
            ) {
              continue;
            }
            const evalRes = evaluateZonesFromRecommendation(
              d.distanceKm,
              d.bearingDeg,
              d.sectorName as
                | "utara"
                | "timur laut"
                | "timur"
                | "tenggara"
                | "selatan"
                | "barat daya"
                | "barat"
                | "barat laut",
              {
                recommendation: latestRec.recommendation,
                extracted: latestExtracted,
                extractionStatus: latestRec.extractionStatus,
              },
            );
            const inHazardZone =
              evalRes.inside_primary_zone || evalRes.in_sector_warning;
            if (
              d.insidePrimaryZone !== evalRes.inside_primary_zone ||
              d.inSectorWarning !== evalRes.in_sector_warning
            ) {
              await db.citizenDevice.update({
                where: { id: d.id },
                data: {
                  insidePrimaryZone: evalRes.inside_primary_zone,
                  inSectorWarning: evalRes.in_sector_warning,
                },
              });
            }
            hub.updateCitizenVolcano(d.id, input.volcanoCode, inHazardZone);
          }
        }
      }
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

    async applyRecommendationChangeRule(
      recommendationId,
      contentHash,
      nowDate = new Date(),
    ) {
      const assignment = await db.assignment.findUnique({
        where: { recommendationId },
        select: { status: true, basedOnHash: true },
      });

      if (!assignment) {
        await db.proposalQueue.upsert({
          where: { recommendationId },
          create: {
            recommendationId,
            includeApproved: false,
            requestedBy: null,
            requestedAt: nowDate,
          },
          update: {
            requestedAt: nowDate,
          },
        });
        return "queued";
      }

      if (assignment.status === "proposed") {
        if (assignment.basedOnHash !== contentHash) {
          await db.proposalQueue.upsert({
            where: { recommendationId },
            create: {
              recommendationId,
              includeApproved: false,
              requestedBy: null,
              requestedAt: nowDate,
            },
            update: {
              requestedAt: nowDate,
            },
          });
          return "queued";
        }
        return "unchanged";
      }

      if (assignment.status === "approved") {
        if (assignment.basedOnHash !== contentHash) {
          await db.$transaction([
            db.assignment.update({
              where: { recommendationId },
              data: { status: "needs_review" },
            }),
            db.auditLog.create({
              data: {
                at: nowDate,
                operatorId: null,
                action: "needs_review",
                target: recommendationId,
                detail: {
                  prev_hash: assignment.basedOnHash,
                  new_hash: contentHash,
                },
              },
            }),
          ]);
          return "needs_review";
        }
        return "unchanged";
      }

      if (
        assignment.status === "needs_review" &&
        assignment.basedOnHash === contentHash
      ) {
        await db.$transaction([
          db.assignment.update({
            where: { recommendationId },
            data: { status: "approved" },
          }),
          db.auditLog.create({
            data: {
              at: nowDate,
              operatorId: null,
              action: "auto_restored_approved",
              target: recommendationId,
              detail: { content_hash: contentHash },
            },
          }),
        ]);
        return "restored";
      }

      return "unchanged";
    },

    async processProposalQueue(options = {}) {
      const limit = Math.max(1, Math.min(30, options.limit ?? 30));
      const nowDate = options.nowDate ?? new Date();

      await seedAgencies(db);

      // Backfill otomatis: rekomendasi aktif tanpa assignment dan belum di antrean
      const missingRecs = await db.recommendation.findMany({
        where: {
          isCurrent: true,
          assignment: null,
          proposalQueue: null,
        },
        select: { id: true },
      });

      let queuedBackfill = 0;
      if (missingRecs.length > 0) {
        const res = await db.proposalQueue.createMany({
          data: missingRecs.map((r) => ({
            recommendationId: r.id,
            includeApproved: false,
            requestedBy: null,
            requestedAt: nowDate,
          })),
          skipDuplicates: true,
        });
        queuedBackfill = res.count;
      }

      const queuedRows = await db.proposalQueue.findMany({
        include: {
          recommendation: {
            include: { assignment: true },
          },
        },
        orderBy: { requestedAt: "asc" },
      });

      if (queuedRows.length === 0) {
        return { queuedBackfill, processed: 0, proposed: 0, skipped: 0 };
      }

      queuedRows.sort((a, b) => {
        const pa = PRIORITY_ORDER[a.recommendation.priority] ?? 9;
        const pb = PRIORITY_ORDER[b.recommendation.priority] ?? 9;
        if (pa !== pb) return pa - pb;
        return a.requestedAt.getTime() - b.requestedAt.getTime();
      });

      const batchRows = queuedRows.slice(0, limit);
      const skipIds: string[] = [];
      const candidates: PicAssignmentCandidate[] = [];
      const existingById = new Map<string, boolean>();

      for (const row of batchRows) {
        const rec = row.recommendation;
        const existingStatus = rec.assignment?.status;
        if (!rec.isCurrent || (existingStatus === "approved" && !row.includeApproved)) {
          skipIds.push(row.recommendationId);
          continue;
        }
        existingById.set(rec.id, Boolean(rec.assignment));
        candidates.push({
          id: rec.id,
          category: rec.category,
          title: rec.title,
          location: rec.location,
          province: rec.province,
          officialStatus: rec.officialStatus,
          recommendationText: rec.recommendationText,
          recommendationPts: asStringArray(rec.recommendationPts),
          priority: rec.priority,
          contentHash: rec.contentHash,
        });
      }

      if (skipIds.length > 0) {
        await db.proposalQueue.deleteMany({
          where: { recommendationId: { in: skipIds } },
        });
      }

      if (candidates.length === 0) {
        return {
          queuedBackfill,
          processed: skipIds.length,
          proposed: 0,
          skipped: skipIds.length,
        };
      }

      const agencyRows = await db.agency.findMany();
      const agencies: PicAgency[] = agencyRows.map((a) => ({
        id: a.id,
        name: a.name,
        role: a.role,
        division: a.division,
        keywords: asStringArray(a.keywords),
        regionFocus: a.regionFocus,
        maxCapacity: a.maxCapacity,
        active: a.active,
      }));

      const loadRows = await db.assignment.groupBy({
        by: ["primaryAgencyId"],
        where: { recommendation: { isCurrent: true } },
        _count: { _all: true },
      });
      const loads = new Map<string, number>();
      for (const lr of loadRows) {
        loads.set(lr.primaryAgencyId, lr._count._all);
      }

      const proposals = await proposeAssignments(candidates, agencies, loads, {
        llmClient: options.llmClient,
      });

      let proposed = 0;
      await db.$transaction(async (tx) => {
        for (const p of proposals) {
          const hasExisting = existingById.get(p.recommendationId) ?? false;
          if (hasExisting) {
            await tx.assignment.update({
              where: { recommendationId: p.recommendationId },
              data: {
                status: "proposed",
                origin: p.origin,
                model: p.model,
                basedOnHash: p.basedOnHash,
                primaryAgencyId: p.primaryAgencyId,
                supportAgencyIds: p.supportAgencyIds as Prisma.InputJsonValue,
                priority: p.priority,
                slaTarget: p.slaTarget,
                pointOwners: p.pointOwners as Prisma.InputJsonValue,
                reason: p.reason,
                approvedBy: null,
                approvedAt: null,
                approvedSnapshot: Prisma.DbNull,
                updatedBy: null,
                version: { increment: 1 },
              },
            });
          } else {
            await tx.assignment.create({
              data: {
                recommendationId: p.recommendationId,
                status: "proposed",
                origin: p.origin,
                model: p.model,
                basedOnHash: p.basedOnHash,
                primaryAgencyId: p.primaryAgencyId,
                supportAgencyIds: p.supportAgencyIds as Prisma.InputJsonValue,
                priority: p.priority,
                slaTarget: p.slaTarget,
                pointOwners: p.pointOwners as Prisma.InputJsonValue,
                extraActions: [] as Prisma.InputJsonValue,
                reason: p.reason,
                note: null,
                version: 1,
              },
            });
          }

          await tx.proposalQueue.deleteMany({
            where: { recommendationId: p.recommendationId },
          });

          await tx.auditLog.create({
            data: {
              at: nowDate,
              operatorId: null,
              action: "propose",
              target: p.recommendationId,
              detail: {
                origin: p.origin,
                model: p.model,
                primary_agency_id: p.primaryAgencyId,
              },
            },
          });

                    proposed += 1;
        }
      }, { maxWait: 10_000, timeout: 60_000 });

      return {
        queuedBackfill,
        processed: proposed + skipIds.length,
        proposed,
        skipped: skipIds.length,
      };
    },

    async refreshCurrentFlags(nowDate = new Date()) {
      const cutoff = new Date(nowDate.getTime() - THIRTY_DAYS_MS);

      const archivedRes = await db.recommendation.updateMany({
        where: {
          category: { not: "VAR" },
          isCurrent: true,
          publishedAt: { lt: cutoff },
        },
        data: { isCurrent: false },
      });

      const activatedRes = await db.recommendation.updateMany({
        where: {
          isCurrent: false,
          OR: [{ category: "VAR" }, { publishedAt: { gte: cutoff } }],
        },
        data: { isCurrent: true },
      });

      return {
        activated: activatedRes.count,
        archived: archivedRes.count,
      };
    },

    async purgeRetention(nowDate = new Date()) {
      const nowMs = nowDate.getTime();
      const sevenDaysAgo = new Date(nowMs - SEVEN_DAYS_MS);
      const eightDaysAgo = new Date(nowMs - EIGHT_DAYS_MS);
      const fourteenDaysAgo = new Date(nowMs - FOURTEEN_DAYS_MS);
      const recCutoff = new Date(nowMs - ONE_EIGHTY_DAYS_MS);
      const auditCutoff = new Date(nowMs - THREE_SIXTY_FIVE_DAYS_MS);
      const llmDayCutoff = wibDateKeyFromDate(new Date(nowMs - NINETY_DAYS_MS));

      const [sessionsRes, recsRes, auditRes, llmRes] = await db.$transaction([
        db.operatorSession.deleteMany({
          where: {
            OR: [
              { revokedAt: { lt: sevenDaysAgo } },
              { createdAt: { lt: fourteenDaysAgo } },
              { lastSeenAt: { lt: eightDaysAgo } },
            ],
          },
        }),
        db.recommendation.deleteMany({
          where: {
            isCurrent: false,
            publishedAt: { lt: recCutoff },
          },
        }),
        db.auditLog.deleteMany({
          where: { at: { lt: auditCutoff } },
        }),
        db.llmUsage.deleteMany({
          where: { day: { lt: llmDayCutoff } },
        }),
      ]);

      return {
        sessions: sessionsRes.count,
        recommendations: recsRes.count,
        auditLogs: auditRes.count,
        llmUsage: llmRes.count,
      };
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

export interface MemoryAssignmentRecord {
  recommendationId: string;
  status: AssignmentStatus;
  origin: AssignmentOrigin;
  model: string | null;
  basedOnHash: string;
  primaryAgencyId: string;
  supportAgencyIds: string[];
  priority: WorkPriority;
  slaTarget: string;
  pointOwners: (string | null)[];
  extraActions: Array<{ agency_id: string; text: string; added_by?: string | null }>;
  reason: string | null;
  note: string | null;
  approvedSnapshot: Record<string, unknown> | null;
  version: number;
  approvedBy: string | null;
  approvedAt: Date | null;
  updatedBy: string | null;
  updatedAt: Date;
}

export interface MemoryProposalQueueRecord {
  recommendationId: string;
  includeApproved: boolean;
  requestedBy: string | null;
  requestedAt: Date;
}

export interface MemoryAuditLogRecord {
  at: Date;
  operatorId: string | null;
  action: string;
  target: string | null;
  detail: Record<string, unknown> | null;
}

export interface MemorySyncStorage extends SyncStorage {
  readonly syncStates: Map<SyncJobName, SyncStateRecord>;
  readonly volcanoes: Map<string, VolcanoUpsertInput>;
  readonly volcanoRecommendations: Map<string, VolcanoRecommendationUpsertInput>;
  readonly recommendations: Map<string, RecommendationUpsertInput>;
  readonly agencies: Map<string, PicAgency>;
  readonly assignments: Map<string, MemoryAssignmentRecord>;
  readonly proposalQueue: Map<string, MemoryProposalQueueRecord>;
  readonly auditLogs: MemoryAuditLogRecord[];
  readonly seenEvents: Set<string>;
}

function createSeededMemoryAgencies(): Map<string, PicAgency> {
  const map = new Map<string, PicAgency>();
  for (const seed of AGENCY_SEEDS) {
    map.set(seed.id, {
      id: seed.id,
      name: seed.name,
      role: seed.role,
      division: seed.division ?? null,
      keywords: asStringArray(seed.keywords),
      regionFocus: seed.regionFocus ?? null,
      maxCapacity: seed.maxCapacity,
      active: true,
    });
  }
  return map;
}

export function createMemorySyncStorage(): MemorySyncStorage {
  const syncStates = new Map<SyncJobName, SyncStateRecord>();
  const volcanoes = new Map<string, VolcanoUpsertInput>();
  const volcanoRecommendations = new Map<
    string,
    VolcanoRecommendationUpsertInput
  >();
  const recommendations = new Map<string, RecommendationUpsertInput>();
  const agencies = createSeededMemoryAgencies();
  const assignments = new Map<string, MemoryAssignmentRecord>();
  const proposalQueue = new Map<string, MemoryProposalQueueRecord>();
  const auditLogs: MemoryAuditLogRecord[] = [];
  const seenEvents = new Set<string>();

  return {
    syncStates,
    volcanoes,
    volcanoRecommendations,
    recommendations,
    agencies,
    assignments,
    proposalQueue,
    auditLogs,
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

    async getVolcanoStatusSince(volcanoCode) {
      return formatStatusSince(volcanoes.get(volcanoCode)?.statusSince);
    },

    async updateVarOfficialStatusSince(volcanoCode, sinceDate) {
      if (!sinceDate) return;
      const existing = recommendations.get(`VAR-${volcanoCode}`);
      if (existing) {
        existing.officialStatusSince = sinceDate;
      }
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

    async applyRecommendationChangeRule(
      recommendationId,
      contentHash,
      nowDate = new Date(),
    ) {
      const existing = assignments.get(recommendationId);
      if (!existing) {
        proposalQueue.set(recommendationId, {
          recommendationId,
          includeApproved: false,
          requestedBy: null,
          requestedAt: nowDate,
        });
        return "queued";
      }

      if (existing.status === "proposed") {
        if (existing.basedOnHash !== contentHash) {
          proposalQueue.set(recommendationId, {
            recommendationId,
            includeApproved: false,
            requestedBy: null,
            requestedAt: nowDate,
          });
          return "queued";
        }
        return "unchanged";
      }

      if (existing.status === "approved") {
        if (existing.basedOnHash !== contentHash) {
          existing.status = "needs_review";
          auditLogs.push({
            at: nowDate,
            operatorId: null,
            action: "needs_review",
            target: recommendationId,
            detail: {
              prev_hash: existing.basedOnHash,
              new_hash: contentHash,
            },
          });
          return "needs_review";
        }
        return "unchanged";
      }

      if (
        existing.status === "needs_review" &&
        existing.basedOnHash === contentHash
      ) {
        existing.status = "approved";
        auditLogs.push({
          at: nowDate,
          operatorId: null,
          action: "auto_restored_approved",
          target: recommendationId,
          detail: { content_hash: contentHash },
        });
        return "restored";
      }

      return "unchanged";
    },

    async processProposalQueue(options = {}) {
      const limit = Math.max(1, Math.min(30, options.limit ?? 30));
      const nowDate = options.nowDate ?? new Date();

      let queuedBackfill = 0;
      for (const rec of recommendations.values()) {
        if (
          rec.isCurrent &&
          !assignments.has(rec.id) &&
          !proposalQueue.has(rec.id)
        ) {
          proposalQueue.set(rec.id, {
            recommendationId: rec.id,
            includeApproved: false,
            requestedBy: null,
            requestedAt: nowDate,
          });
          queuedBackfill += 1;
        }
      }

      const queuedRows = Array.from(proposalQueue.values())
        .map((q) => ({
          queue: q,
          rec: recommendations.get(q.recommendationId),
        }))
        .filter(
          (entry): entry is {
            queue: MemoryProposalQueueRecord;
            rec: RecommendationUpsertInput;
          } => Boolean(entry.rec),
        );

      queuedRows.sort((a, b) => {
        const pa = PRIORITY_ORDER[a.rec.priority] ?? 9;
        const pb = PRIORITY_ORDER[b.rec.priority] ?? 9;
        if (pa !== pb) return pa - pb;
        return a.queue.requestedAt.getTime() - b.queue.requestedAt.getTime();
      });

      const batch = queuedRows.slice(0, limit);
      const candidates: PicAssignmentCandidate[] = [];
      let skipped = 0;

      for (const { queue, rec } of batch) {
        const existing = assignments.get(rec.id);
        if (!rec.isCurrent || (existing?.status === "approved" && !queue.includeApproved)) {
          proposalQueue.delete(rec.id);
          skipped += 1;
          continue;
        }
        candidates.push({
          id: rec.id,
          category: rec.category,
          title: rec.title,
          location: rec.location,
          province: rec.province,
          officialStatus: rec.officialStatus,
          recommendationText: rec.recommendationText,
          recommendationPts: rec.recommendationPts,
          priority: rec.priority,
          contentHash: rec.contentHash,
        });
      }

      if (candidates.length === 0) {
        return {
          queuedBackfill,
          processed: skipped,
          proposed: 0,
          skipped,
        };
      }

      const loads = new Map<string, number>();
      for (const assignment of assignments.values()) {
        const rec = recommendations.get(assignment.recommendationId);
        if (rec?.isCurrent) {
          loads.set(
            assignment.primaryAgencyId,
            (loads.get(assignment.primaryAgencyId) ?? 0) + 1,
          );
        }
      }

      const proposals = await proposeAssignments(
        candidates,
        Array.from(agencies.values()),
        loads,
        { llmClient: options.llmClient },
      );

      let proposed = 0;
      for (const p of proposals) {
        const existing = assignments.get(p.recommendationId);
        if (existing) {
          assignments.set(p.recommendationId, {
            ...existing,
            status: "proposed",
            origin: p.origin,
            model: p.model,
            basedOnHash: p.basedOnHash,
            primaryAgencyId: p.primaryAgencyId,
            supportAgencyIds: p.supportAgencyIds,
            priority: p.priority,
            slaTarget: p.slaTarget,
            pointOwners: p.pointOwners,
            reason: p.reason,
            approvedBy: null,
            approvedAt: null,
            approvedSnapshot: null,
            updatedBy: null,
            updatedAt: nowDate,
            version: existing.version + 1,
          });
        } else {
          assignments.set(p.recommendationId, {
            recommendationId: p.recommendationId,
            status: "proposed",
            origin: p.origin,
            model: p.model,
            basedOnHash: p.basedOnHash,
            primaryAgencyId: p.primaryAgencyId,
            supportAgencyIds: p.supportAgencyIds,
            priority: p.priority,
            slaTarget: p.slaTarget,
            pointOwners: p.pointOwners,
            extraActions: [],
            reason: p.reason,
            note: null,
            approvedSnapshot: null,
            version: 1,
            approvedBy: null,
            approvedAt: null,
            updatedBy: null,
            updatedAt: nowDate,
          });
        }

        proposalQueue.delete(p.recommendationId);
        auditLogs.push({
          at: nowDate,
          operatorId: null,
          action: "propose",
          target: p.recommendationId,
          detail: {
            origin: p.origin,
            model: p.model,
            primary_agency_id: p.primaryAgencyId,
          },
        });
        proposed += 1;
      }

      return {
        queuedBackfill,
        processed: proposed + skipped,
        proposed,
        skipped,
      };
    },

    async refreshCurrentFlags(nowDate = new Date()) {
      let activated = 0;
      let archived = 0;

      for (const rec of recommendations.values()) {
        const nextCurrent = isRecommendationCurrent(
          rec.category,
          rec.publishedAt,
          nowDate,
        );
        if (rec.isCurrent !== nextCurrent) {
          rec.isCurrent = nextCurrent;
          if (nextCurrent) activated += 1;
          else archived += 1;
        }
      }

      return { activated, archived };
    },

    async purgeRetention(nowDate = new Date()) {
      const recCutoffMs = nowDate.getTime() - ONE_EIGHTY_DAYS_MS;
      const auditCutoffMs = nowDate.getTime() - THREE_SIXTY_FIVE_DAYS_MS;

      let deletedRecs = 0;
      for (const [id, rec] of recommendations.entries()) {
        if (!rec.isCurrent && rec.publishedAt.getTime() < recCutoffMs) {
          recommendations.delete(id);
          assignments.delete(id);
          proposalQueue.delete(id);
          deletedRecs += 1;
        }
      }

      let deletedLogs = 0;
      for (let i = auditLogs.length - 1; i >= 0; i -= 1) {
        if (auditLogs[i]!.at.getTime() < auditCutoffMs) {
          auditLogs.splice(i, 1);
          deletedLogs += 1;
        }
      }

      return {
        sessions: 0,
        recommendations: deletedRecs,
        auditLogs: deletedLogs,
        llmUsage: 0,
      };
    },

    async hasSeenEvent(source, ref) {
      return seenEvents.has(`${source}|${ref}`);
    },

    async markEventSeen(source, ref) {
      seenEvents.add(`${source}|${ref}`);
    },
  };
}
