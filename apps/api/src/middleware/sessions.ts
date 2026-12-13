import type {
  CircleMemberRole,
  OperatorRole,
  PrismaClient,
  VulnerabilityCategory,
} from "@prisma/client";
import type { MiddlewareHandler } from "hono";
import { prisma } from "../db";
import {
  hashSessionToken,
  isProductionCookieMode,
  readSessionCookie,
  setSessionCookie,
} from "./cookies";

const LAST_SEEN_THROTTLE_MS = 60_000;
const SLIDING_COOKIE_THRESHOLD_MS = 24 * 60 * 60 * 1000;

export interface ResolvedCitizenSession {
  id: string;
  publicTag: string;
  vulnerability: VulnerabilityCategory;
  nearestVolcanoCode: string | null;
  lastSeenAt: Date;
}

export type ResolvedCircleSession =
  | { state: "anonymous" }
  | {
      state: "pending";
      sessionId: string;
      joinRequestId: string;
      lastSeenAt: Date;
    }
  | {
      state: "active";
      sessionId: string;
      memberId: string;
      circleId: string;
      nickname: string;
      role: CircleMemberRole;
      lastSeenAt: Date;
    };

export interface ResolvedOperatorSession {
  id: string;
  username: string;
  displayName: string;
  role: OperatorRole;
  lastSeenAt: Date;
}

export interface SessionStore {
  findCitizenByTokenHash(
    tokenHash: Buffer,
  ): Promise<ResolvedCitizenSession | null>;
  touchCitizenLastSeen(id: string, at: Date): Promise<void>;

  findCircleSessionByTokenHash(
    tokenHash: Buffer,
  ): Promise<Exclude<ResolvedCircleSession, { state: "anonymous" }> | null>;
  touchCircleSessionLastSeen(
    sessionId: string,
    memberId: string | null,
    at: Date,
  ): Promise<void>;

  findOperatorByTokenHash(
    tokenHash: Buffer,
  ): Promise<ResolvedOperatorSession | null>;
  touchOperatorLastSeen(
    tokenHash: Buffer,
    operatorId: string,
    at: Date,
  ): Promise<void>;
}

