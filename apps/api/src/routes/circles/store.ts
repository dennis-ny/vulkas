import { randomUUID } from "node:crypto";
import type {
  CircleMemberRole,
  JoinRequestStatus,
  JoinRequestType,
  PrismaClient,
} from "@prisma/client";
import { prisma } from "../../db";

export const MAX_CIRCLE_MEMBERS = 10;
export const MAX_PENDING_REQUESTS = 5;
export const JOIN_REQUEST_TTL_MS = 24 * 60 * 60 * 1000;
export const EXPIRED_SESSION_RETENTION_MS = 24 * 60 * 60 * 1000;

export class CircleCodeCollisionError extends Error {
  constructor() {
    super("Circle code collision");
    this.name = "CircleCodeCollisionError";
  }
}

export interface CircleRecord {
  id: string;
  code: string;
  name: string;
}

export interface MemberRecord {
  id: string;
  circleId: string;
  nickname: string;
  nicknameNorm: string;
  role: CircleMemberRole;
}

export interface JoinRequestRecord {
  id: string;
  circleId: string;
  circleName: string;
  nickname: string;
  nicknameNorm: string;
  type: JoinRequestType;
  targetMemberId: string | null;
  verificationCode: string;
  deviceLabel: string | null;
  status: JoinRequestStatus;
  decidedBy?: string | null;
  decidedAt?: Date | null;
  createdAt: Date;
  expiresAt: Date;
}

export interface CircleSessionRecord {
  id: string;
  memberId: string | null;
  joinRequestId: string | null;
  revoked: boolean;
  lastSeenAt: Date;
}

export type ApproveJoinRequestResult =
  | { ok: true; member: MemberRecord }
  | {
      ok: false;
      code:
        | "NOT_FOUND"
        | "CANNOT_APPROVE_SELF"
        | "CIRCLE_FULL"
        | "NAME_TAKEN";
    };

export type RemoveOrLeaveResult =
  | { ok: true; circleDissolved: boolean }
  | { ok: false; code: "NOT_FOUND" | "LAST_ADMIN" };

export interface CleanupJoinRequestsResult {
  expiredRequests: number;
  deletedSessions: number;
}

export interface CircleStore {
  findSessionByTokenHash(tokenHash: Buffer): Promise<CircleSessionRecord | null>;
  revokeSession(sessionId: string, at: Date): Promise<void>;
  touchSession(sessionId: string, memberId: string | null, at: Date): Promise<void>;

  getMember(memberId: string): Promise<MemberRecord | null>;
  getCircle(circleId: string): Promise<CircleRecord | null>;
  getCircleByCode(code: string): Promise<CircleRecord | null>;
  getJoinRequest(id: string): Promise<JoinRequestRecord | null>;
  markJoinRequestExpired(id: string): Promise<void>;

  countMembers(circleId: string): Promise<number>;
  countPendingRequests(circleId: string, now: Date): Promise<number>;
  findMemberByNickname(circleId: string, nicknameNorm: string): Promise<MemberRecord | null>;
  findPendingDeviceChange(
    circleId: string,
    targetMemberId: string,
    now: Date,
  ): Promise<JoinRequestRecord | null>;

  createCircleWithAdmin(input: {
    code: string;
    name: string;
    nickname: string;
    nicknameNorm: string;
    tokenHash: Buffer;
    now: Date;
  }): Promise<{ circle: CircleRecord; member: MemberRecord }>;

  joinCircleDirectly(input: {
    circleId: string;
    nickname: string;
    nicknameNorm: string;
    type: JoinRequestType;
    targetMemberId: string | null;
    deviceLabel: string;
    tokenHash: Buffer;
    now: Date;
  }): Promise<
    | { ok: true; member: MemberRecord }
    | { ok: false; code: "NAME_TAKEN" | "CIRCLE_FULL" | "NOT_FOUND" }
  >;

  createJoinRequestWithSession(input: {
    circleId: string;
    nickname: string;
    nicknameNorm: string;
    type: JoinRequestType;
    targetMemberId: string | null;
    verificationCode: string;
    deviceLabel: string;
    expiresAt: Date;
    tokenHash: Buffer;
    now: Date;
  }): Promise<JoinRequestRecord>;

