/**
 * R-CODE: alfabet 32 karakter tanpa huruf/angka ambigu (I, O, 0, 1).
 */
export const CIRCLE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CIRCLE_CODE_LENGTH = 6;
export const CIRCLE_CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

/**
 * Menghasilkan kode lingkar 6 karakter acak secara kriptografis.
 * Karena 32 adalah pangkat dua (256 % 32 === 0), operasi `& 31` bebas modulo bias
 * dan kompatibel di Bun, Node.js, maupun browser (Web Crypto API).
 */
export function generateCircleCode(): string {
  const bytes = new Uint8Array(CIRCLE_CODE_LENGTH);
  globalThis.crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < CIRCLE_CODE_LENGTH; i++) {
    code += CIRCLE_CODE_ALPHABET[bytes[i]! & 31]!;
  }
  return code;
}

export function normalizeCircleCode(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]+/g, "");
}

export function formatCircleCode(code: string): string {
  const normalized = normalizeCircleCode(code);
  if (normalized.length !== CIRCLE_CODE_LENGTH) {
    return normalized;
  }
  return `${normalized.slice(0, 3)}-${normalized.slice(3)}`;
}

/**
 * R-NAME: NFKC, trim, rapatkan spasi ganda, huruf kecil.
 */
export function normalizeNickname(raw: string): string {
  return raw.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

type DetectedOs = "Android" | "iOS" | "Windows" | "macOS" | "Linux";
type DetectedBrowser =
  | "Samsung Internet"
  | "Edge"
  | "Firefox"
  | "Chrome"
  | "Safari";

function detectOs(ua: string): DetectedOs | null {
  if (/Android/i.test(ua)) return "Android";
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS";
  if (/Windows NT|Win64|Win32|Windows/i.test(ua)) return "Windows";
  if (/Macintosh|Mac OS X/i.test(ua)) return "macOS";
  if (/Linux|X11/i.test(ua)) return "Linux";
  return null;
}

function detectBrowser(ua: string): DetectedBrowser | null {
  if (/SamsungBrowser\//i.test(ua)) return "Samsung Internet";
  if (/Edg(?:A|iOS)?\//i.test(ua)) return "Edge";
  if (/Firefox\/|FxiOS\//i.test(ua)) return "Firefox";
  if (/Chrome\/|CriOS\//i.test(ua)) return "Chrome";
  if (/Safari\//i.test(ua) && !/Chrome\/|CriOS\/|Chromium\//i.test(ua)) {
    return "Safari";
  }
  return null;
}

/**
 * R-DEVICE: OS · Browser dari User-Agent, atau "Perangkat lain" bila tidak dikenali.
 */
export function parseDeviceLabel(userAgent: string | null | undefined): string {
  if (!userAgent || !userAgent.trim()) {
    return "Perangkat lain";
  }
  const os = detectOs(userAgent);
  const browser = detectBrowser(userAgent);
  if (!os || !browser) {
    return "Perangkat lain";
  }
  return `${os} · ${browser}`;
}

export const deviceLabel = parseDeviceLabel;