export function createPrismaSessionStore(
  db: PrismaClient = prisma,
): SessionStore {
  return {
    async findCitizenByTokenHash(tokenHash) {
      const row = await db.citizenDevice.findUnique({
        where: { sessionTokenHash: new Uint8Array(tokenHash) },
        select: {
          id: true,
          publicTag: true,
          vulnerability: true,
          nearestVolcanoCode: true,
          lastSeenAt: true,
        },
      });
      return row ?? null;
    },

    async touchCitizenLastSeen(id, at) {
      await db.citizenDevice.update({
        where: { id },
        data: { lastSeenAt: at },
      });
    },

    async findCircleSessionByTokenHash(tokenHash) {
      const row = await db.circleSession.findUnique({
        where: { tokenHash: new Uint8Array(tokenHash) },
        select: {
          id: true,
          memberId: true,
          joinRequestId: true,
          revokedAt: true,
          lastSeenAt: true,
          member: {
            select: {
              id: true,
              circleId: true,
              nickname: true,
              role: true,
            },
          },
        },
      });
      if (!row || row.revokedAt !== null) return null;

      if (row.memberId && row.member) {
        return {
          state: "active",
          sessionId: row.id,
          memberId: row.member.id,
          circleId: row.member.circleId,
          nickname: row.member.nickname,
          role: row.member.role,
          lastSeenAt: row.lastSeenAt,
        };
      }

      if (row.joinRequestId) {
        return {
          state: "pending",
          sessionId: row.id,
          joinRequestId: row.joinRequestId,
          lastSeenAt: row.lastSeenAt,
        };
      }

      return null;
    },

    async touchCircleSessionLastSeen(sessionId, memberId, at) {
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

    async findOperatorByTokenHash(tokenHash) {
      const row = await db.operatorSession.findUnique({
        where: { tokenHash: new Uint8Array(tokenHash) },
        select: {
          revokedAt: true,
          lastSeenAt: true,
          operator: {
            select: {
              id: true,
              username: true,
              displayName: true,
              role: true,
              disabledAt: true,
            },
          },
        },
      });
      if (!row || row.revokedAt !== null || row.operator.disabledAt !== null) {
        return null;
      }
      return {
        id: row.operator.id,
        username: row.operator.username,
        displayName: row.operator.displayName,
        role: row.operator.role,
        lastSeenAt: row.lastSeenAt,
      };
    },

    async touchOperatorLastSeen(tokenHash, operatorId, at) {
      await db.operatorSession.update({
        where: { tokenHash: new Uint8Array(tokenHash) },
        data: { lastSeenAt: at },
      });
      await db.operator.update({
        where: { id: operatorId },
        data: { lastSeenAt: at },
      });
    },
  };
}

export interface SessionMiddlewareOptions {
  store?: SessionStore;
  isProd?: boolean;
  now?: () => number;
}

export interface VulkasSessionVariables {
  citizen: ResolvedCitizenSession | null;
  circleSession: ResolvedCircleSession;
  operator: ResolvedOperatorSession | null;
}

export function resolveCitizenSession(
  options: SessionMiddlewareOptions = {},
): MiddlewareHandler<{ Variables: Partial<VulkasSessionVariables> }> {
  const store = options.store ?? createPrismaSessionStore();
  const isProd = options.isProd ?? isProductionCookieMode();
  const now = options.now ?? (() => Date.now());

  return async (c, next) => {
    const rawToken = readSessionCookie(c, "citizen", isProd);
    if (!rawToken) {
      c.set("citizen", null);
      await next();
      return;
    }

    const tokenHash = hashSessionToken(rawToken);
    const device = await store.findCitizenByTokenHash(tokenHash);
    c.set("citizen", device);

    if (device) {
      const nowMs = now();
      if (nowMs - device.lastSeenAt.getTime() >= LAST_SEEN_THROTTLE_MS) {
        await store.touchCitizenLastSeen(device.id, new Date(nowMs));
      }
      if (nowMs - device.lastSeenAt.getTime() >= SLIDING_COOKIE_THRESHOLD_MS) {
        setSessionCookie(c, "citizen", rawToken, isProd);
      }
    }

    await next();
  };
}

export function resolveCircleSession(
  options: SessionMiddlewareOptions = {},
): MiddlewareHandler<{ Variables: Partial<VulkasSessionVariables> }> {
  const store = options.store ?? createPrismaSessionStore();
  const isProd = options.isProd ?? isProductionCookieMode();
  const now = options.now ?? (() => Date.now());

  return async (c, next) => {
    const rawToken = readSessionCookie(c, "circle", isProd);
    if (!rawToken) {
      c.set("circleSession", { state: "anonymous" });
      await next();
      return;
    }

    const tokenHash = hashSessionToken(rawToken);
    const session = await store.findCircleSessionByTokenHash(tokenHash);
    if (!session) {
      c.set("circleSession", { state: "anonymous" });
      await next();
      return;
    }

    c.set("circleSession", session);

    const nowMs = now();
    if (nowMs - session.lastSeenAt.getTime() >= LAST_SEEN_THROTTLE_MS) {
      await store.touchCircleSessionLastSeen(
        session.sessionId,
        session.state === "active" ? session.memberId : null,
        new Date(nowMs),
      );
    }
    if (nowMs - session.lastSeenAt.getTime() >= SLIDING_COOKIE_THRESHOLD_MS) {
      setSessionCookie(c, "circle", rawToken, isProd);
    }

    await next();
  };
}

export function resolveOperatorSession(
  options: SessionMiddlewareOptions = {},
): MiddlewareHandler<{ Variables: Partial<VulkasSessionVariables> }> {
  const store = options.store ?? createPrismaSessionStore();
  const isProd = options.isProd ?? isProductionCookieMode();
  const now = options.now ?? (() => Date.now());

  return async (c, next) => {
    const rawToken = readSessionCookie(c, "operator", isProd);
    if (!rawToken) {
      c.set("operator", null);
      await next();
      return;
    }

    const tokenHash = hashSessionToken(rawToken);
    const op = await store.findOperatorByTokenHash(tokenHash);
    c.set("operator", op);

    if (op) {
      const nowMs = now();
      if (nowMs - op.lastSeenAt.getTime() >= LAST_SEEN_THROTTLE_MS) {
        await store.touchOperatorLastSeen(tokenHash, op.id, new Date(nowMs));
      }
    }

    await next();
  };
}

export function requireOperator(allowAgency = false): MiddlewareHandler<{
  Variables: Partial<VulkasSessionVariables>;
}> {
  return async (c, next) => {
    const op = c.get("operator");
    if (!op) {
      return c.json(
        {
          error: "UNAUTHORIZED",
          message: "Silakan masuk sebagai operator terlebih dahulu.",
        },
        401,
      );
    }
    if (op.role === "instansi" && !allowAgency) {
      return c.json({ error: "FORBIDDEN", message: "Khusus operator dan admin." }, 403);
    }
    await next();
  };
}

export function requireAdmin(): MiddlewareHandler<{
  Variables: Partial<VulkasSessionVariables>;
}> {
  return async (c, next) => {
    const op = c.get("operator");
    if (!op) {
      return c.json(
        {
          error: "UNAUTHORIZED",
          message: "Silakan masuk sebagai operator terlebih dahulu.",
        },
        401,
      );
    }
    if (op.role !== "admin") {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "Aksi ini hanya diperbolehkan untuk Admin Pusdalops.",
        },
        403,
      );
    }
    await next();
  };
}