  // CIRCLE-02: Transaksi persetujuan, penolakan, & administrasi lingkar
  approveJoinRequest(input: {
    requestId: string;
    adminCircleId: string;
    adminMemberId: string;
    now: Date;
  }): Promise<ApproveJoinRequestResult>;

  rejectJoinRequest(input: {
    requestId: string;
    adminCircleId: string;
    adminMemberId: string;
    now: Date;
  }): Promise<boolean>;

  promoteMember(input: {
    memberId: string;
    adminCircleId: string;
  }): Promise<MemberRecord | null>;

  removeMember(input: {
    memberId: string;
    circleId: string;
  }): Promise<RemoveOrLeaveResult>;

  rotateCircleCode(input: {
    circleId: string;
    newCode: string;
  }): Promise<CircleRecord | null>;

  dissolveCircle(circleId: string): Promise<boolean>;

  cleanupExpiredJoinRequests(now: Date): Promise<CleanupJoinRequestsResult>;
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: string }).code === "P2002"
  );
}

export function createPrismaCircleStore(db: PrismaClient = prisma): CircleStore {
  function toMember(m: {
    id: string;
    circleId: string;
    nickname: string;
    nicknameNorm: string;
    role: CircleMemberRole;
  }): MemberRecord {
    return {
      id: m.id,
      circleId: m.circleId,
      nickname: m.nickname,
      nicknameNorm: m.nicknameNorm,
      role: m.role,
    };
  }

  function toJoinRequest(r: {
    id: string;
    circleId: string;
    nickname: string;
    nicknameNorm: string;
    type: JoinRequestType;
    targetMemberId: string | null;
    verificationCode: string;
    deviceLabel: string | null;
    status: JoinRequestStatus;
    decidedBy?: string | null;
    decidedAt?: Date | null;
    createdAt: Date;
    expiresAt: Date;
    circle: { name: string };
  }): JoinRequestRecord {
    return {
      id: r.id,
      circleId: r.circleId,
      circleName: r.circle.name,
      nickname: r.nickname,
      nicknameNorm: r.nicknameNorm,
      type: r.type,
      targetMemberId: r.targetMemberId,
      verificationCode: r.verificationCode,
      deviceLabel: r.deviceLabel,
      status: r.status,
      decidedBy: r.decidedBy ?? null,
      decidedAt: r.decidedAt ?? null,
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
    };
  }

  return {
    async findSessionByTokenHash(tokenHash) {
      const row = await db.circleSession.findUnique({
        where: { tokenHash: new Uint8Array(tokenHash) },
      });
      if (!row) return null;
      return {
        id: row.id,
        memberId: row.memberId,
        joinRequestId: row.joinRequestId,
        revoked: row.revokedAt !== null,
        lastSeenAt: row.lastSeenAt,
      };
    },

    async revokeSession(sessionId, at) {
      await db.circleSession.updateMany({
        where: { id: sessionId, revokedAt: null },
        data: { revokedAt: at },
      });
    },

    async touchSession(sessionId, memberId, at) {
      await db.circleSession.update({
        where: { id: sessionId },
        data: { lastSeenAt: at },
      });
      if (memberId) {
        await db.member.update({
          where: { id: memberId },
          data: { lastSeenAt: at },
        });
      }
    },

    async getMember(memberId) {
      const m = await db.member.findUnique({ where: { id: memberId } });
      return m ? toMember(m) : null;
    },

    async getCircle(circleId) {
      const c = await db.circle.findUnique({ where: { id: circleId } });
      return c ? { id: c.id, code: c.code, name: c.name } : null;
    },

    async getCircleByCode(code) {
      const c = await db.circle.findUnique({ where: { code } });
      return c ? { id: c.id, code: c.code, name: c.name } : null;
    },

    async getJoinRequest(id) {
      const r = await db.joinRequest.findUnique({
        where: { id },
        include: { circle: { select: { name: true } } },
      });
      return r ? toJoinRequest(r) : null;
    },

    async markJoinRequestExpired(id) {
      await db.joinRequest.updateMany({
        where: { id, status: "pending" },
        data: { status: "expired" },
      });
    },

    async countMembers(circleId) {
      return db.member.count({ where: { circleId } });
    },

    async countPendingRequests(circleId, now) {
      return db.joinRequest.count({
        where: { circleId, status: "pending", expiresAt: { gt: now } },
      });
    },

    async findMemberByNickname(circleId, nicknameNorm) {
      const m = await db.member.findUnique({
        where: { circleId_nicknameNorm: { circleId, nicknameNorm } },
      });
      return m ? toMember(m) : null;
    },

    async findPendingDeviceChange(circleId, targetMemberId, now) {
      const r = await db.joinRequest.findFirst({
        where: {
          circleId,
          targetMemberId,
          type: "device_change",
          status: "pending",
          expiresAt: { gt: now },
        },
        include: { circle: { select: { name: true } } },
      });
      return r ? toJoinRequest(r) : null;
    },

    async createCircleWithAdmin(input) {
      try {
        return await db.$transaction(async (tx) => {
          const circle = await tx.circle.create({
            data: { code: input.code, name: input.name, createdAt: input.now },
          });
          const member = await tx.member.create({
            data: {
              circleId: circle.id,
              nickname: input.nickname,
              nicknameNorm: input.nicknameNorm,
              role: "admin",
              lastSeenAt: input.now,
              createdAt: input.now,
            },
          });
          await tx.circleSession.create({
            data: {
              tokenHash: new Uint8Array(input.tokenHash),
              memberId: member.id,
              createdAt: input.now,
              lastSeenAt: input.now,
            },
          });
          return {
            circle: { id: circle.id, code: circle.code, name: circle.name },
            member: toMember(member),
          };
        });
      } catch (err) {
        if (isUniqueViolation(err)) throw new CircleCodeCollisionError();
        throw err;
      }
    },

    async joinCircleDirectly(input) {
      return db.$transaction(async (tx) => {
        if (input.type === "new") {
          const [count, existingName] = await Promise.all([
            tx.member.count({ where: { circleId: input.circleId } }),
            tx.member.findUnique({
              where: {
                circleId_nicknameNorm: {
                  circleId: input.circleId,
                  nicknameNorm: input.nicknameNorm,
                },
              },
            }),
          ]);
          if (existingName) return { ok: false, code: "NAME_TAKEN" };
          if (count >= MAX_CIRCLE_MEMBERS) {
            return { ok: false, code: "CIRCLE_FULL" };
          }

          const created = await tx.member.create({
            data: {
              circleId: input.circleId,
              nickname: input.nickname,
              nicknameNorm: input.nicknameNorm,
              role: "member",
              lastSeenAt: input.now,
              createdAt: input.now,
            },
          });
          await tx.circleSession.create({
            data: {
              tokenHash: new Uint8Array(input.tokenHash),
              memberId: created.id,
              deviceLabel: input.deviceLabel,
              createdAt: input.now,
              lastSeenAt: input.now,
            },
          });
          return { ok: true, member: toMember(created) };
        }

        if (!input.targetMemberId) {
          return { ok: false, code: "NOT_FOUND" };
        }
        const target = await tx.member.findUnique({
          where: { id: input.targetMemberId },
        });
        if (!target || target.circleId !== input.circleId) {
          return { ok: false, code: "NOT_FOUND" };
        }

        await tx.circleSession.updateMany({
          where: { memberId: target.id, revokedAt: null },
          data: { revokedAt: input.now },
        });
        await tx.circleSession.create({
          data: {
            tokenHash: new Uint8Array(input.tokenHash),
            memberId: target.id,
            deviceLabel: input.deviceLabel,
            createdAt: input.now,
            lastSeenAt: input.now,
          },
        });
        await tx.member.update({
          where: { id: target.id },
          data: { lastSeenAt: input.now },
        });
        return { ok: true, member: toMember(target) };
      });
    },

    async createJoinRequestWithSession(input) {
      return db.$transaction(async (tx) => {
        const req = await tx.joinRequest.create({
          data: {
            circleId: input.circleId,
            nickname: input.nickname,
            nicknameNorm: input.nicknameNorm,
            type: input.type,
            targetMemberId: input.targetMemberId,
            verificationCode: input.verificationCode,
            deviceLabel: input.deviceLabel,
            createdAt: input.now,
            expiresAt: input.expiresAt,
          },
          include: { circle: { select: { name: true } } },
        });
        await tx.circleSession.create({
          data: {
            tokenHash: new Uint8Array(input.tokenHash),
            joinRequestId: req.id,
            deviceLabel: input.deviceLabel,
            createdAt: input.now,
            lastSeenAt: input.now,
          },
        });
        return toJoinRequest(req);
      });
    },

    async approveJoinRequest(input) {
      return db.$transaction(async (tx) => {
        const req = await tx.joinRequest.findFirst({
          where: {
            id: input.requestId,
            circleId: input.adminCircleId,
            status: "pending",
            expiresAt: { gt: input.now },
          },
        });
        if (!req) return { ok: false, code: "NOT_FOUND" };

        if (
          req.type === "device_change" &&
          req.targetMemberId === input.adminMemberId
        ) {
          return { ok: false, code: "CANNOT_APPROVE_SELF" };
        }

        let member: MemberRecord;

        if (req.type === "new") {
          const [count, existingName] = await Promise.all([
            tx.member.count({ where: { circleId: input.adminCircleId } }),
            tx.member.findUnique({
              where: {
                circleId_nicknameNorm: {
                  circleId: input.adminCircleId,
                  nicknameNorm: req.nicknameNorm,
                },
              },
            }),
          ]);
          if (existingName) return { ok: false, code: "NAME_TAKEN" };
          if (count >= MAX_CIRCLE_MEMBERS) {
            return { ok: false, code: "CIRCLE_FULL" };
          }

          const created = await tx.member.create({
            data: {
              circleId: input.adminCircleId,
              nickname: req.nickname,
              nicknameNorm: req.nicknameNorm,
              role: "member",
              lastSeenAt: input.now,
              createdAt: input.now,
            },
          });
          await tx.circleSession.updateMany({
            where: { joinRequestId: req.id, revokedAt: null },
            data: { memberId: created.id, joinRequestId: null },
          });
          member = toMember(created);
        } else {
          if (!req.targetMemberId) return { ok: false, code: "NOT_FOUND" };
          const target = await tx.member.findFirst({
            where: { id: req.targetMemberId, circleId: input.adminCircleId },
          });
          if (!target) return { ok: false, code: "NOT_FOUND" };

          // Cabut seluruh sesi HP lama target
          await tx.circleSession.updateMany({
            where: { memberId: target.id, revokedAt: null },
            data: { revokedAt: input.now },
          });
          // Pindahkan sesi HP baru ke memberId yang sama (mewarisi lokasi & status)
          await tx.circleSession.updateMany({
            where: { joinRequestId: req.id, revokedAt: null },
            data: { memberId: target.id, joinRequestId: null },
          });
          member = toMember(target);
        }

        await tx.joinRequest.update({
          where: { id: req.id },
          data: {
            status: "approved",
            decidedBy: input.adminMemberId,
            decidedAt: input.now,
          },
        });

        return { ok: true, member };
      });
    },

    async rejectJoinRequest(input) {
      const updated = await db.joinRequest.updateMany({
        where: {
          id: input.requestId,
          circleId: input.adminCircleId,
          status: "pending",
        },
        data: {
          status: "rejected",
          decidedBy: input.adminMemberId,
          decidedAt: input.now,
        },
      });
      return updated.count > 0;
    },

    async promoteMember(input) {
      const existing = await db.member.findFirst({
        where: { id: input.memberId, circleId: input.adminCircleId },
      });
      if (!existing) return null;

      const updated = await db.member.update({
        where: { id: existing.id },
        data: { role: "admin" },
      });
      return toMember(updated);
    },

    async removeMember(input) {
      return db.$transaction(async (tx) => {
        const target = await tx.member.findFirst({
          where: { id: input.memberId, circleId: input.circleId },
        });
        if (!target) return { ok: false, code: "NOT_FOUND" };

        const members = await tx.member.findMany({
          where: { circleId: input.circleId },
          select: { id: true, role: true },
        });

        if (target.role === "admin") {
          const adminCount = members.filter((m) => m.role === "admin").length;
          if (adminCount <= 1 && members.length > 1) {
            return { ok: false, code: "LAST_ADMIN" };
          }
        }

        if (members.length <= 1) {
          await tx.circle.delete({ where: { id: input.circleId } });
          return { ok: true, circleDissolved: true };
        }

        await tx.member.delete({ where: { id: target.id } });
        return { ok: true, circleDissolved: false };
      });
    },

    async rotateCircleCode(input) {
      try {
        const existing = await db.circle.findUnique({
          where: { id: input.circleId },
        });
        if (!existing) return null;
        const updated = await db.circle.update({
          where: { id: input.circleId },
          data: { code: input.newCode },
        });
        return { id: updated.id, code: updated.code, name: updated.name };
      } catch (err) {
        if (isUniqueViolation(err)) throw new CircleCodeCollisionError();
        throw err;
      }
    },

    async dissolveCircle(circleId) {
      const deleted = await db.circle.deleteMany({
        where: { id: circleId },
      });
      return deleted.count > 0;
    },

    async cleanupExpiredJoinRequests(now) {
      const expired = await db.joinRequest.updateMany({
        where: { status: "pending", expiresAt: { lte: now } },
        data: { status: "expired" },
      });

      const cutoff = new Date(now.getTime() - EXPIRED_SESSION_RETENTION_MS);
      const deleted = await db.circleSession.deleteMany({
        where: {
          joinRequestId: { not: null },
          joinRequest: {
            status: { in: ["approved", "rejected", "expired"] },
            OR: [
              { decidedAt: { lte: cutoff } },
              { decidedAt: null, expiresAt: { lte: cutoff } },
            ],
          },
        },
      });

      return {
        expiredRequests: expired.count,
        deletedSessions: deleted.count,
      };
    },
  };
}

