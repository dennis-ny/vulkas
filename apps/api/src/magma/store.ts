import type { PrismaClient } from "@prisma/client";
import { prisma } from "../db";

export interface MagmaAuthRecord {
  token: string | null;
  expiredAt: Date | null;
  lastLoginAt: Date | null;
  loginBlockedUntil: Date | null;
}

export interface MagmaAuthStore {
  read(): Promise<MagmaAuthRecord | null>;
  save(record: MagmaAuthRecord): Promise<void>;
}

const SINGLETON_AUTH_ID = 1;

export function createPrismaMagmaAuthStore(
  db: PrismaClient = prisma,
): MagmaAuthStore {
  return {
    async read(): Promise<MagmaAuthRecord | null> {
      const row = await db.magmaAuth.findUnique({
        where: { id: SINGLETON_AUTH_ID },
      });
      if (!row) return null;
      return {
        token: row.token,
        expiredAt: row.expiredAt,
        lastLoginAt: row.lastLoginAt,
        loginBlockedUntil: row.loginBlockedUntil,
      };
    },

    async save(record: MagmaAuthRecord): Promise<void> {
      await db.magmaAuth.upsert({
        where: { id: SINGLETON_AUTH_ID },
        create: {
          id: SINGLETON_AUTH_ID,
          token: record.token,
          expiredAt: record.expiredAt,
          lastLoginAt: record.lastLoginAt,
          loginBlockedUntil: record.loginBlockedUntil,
        },
        update: {
          token: record.token,
          expiredAt: record.expiredAt,
          lastLoginAt: record.lastLoginAt,
          loginBlockedUntil: record.loginBlockedUntil,
        },
      });
    },
  };
}

export function createMemoryMagmaAuthStore(
  initial?: Partial<MagmaAuthRecord>,
): MagmaAuthStore {
  let state: MagmaAuthRecord | null = initial
    ? {
        token: initial.token ?? null,
        expiredAt: initial.expiredAt ?? null,
        lastLoginAt: initial.lastLoginAt ?? null,
        loginBlockedUntil: initial.loginBlockedUntil ?? null,
      }
    : null;

  return {
    async read(): Promise<MagmaAuthRecord | null> {
      if (!state) return null;
      return {
        token: state.token,
        expiredAt: state.expiredAt ? new Date(state.expiredAt.getTime()) : null,
        lastLoginAt: state.lastLoginAt
          ? new Date(state.lastLoginAt.getTime())
          : null,
        loginBlockedUntil: state.loginBlockedUntil
          ? new Date(state.loginBlockedUntil.getTime())
          : null,
      };
    },

    async save(record: MagmaAuthRecord): Promise<void> {
      state = {
        token: record.token,
        expiredAt: record.expiredAt ? new Date(record.expiredAt.getTime()) : null,
        lastLoginAt: record.lastLoginAt
          ? new Date(record.lastLoginAt.getTime())
          : null,
        loginBlockedUntil: record.loginBlockedUntil
          ? new Date(record.loginBlockedUntil.getTime())
          : null,
      };
    },
  };
}
