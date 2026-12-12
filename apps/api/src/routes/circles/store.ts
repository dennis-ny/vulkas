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
  };
}

// ============================================================================
// In-memory store untuk uji deterministik
// ============================================================================

export interface MemoryCircleStore extends CircleStore {
  seedMember(input: {
    circleId: string;
    nickname: string;
    role?: CircleMemberRole;
  }): MemberRecord;
  seedPendingRequest(circleId: string, nickname: string, now: Date): void;
  listAllRequests(): JoinRequestRecord[];
  activeSessionCount(): number;
}

export function createMemoryCircleStore(): MemoryCircleStore {
  const circles = new Map<string, CircleRecord>();
  const members = new Map<string, MemberRecord>();
  const requests = new Map<string, JoinRequestRecord>();
  const sessions = new Map<
    string,
    CircleSessionRecord & { tokenHashHex: string }
  >();

  function normalize(s: string) {
    return s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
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
        createdAt: now,
        expiresAt: new Date(now.getTime() + JOIN_REQUEST_TTL_MS),
      };
      requests.set(r.id, r);
    },

    listAllRequests() {
      return [...requests.values()];
    },

    activeSessionCount() {
      return [...sessions.values()].filter((s) => !s.revoked).length;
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
  };
}
