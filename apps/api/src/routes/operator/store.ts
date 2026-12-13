import { tasksInstalled } from "../../pic/agency-tasks";
import { randomUUID } from "node:crypto";
import type { OperatorRole, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../../db";

export const OPERATOR_IDLE_TIMEOUT_MS = 12 * 60 * 60 * 1000; // 12 jam
export const OPERATOR_MAX_SESSION_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 hari

export interface OperatorRecord {
  agencyAccount?: { agencyId: string } | null;
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  role: OperatorRole;
  disabledAt: Date | null;
  lastSeenAt: Date | null;
  createdAt: Date;
}

export interface PublicOperatorUser {
  agency_id?: string;
  id: string;
  username: string;
  display_name: string;
  role: OperatorRole;
  disabled_at: string | null;
  last_seen_at: string | null;
  created_at: string;
}

export interface OperatorSessionRecord {
  tokenHash: Buffer;
  operatorId: string;
  createdAt: Date;
  lastSeenAt: Date;
  revokedAt: Date | null;
}

export interface AuditLogInput {
  operatorId?: string | null;
  action: string;
  target?: string | null;
  detail?: Record<string, unknown> | null;
  at?: Date;
}

export interface OperatorAuthStore {
  findByUsername(username: string): Promise<OperatorRecord | null>;
  findById(id: string): Promise<OperatorRecord | null>;
  listOperators(): Promise<OperatorRecord[]>;
  countActiveAdmins(): Promise<number>;
  hasAgencyTasks?(): Promise<boolean>;
  isActiveAgency?(id: string): Promise<boolean>;
  createOperator(input: {
    agencyId?: string;
    username: string;
    displayName: string;
    passwordHash: string;
    role: OperatorRole;
  }): Promise<OperatorRecord>;
  updateOperator(
    id: string,
    patch: {
      displayName?: string;
      role?: OperatorRole;
      passwordHash?: string;
      disabledAt?: Date | null;
    },
    revokeSessionsAt?: Date,
  ): Promise<OperatorRecord | null>;

  createSession(input: {
    tokenHash: Buffer;
    operatorId: string;
    now: Date;
  }): Promise<void>;
  findActiveSession(
    tokenHash: Buffer,
    now: Date,
  ): Promise<{ session: OperatorSessionRecord; operator: OperatorRecord } | null>;
  touchSession(tokenHash: Buffer, operatorId: string, now: Date): Promise<void>;
  revokeSession(tokenHash: Buffer, now: Date): Promise<void>;
  revokeAllOperatorSessions(operatorId: string, now: Date): Promise<void>;

  writeAuditLog(entry: AuditLogInput): Promise<void>;
}

export function toPublicOperatorUser(op: OperatorRecord): PublicOperatorUser {
  return {
    id: op.id,
    username: op.username,
    display_name: op.displayName,
    role: op.role,
    agency_id: op.agencyAccount?.agencyId,
    disabled_at: op.disabledAt ? op.disabledAt.toISOString() : null,
    last_seen_at: op.lastSeenAt ? op.lastSeenAt.toISOString() : null,
    created_at: op.createdAt.toISOString(),
  };
}

function isSessionExpired(session: OperatorSessionRecord, now: Date): boolean {
  if (session.revokedAt !== null) return true;
  const nowMs = now.getTime();
  if (nowMs - session.lastSeenAt.getTime() > OPERATOR_IDLE_TIMEOUT_MS) {
    return true;
  }
  if (nowMs - session.createdAt.getTime() > OPERATOR_MAX_SESSION_AGE_MS) {
    return true;
  }
  return false;
}

export function createPrismaOperatorAuthStore(
  db: PrismaClient = prisma,
): OperatorAuthStore {
  return {
    async findByUsername(username) {
      return db.operator.findUnique({
        where: { username: username.toLowerCase() },
      });
    },

    async findById(id) {
      return db.operator.findUnique({ where: { id } });
    },

    async listOperators() {
      const users = await db.operator.findMany({
        orderBy: [{ role: "asc" }, { username: "asc" }],
      });
      if (!users.some((u) => u.role === "instansi")) return users;
      const links = await db.agencyAccount.findMany();
      const byId = new Map(links.map((link) => [link.operatorId, link]));
      return users.map((u) => ({ ...u, agencyAccount: byId.get(u.id) }));
    },

    hasAgencyTasks: () => tasksInstalled(db),
    async isActiveAgency(id) {
      return !!(await db.agency.findFirst({ where: { id, active: true } }));
    },

    async countActiveAdmins() {
      return db.operator.count({
        where: { role: "admin", disabledAt: null },
      });
    },

    async createOperator(input) {
      return db.operator.create({
        data: {
          username: input.username.toLowerCase(),
          displayName: input.displayName,
          passwordHash: input.passwordHash,
          role: input.role,
          ...(input.agencyId ? { agencyAccount: { create: { agencyId: input.agencyId } } } : {}),
        },
      });
    },

    async updateOperator(id, patch, revokeSessionsAt) {
      return db.$transaction(async (tx) => {
        const existing = await tx.operator.findUnique({ where: { id } });
        if (!existing) return null;

        const updated = await tx.operator.update({
          where: { id },
          data: {
            ...(patch.displayName !== undefined
              ? { displayName: patch.displayName }
              : {}),
            ...(patch.role !== undefined ? { role: patch.role } : {}),
            ...(patch.passwordHash !== undefined
              ? { passwordHash: patch.passwordHash }
              : {}),
            ...(patch.disabledAt !== undefined
              ? { disabledAt: patch.disabledAt }
              : {}),
          },
        });

        if (revokeSessionsAt) {
          await tx.operatorSession.updateMany({
            where: { operatorId: id, revokedAt: null },
            data: { revokedAt: revokeSessionsAt },
          });
        }

        return updated;
      });
    },

    async createSession({ tokenHash, operatorId, now }) {
      await db.$transaction([
        db.operatorSession.create({
          data: {
            tokenHash: new Uint8Array(tokenHash),
            operatorId,
            createdAt: now,
            lastSeenAt: now,
          },
        }),
        db.operator.update({
          where: { id: operatorId },
          data: { lastSeenAt: now },
        }),
      ]);
    },

    async findActiveSession(tokenHash, now) {
      const row = await db.operatorSession.findUnique({
        where: { tokenHash: new Uint8Array(tokenHash) },
        include: { operator: true },
      });
      if (!row || row.operator.disabledAt !== null) return null;

      const session: OperatorSessionRecord = {
        tokenHash: Buffer.from(row.tokenHash),
        operatorId: row.operatorId,
        createdAt: row.createdAt,
        lastSeenAt: row.lastSeenAt,
        revokedAt: row.revokedAt,
      };
      if (isSessionExpired(session, now)) return null;

      return { session, operator: row.operator };
    },

    async touchSession(tokenHash, operatorId, now) {
      await db.$transaction([
        db.operatorSession.update({
          where: { tokenHash: new Uint8Array(tokenHash) },
          data: { lastSeenAt: now },
        }),
        db.operator.update({
          where: { id: operatorId },
          data: { lastSeenAt: now },
        }),
      ]);
    },

    async revokeSession(tokenHash, now) {
      await db.operatorSession.updateMany({
        where: { tokenHash: new Uint8Array(tokenHash), revokedAt: null },
        data: { revokedAt: now },
      });
    },

    async revokeAllOperatorSessions(operatorId, now) {
      await db.operatorSession.updateMany({
        where: { operatorId, revokedAt: null },
        data: { revokedAt: now },
      });
    },

    async writeAuditLog(entry) {
      await db.auditLog.create({
        data: {
          operatorId: entry.operatorId ?? null,
          action: entry.action,
          target: entry.target ?? null,
          detail: entry.detail
            ? (entry.detail as Prisma.InputJsonValue)
            : undefined,
          ...(entry.at ? { at: entry.at } : {}),
        },
      });
    },
  };
}

export interface MemoryOperatorAuthStore extends OperatorAuthStore {
  readonly operators: Map<string, OperatorRecord>;
  readonly sessions: Map<string, OperatorSessionRecord>;
  readonly auditLogs: AuditLogInput[];
}

export function createMemoryOperatorAuthStore(
  initialOperators: readonly OperatorRecord[] = [],
): MemoryOperatorAuthStore {
  const operators = new Map<string, OperatorRecord>();
  for (const op of initialOperators) {
    operators.set(op.id, { ...op, username: op.username.toLowerCase() });
  }
  const sessions = new Map<string, OperatorSessionRecord>();
  const auditLogs: AuditLogInput[] = [];

  return {
    operators,
    sessions,
    auditLogs,

    async findByUsername(username) {
      const target = username.toLowerCase();
      for (const op of operators.values()) {
        if (op.username === target) return { ...op };
      }
      return null;
    },

    async findById(id) {
      const op = operators.get(id);
      return op ? { ...op } : null;
    },

    async listOperators() {
      return Array.from(operators.values())
        .map((op) => ({ ...op }))
        .sort((a, b) => a.username.localeCompare(b.username));
    },

    async countActiveAdmins() {
      let count = 0;
      for (const op of operators.values()) {
        if (op.role === "admin" && op.disabledAt === null) count += 1;
      }
      return count;
    },

    async createOperator(input) {
      const record: OperatorRecord = {
        id: randomUUID(),
        username: input.username.toLowerCase(),
        displayName: input.displayName,
        passwordHash: input.passwordHash,
        role: input.role,
        agencyAccount: input.agencyId ? { agencyId: input.agencyId } : null,
        disabledAt: null,
        lastSeenAt: null,
        createdAt: new Date(),
      };
      operators.set(record.id, record);
      return { ...record };
    },

    async updateOperator(id, patch, revokeSessionsAt) {
      const existing = operators.get(id);
      if (!existing) return null;

      const updated: OperatorRecord = {
        ...existing,
        ...(patch.displayName !== undefined
          ? { displayName: patch.displayName }
          : {}),
        ...(patch.role !== undefined ? { role: patch.role } : {}),
        ...(patch.passwordHash !== undefined
          ? { passwordHash: patch.passwordHash }
          : {}),
        ...(patch.disabledAt !== undefined
          ? { disabledAt: patch.disabledAt }
          : {}),
      };
      operators.set(id, updated);

      if (revokeSessionsAt) {
        for (const sess of sessions.values()) {
          if (sess.operatorId === id && sess.revokedAt === null) {
            sess.revokedAt = revokeSessionsAt;
          }
        }
      }

      return { ...updated };
    },

    async createSession({ tokenHash, operatorId, now }) {
      const hex = tokenHash.toString("hex");
      sessions.set(hex, {
        tokenHash: Buffer.from(tokenHash),
        operatorId,
        createdAt: now,
        lastSeenAt: now,
        revokedAt: null,
      });
      const op = operators.get(operatorId);
      if (op) {
        op.lastSeenAt = now;
      }
    },

    async findActiveSession(tokenHash, now) {
      const sess = sessions.get(tokenHash.toString("hex"));
      if (!sess || isSessionExpired(sess, now)) return null;
      const op = operators.get(sess.operatorId);
      if (!op || op.disabledAt !== null) return null;
      return { session: { ...sess }, operator: { ...op } };
    },

    async touchSession(tokenHash, operatorId, now) {
      const sess = sessions.get(tokenHash.toString("hex"));
      if (sess) sess.lastSeenAt = now;
      const op = operators.get(operatorId);
      if (op) op.lastSeenAt = now;
    },

    async revokeSession(tokenHash, now) {
      const sess = sessions.get(tokenHash.toString("hex"));
      if (sess && sess.revokedAt === null) {
        sess.revokedAt = now;
      }
    },

    async revokeAllOperatorSessions(operatorId, now) {
      for (const sess of sessions.values()) {
        if (sess.operatorId === operatorId && sess.revokedAt === null) {
          sess.revokedAt = now;
        }
      }
    },

    async writeAuditLog(entry) {
      auditLogs.push({ ...entry, at: entry.at ?? new Date() });
    },
  };
}