// ============================================================================
// In-memory store untuk uji deterministik
// ============================================================================

export interface MemoryMemberState {
  lastLocation?: { lat: number; lng: number; recordedAt: Date } | null;
  safetyStatus?: { status: "safe" | "evacuating" | "need_help"; createdAt: Date } | null;
}

export interface MemoryCircleStore extends CircleStore {
  seedMember(input: {
    circleId: string;
    nickname: string;
    role?: CircleMemberRole;
  }): MemberRecord;
  seedPendingRequest(circleId: string, nickname: string, now: Date): void;
  setMemberState(memberId: string, state: MemoryMemberState): void;
  getMemberState(memberId: string): MemoryMemberState | undefined;
  listAllRequests(): JoinRequestRecord[];
  activeSessionCount(): number;
  totalSessionCount(): number;
}

export function createMemoryCircleStore(): MemoryCircleStore {
  const circles = new Map<string, CircleRecord>();
  const members = new Map<string, MemberRecord>();
  const memberStates = new Map<string, MemoryMemberState>();
  const requests = new Map<string, JoinRequestRecord>();
  const sessions = new Map<
    string,
    CircleSessionRecord & { tokenHashHex: string }
  >();

  function normalize(s: string) {
    return s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  }

  function deleteCircleCascade(circleId: string) {
    circles.delete(circleId);
    const removedMemberIds = new Set<string>();
    for (const [id, m] of members.entries()) {
      if (m.circleId === circleId) {
        removedMemberIds.add(id);
        members.delete(id);
        memberStates.delete(id);
      }
    }
    const removedReqIds = new Set<string>();
    for (const [id, r] of requests.entries()) {
      if (r.circleId === circleId) {
        removedReqIds.add(id);
        requests.delete(id);
      }
    }
    for (const [hex, s] of sessions.entries()) {
      if (
        (s.memberId && removedMemberIds.has(s.memberId)) ||
        (s.joinRequestId && removedReqIds.has(s.joinRequestId))
      ) {
        sessions.delete(hex);
      }
    }
  }

  return {
    seedMember({ circleId, nickname, role = "member" }) {
      const m: MemberRecord = {
        id: randomUUID(),
        circleId,
        nickname,
        nicknameNorm: normalize(nickname),
        role,
      };
      members.set(m.id, m);
      return m;
    },

    seedPendingRequest(circleId, nickname, now) {
      const c = circles.get(circleId)!;
      const r: JoinRequestRecord = {
        id: randomUUID(),
        circleId,
        circleName: c.name,
        nickname,
        nicknameNorm: normalize(nickname),
        type: "new",
        targetMemberId: null,
        verificationCode: "55",
        deviceLabel: null,
        status: "pending",
        decidedBy: null,
        decidedAt: null,
        createdAt: now,
        expiresAt: new Date(now.getTime() + JOIN_REQUEST_TTL_MS),
      };
      requests.set(r.id, r);
    },

    setMemberState(memberId, state) {
      memberStates.set(memberId, state);
    },

    getMemberState(memberId) {
      return memberStates.get(memberId);
    },

    listAllRequests() {
      return [...requests.values()];
    },

    activeSessionCount() {
      return [...sessions.values()].filter((s) => !s.revoked).length;
    },

    totalSessionCount() {
      return sessions.size;
    },

    async findSessionByTokenHash(tokenHash) {
      const s = sessions.get(tokenHash.toString("hex"));
      return s
        ? {
            id: s.id,
            memberId: s.memberId,
            joinRequestId: s.joinRequestId,
            revoked: s.revoked,
            lastSeenAt: s.lastSeenAt,
          }
        : null;
    },

    async revokeSession(sessionId) {
      for (const s of sessions.values()) {
        if (s.id === sessionId) s.revoked = true;
      }
    },

    async touchSession(sessionId, _memberId, at) {
      for (const s of sessions.values()) {
        if (s.id === sessionId) s.lastSeenAt = at;
      }
    },

    async getMember(id) {
      return members.get(id) ?? null;
    },
    async getCircle(id) {
      return circles.get(id) ?? null;
    },
    async getCircleByCode(code) {
      return [...circles.values()].find((c) => c.code === code) ?? null;
    },
    async getJoinRequest(id) {
      return requests.get(id) ?? null;
    },
    async markJoinRequestExpired(id) {
      const r = requests.get(id);
      if (r && r.status === "pending") r.status = "expired";
    },

    async countMembers(circleId) {
      return [...members.values()].filter((m) => m.circleId === circleId).length;
    },

    async countPendingRequests(circleId, now) {
      return [...requests.values()].filter(
        (r) =>
          r.circleId === circleId &&
          r.status === "pending" &&
          r.expiresAt.getTime() > now.getTime(),
      ).length;
    },

    async findMemberByNickname(circleId, nicknameNorm) {
      return (
        [...members.values()].find(
          (m) => m.circleId === circleId && m.nicknameNorm === nicknameNorm,
        ) ?? null
      );
    },

    async findPendingDeviceChange(circleId, targetMemberId, now) {
      return (
        [...requests.values()].find(
          (r) =>
            r.circleId === circleId &&
            r.type === "device_change" &&
            r.targetMemberId === targetMemberId &&
            r.status === "pending" &&
            r.expiresAt.getTime() > now.getTime(),
        ) ?? null
      );
    },

    async createCircleWithAdmin(input) {
      if ([...circles.values()].some((c) => c.code === input.code)) {
        throw new CircleCodeCollisionError();
      }
      const circle: CircleRecord = {
        id: randomUUID(),
        code: input.code,
        name: input.name,
      };
      circles.set(circle.id, circle);
      const member: MemberRecord = {
        id: randomUUID(),
        circleId: circle.id,
        nickname: input.nickname,
        nicknameNorm: input.nicknameNorm,
        role: "admin",
      };
      members.set(member.id, member);
      sessions.set(input.tokenHash.toString("hex"), {
        id: randomUUID(),
        memberId: member.id,
        joinRequestId: null,
        revoked: false,
        lastSeenAt: input.now,
        tokenHashHex: input.tokenHash.toString("hex"),
      });
      return { circle, member };
    },

    async joinCircleDirectly(input) {
      if (input.type === "new") {
        const existing = [...members.values()].find(
          (m) =>
            m.circleId === input.circleId &&
            m.nicknameNorm === input.nicknameNorm,
        );
        if (existing) return { ok: false, code: "NAME_TAKEN" };
        const count = [...members.values()].filter(
          (m) => m.circleId === input.circleId,
        ).length;
        if (count >= MAX_CIRCLE_MEMBERS) {
          return { ok: false, code: "CIRCLE_FULL" };
        }

        const member: MemberRecord = {
          id: randomUUID(),
          circleId: input.circleId,
          nickname: input.nickname,
          nicknameNorm: input.nicknameNorm,
          role: "member",
        };
        members.set(member.id, member);
        sessions.set(input.tokenHash.toString("hex"), {
          id: randomUUID(),
          memberId: member.id,
          joinRequestId: null,
          revoked: false,
          lastSeenAt: input.now,
          tokenHashHex: input.tokenHash.toString("hex"),
        });
        return { ok: true, member };
      }

      if (!input.targetMemberId) return { ok: false, code: "NOT_FOUND" };
      const target = members.get(input.targetMemberId);
      if (!target || target.circleId !== input.circleId) {
        return { ok: false, code: "NOT_FOUND" };
      }

      for (const s of sessions.values()) {
        if (s.memberId === target.id && !s.revoked) {
          s.revoked = true;
        }
      }
      sessions.set(input.tokenHash.toString("hex"), {
        id: randomUUID(),
        memberId: target.id,
        joinRequestId: null,
        revoked: false,
        lastSeenAt: input.now,
        tokenHashHex: input.tokenHash.toString("hex"),
      });
      return { ok: true, member: target };
    },

    async createJoinRequestWithSession(input) {
      const c = circles.get(input.circleId)!;
      const r: JoinRequestRecord = {
        id: randomUUID(),
        circleId: input.circleId,
        circleName: c.name,
        nickname: input.nickname,
        nicknameNorm: input.nicknameNorm,
        type: input.type,
        targetMemberId: input.targetMemberId,
        verificationCode: input.verificationCode,
        deviceLabel: input.deviceLabel,
        status: "pending",
        decidedBy: null,
        decidedAt: null,
        createdAt: input.now,
        expiresAt: input.expiresAt,
      };
      requests.set(r.id, r);
      sessions.set(input.tokenHash.toString("hex"), {
        id: randomUUID(),
        memberId: null,
        joinRequestId: r.id,
        revoked: false,
        lastSeenAt: input.now,
        tokenHashHex: input.tokenHash.toString("hex"),
      });
      return r;
    },

    async approveJoinRequest(input) {
      const req = requests.get(input.requestId);
      if (
        !req ||
        req.circleId !== input.adminCircleId ||
        req.status !== "pending" ||
        req.expiresAt.getTime() <= input.now.getTime()
      ) {
        return { ok: false, code: "NOT_FOUND" };
      }

      if (
        req.type === "device_change" &&
        req.targetMemberId === input.adminMemberId
      ) {
        return { ok: false, code: "CANNOT_APPROVE_SELF" };
      }

      let member: MemberRecord;

      if (req.type === "new") {
        const circleMembers = [...members.values()].filter(
          (m) => m.circleId === input.adminCircleId,
        );
        if (circleMembers.some((m) => m.nicknameNorm === req.nicknameNorm)) {
          return { ok: false, code: "NAME_TAKEN" };
        }
        if (circleMembers.length >= MAX_CIRCLE_MEMBERS) {
          return { ok: false, code: "CIRCLE_FULL" };
        }

        member = {
          id: randomUUID(),
          circleId: input.adminCircleId,
          nickname: req.nickname,
          nicknameNorm: req.nicknameNorm,
          role: "member",
        };
        members.set(member.id, member);

        for (const s of sessions.values()) {
          if (s.joinRequestId === req.id && !s.revoked) {
            s.memberId = member.id;
            s.joinRequestId = null;
          }
        }
      } else {
        if (!req.targetMemberId) return { ok: false, code: "NOT_FOUND" };
        const target = members.get(req.targetMemberId);
        if (!target || target.circleId !== input.adminCircleId) {
          return { ok: false, code: "NOT_FOUND" };
        }

        // Cabut seluruh sesi HP lama target
        for (const s of sessions.values()) {
          if (s.memberId === target.id && !s.revoked) {
            s.revoked = true;
          }
        }
        // Pindahkan sesi HP baru ke memberId yang sama
        for (const s of sessions.values()) {
          if (s.joinRequestId === req.id && !s.revoked) {
            s.memberId = target.id;
            s.joinRequestId = null;
          }
        }
        member = target;
      }

      req.status = "approved";
      req.decidedBy = input.adminMemberId;
      req.decidedAt = input.now;

      return { ok: true, member: { ...member } };
    },

    async rejectJoinRequest(input) {
      const req = requests.get(input.requestId);
      if (
        !req ||
        req.circleId !== input.adminCircleId ||
        req.status !== "pending"
      ) {
        return false;
      }
      req.status = "rejected";
      req.decidedBy = input.adminMemberId;
      req.decidedAt = input.now;
      return true;
    },

    async promoteMember(input) {
      const m = members.get(input.memberId);
      if (!m || m.circleId !== input.adminCircleId) return null;
      m.role = "admin";
      return { ...m };
    },

    async removeMember(input) {
      const target = members.get(input.memberId);
      if (!target || target.circleId !== input.circleId) {
        return { ok: false, code: "NOT_FOUND" };
      }

      const circleMembers = [...members.values()].filter(
        (m) => m.circleId === input.circleId,
      );
      if (target.role === "admin") {
        const adminCount = circleMembers.filter(
          (m) => m.role === "admin",
        ).length;
        if (adminCount <= 1 && circleMembers.length > 1) {
          return { ok: false, code: "LAST_ADMIN" };
        }
      }

      if (circleMembers.length <= 1) {
        deleteCircleCascade(input.circleId);
        return { ok: true, circleDissolved: true };
      }

      members.delete(target.id);
      memberStates.delete(target.id);
      for (const [hex, s] of sessions.entries()) {
        if (s.memberId === target.id) {
          sessions.delete(hex);
        }
      }
      return { ok: true, circleDissolved: false };
    },

    async rotateCircleCode(input) {
      const c = circles.get(input.circleId);
      if (!c) return null;
      if (
        [...circles.values()].some(
          (other) => other.id !== input.circleId && other.code === input.newCode,
        )
      ) {
        throw new CircleCodeCollisionError();
      }
      c.code = input.newCode;
      return { ...c };
    },

    async dissolveCircle(circleId) {
      if (!circles.has(circleId)) return false;
      deleteCircleCascade(circleId);
      return true;
    },

    async cleanupExpiredJoinRequests(now) {
      let expiredRequests = 0;
      for (const r of requests.values()) {
        if (r.status === "pending" && r.expiresAt.getTime() <= now.getTime()) {
          r.status = "expired";
          expiredRequests += 1;
        }
      }

      const cutoffMs = now.getTime() - EXPIRED_SESSION_RETENTION_MS;
      let deletedSessions = 0;
      for (const [hex, s] of sessions.entries()) {
        if (!s.joinRequestId) continue;
        const r = requests.get(s.joinRequestId);
        if (!r || r.status === "pending") continue;
        const refMs = (r.decidedAt ?? r.expiresAt).getTime();
        if (refMs <= cutoffMs) {
          sessions.delete(hex);
          deletedSessions += 1;
        }
      }

      return { expiredRequests, deletedSessions };
    },
  };
}
