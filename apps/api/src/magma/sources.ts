import {
  OFFICIAL_ATTRIBUTION,
  type DataMode,
  type SourcesMetadata,
} from "@vulkas/shared";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface BuildSourcesOptions {
  mode?: DataMode;
  updatedAt?: Date | string | null;
  stale?: boolean;
  staleSources?: readonly string[];
  disclaimer?: string;
}

export function hasMagmaCredentials(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const appId = (env.MAGMA_APP_ID ?? "").trim();
  const secretKey = (env.MAGMA_SECRET_KEY ?? "").trim();
  return Boolean(appId && secretKey && UUID_RE.test(appId));
}

export function resolveMagmaDataMode(
  env: Record<string, string | undefined> = process.env,
): DataMode {
  return hasMagmaCredentials(env) ? "LIVE API" : "SNAPSHOT LOKAL";
}

function toIsoTimestamp(value?: Date | string | null): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return new Date().toISOString();
}

export function buildSources(
  options: BuildSourcesOptions = {},
): SourcesMetadata {
  const staleSources = Array.from(
    new Set((options.staleSources ?? []).map((s) => s.trim()).filter(Boolean)),
  );
  const mode = options.mode ?? resolveMagmaDataMode();

  return {
    provider: OFFICIAL_ATTRIBUTION.provider,
    mode,
    updated_at: toIsoTimestamp(options.updatedAt),
    stale: Boolean(options.stale || staleSources.length > 0),
    stale_sources: staleSources,
    disclaimer: options.disclaimer ?? OFFICIAL_ATTRIBUTION.disclaimer,
  };
}

export function combineSources(
  parts: readonly SourcesMetadata[],
): SourcesMetadata {
  if (parts.length === 0) {
    return buildSources({ mode: "SNAPSHOT LOKAL" });
  }

  const mode: DataMode = parts.some((p) => p.mode === "SNAPSHOT LOKAL")
    ? "SNAPSHOT LOKAL"
    : "LIVE API";
  const staleSources = Array.from(
    new Set(parts.flatMap((p) => p.stale_sources)),
  );
  const stale = parts.some((p) => p.stale) || staleSources.length > 0;

  let latestMs = 0;
  for (const part of parts) {
    const t = Date.parse(part.updated_at);
    if (!Number.isNaN(t) && t > latestMs) {
      latestMs = t;
    }
  }

  return {
    provider: OFFICIAL_ATTRIBUTION.provider,
    mode,
    updated_at:
      latestMs > 0 ? new Date(latestMs).toISOString() : new Date().toISOString(),
    stale,
    stale_sources: staleSources,
    disclaimer: OFFICIAL_ATTRIBUTION.disclaimer,
  };
}
