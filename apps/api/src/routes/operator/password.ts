import { scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);

export const OPERATOR_PASSWORD_MIN = 12;
export const OPERATOR_PASSWORD_MAX = 128;

let dummyHashPromise: Promise<string> | null = null;

async function getDummyPasswordHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = Bun.password.hash(
      "vulkas-dummy-timing-guard-password-never-matches",
      { algorithm: "argon2id" },
    );
  }
  return dummyHashPromise;
}

export async function hashOperatorPassword(password: string): Promise<string> {
  return Bun.password.hash(password, { algorithm: "argon2id" });
}

async function verifyScryptHash(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;

  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = Buffer.from(parts[4]!, "base64");
  const expected = Buffer.from(parts[5]!, "base64");

  if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p)) {
    return false;
  }

  const derived = (await scryptAsync(password, salt, expected.length)) as Buffer;
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

/**
 * Verifikasi sandi secara timing-safe.
 * Bila `storedHash` kosong/null (username tidak ditemukan), tetap memverifikasi
 * terhadap hash dummy Argon2id agar waktu respons seragam.
 */
export async function verifyOperatorPassword(
  password: string,
  storedHash: string | null | undefined,
): Promise<boolean> {
  if (!storedHash) {
    const dummy = await getDummyPasswordHash();
    await Bun.password.verify(password, dummy);
    return false;
  }

  if (storedHash.startsWith("scrypt$")) {
    return verifyScryptHash(password, storedHash);
  }

  try {
    return await Bun.password.verify(password, storedHash);
  } catch {
    const dummy = await getDummyPasswordHash();
    await Bun.password.verify(password, dummy);
    return false;
  }
}
