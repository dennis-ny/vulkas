export type MagmaErrorCode =
  | "NOT_OFFICIAL"
  | "NO_CREDENTIALS"
  | "LOGIN_DISABLED"
  | "LOGIN_COOLDOWN"
  | "LOGIN_RATE_LIMITED"
  | "LOGIN_FAILED"
  | "HOST_DOWN"
  | "LOCAL_BUDGET"
  | "RATE_LIMITED"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "BAD_REQUEST"
  | "UPSTREAM"
  | "NETWORK";

export class MagmaError extends Error {
  readonly code: MagmaErrorCode;
  readonly status?: number;

  constructor(code: MagmaErrorCode, message: string, status?: number) {
    super(message);
    this.name = "MagmaError";
    this.code = code;
    this.status = status;
  }
}

/**
 * Menghapus semua potensi nilai rahasia (secret_key, Bearer token, dsb.)
 * agar tidak pernah tercetak di log atau pesan error.
 */
export function redactSecrets(
  input: string,
  secrets: readonly (string | null | undefined)[] = [],
): string {
  let out = input
    .replace(/(secret_key=)[^&\s"']+/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)[^\s"',]+/gi, "$1[REDACTED]");

  for (const secret of secrets) {
    if (secret && secret.length > 0) {
      out = out.split(secret).join("[REDACTED]");
      const encoded = encodeURIComponent(secret);
      if (encoded !== secret) {
        out = out.split(encoded).join("[REDACTED]");
      }
    }
  }
  return out;
}
