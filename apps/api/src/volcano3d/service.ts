import { OFFICIAL_ATTRIBUTION } from "@vulkas/shared";
import {
  getLlmClient,
  type LlmClient,
  type RekomendasiAnalysis,
} from "../llm";
import {
  getMagmaClient,
  MagmaError,
  type MagmaClient,
  type MagmaPublicImage,
  type MagmaTokenStatus,
} from "../magma";
import {
  getPostmanSnapshot,
  type SnapshotReader,
  type SnapshotRecord,
} from "../magma/snapshot";
import { TtlCache, type CacheResult } from "./cache";
import {
  buildVolcanoList,
  extractWorkspaceNames,
  normalizeHelicorderItem,
  normalizeVar,
  normalizeVen,
  normalizeVisualCamera,
  normalizeVona,
  totalOf,
  type NormalizedHelicorderStation,
  type NormalizedHistoryEvent,
  type NormalizedVarEvent,
  type NormalizedVisualCamera,
  type NormalizedVonaEvent,
  type Volcano3dItem,
} from "./normalize";
import { HttpError } from "./validate";

export const VOLCANO3D_TTL = {
  list: 10 * 60 * 1000,
  report: 5 * 60 * 1000,
  visual: 60 * 1000,
  geo: 10 * 60 * 1000,
  weather: 10 * 60 * 1000,
  layers: 60 * 60 * 1000,
  wms: 60 * 60 * 1000,
} as const;

export interface Volcano3dMeta {
  mode: "LIVE API" | "SNAPSHOT LOKAL";
  source: string;
  disclaimer: string;
  fetched_at: string | null;
  expires_at: string | null;
  stale: boolean;
  reason: string | null;
}

export interface Volcano3dStatusResponse {
  source: string;
  disclaimer: string;
  default_mode: "LIVE API" | "SNAPSHOT LOKAL";
  credentials_configured: boolean;
  credentials_problem: string | null;
  token: MagmaTokenStatus | null;
  rekomendasi_engine: string;
}

export interface Volcano3dDetailResponse {
  data: {
    volcano: Volcano3dItem;
    var_latest: NormalizedVarEvent | null;
    vona_latest: NormalizedVonaEvent | null;
    rekomendasi: RekomendasiAnalysis & {
      text: string;
      report_date: string | null;
      sha256: string;
    };
  };
  meta: Volcano3dMeta & {
    parts: {
      status: Volcano3dMeta;
      var: Volcano3dMeta;
      vona: Volcano3dMeta;
    };
  };
}

export interface Volcano3dHistoryCount {
  type: "VAR" | "VEN" | "VONA";
  shown: number;
  total: number;
}

export interface Volcano3dHistoryResponse {
  data: {
    volcano_code: string;
    start_date: string | null;
    end_date: string | null;
    counts: Volcano3dHistoryCount[];
    events: NormalizedHistoryEvent[];
    warnings: string[];
  };
  meta: Volcano3dMeta;
}

export interface Volcano3dVisualResponse {
  data: {
    total: number;
    cameras: NormalizedVisualCamera[];
  };
  meta: Volcano3dMeta;
}

export interface Volcano3dHelicorderResponse {
  data: {
    total: number;
    stations: NormalizedHelicorderStation[];
  };
  meta: Volcano3dMeta;
}

export interface Volcano3dHelicorderDetailResponse {
  data: NormalizedHelicorderStation;
  meta: Volcano3dMeta;
}

export interface Volcano3dLocationResponse {
  data: Record<string, unknown>;
  meta: Volcano3dMeta;
}

export interface Volcano3dWeatherHourly {
  time: string;
  precipitation: number | null;
  precipitation_probability: number | null;
  wind_speed_700hPa: number | null;
  wind_direction_700hPa: number | null;
  geopotential_height_700hPa: number | null;
}

export interface Volcano3dWeatherResponse {
  data: {
    timezone: string;
    elevation: number | null;
    current: Record<string, unknown>;
    hourly: Volcano3dWeatherHourly[];
  };
  meta: Volcano3dMeta;
}

export type WeatherFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface Volcano3dServiceOptions {
  magma?: MagmaClient;
  snapshot?: SnapshotReader;
  llm?: LlmClient;
  cache?: TtlCache;
  tileCache?: TtlCache;
  weatherFetch?: WeatherFetch;
  now?: () => number;
  logger?: { warn(msg: string): void };
}

const LOG_THROTTLE_MS = 5 * 60 * 1000;

function reasonForError(
  err: unknown,
  credentialsProblem: string | null,
): string {
  const code =
    err instanceof MagmaError
      ? err.code
      : typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "UNKNOWN";

  switch (code) {
    case "NO_CREDENTIALS":
      return credentialsProblem || "Kredensial MAGMA belum diisi di .env";
    case "LOGIN_COOLDOWN":
      return "Login MAGMA dibatasi 1x/jam; menunggu cooldown";
    case "LOGIN_FAILED":
      return "Login MAGMA gagal";
    case "LOGIN_RATE_LIMITED":
      return "Batas login MAGMA tercapai (429)";
    case "NETWORK":
    case "HOST_DOWN":
      return "Host MAGMA tidak dapat dihubungi";
    case "RATE_LIMITED":
      return "Batas permintaan API MAGMA tercapai (429)";
    case "LOCAL_BUDGET":
      return "Kuota lokal permintaan API tercapai";
    case "UNAUTHORIZED":
      return "Token MAGMA ditolak (401)";
    default:
      return "Endpoint live MAGMA gagal";
  }
}

function expectShape(ok: boolean): void {
  if (!ok) {
    throw new MagmaError(
      "UPSTREAM",
      "Bentuk respons API MAGMA tidak sesuai dokumentasi",
      502,
    );
  }
}

function liveMeta(
  r: CacheResult<unknown>,
  credentialsProblem: string | null,
): Volcano3dMeta {
  return {
    mode: "LIVE API",
    source: OFFICIAL_ATTRIBUTION.provider,
    disclaimer: OFFICIAL_ATTRIBUTION.disclaimer,
    fetched_at: new Date(r.fetchedAt).toISOString(),
    expires_at: new Date(r.fetchedAt + r.ttlMs).toISOString(),
    stale: r.stale,
    reason: r.stale
      ? `${reasonForError(r.error, credentialsProblem)}; menampilkan cache terakhir`
      : null,
  };
}

function snapshotMeta(reason: string): Volcano3dMeta {
  return {
    mode: "SNAPSHOT LOKAL",
    source: OFFICIAL_ATTRIBUTION.provider,
    disclaimer: OFFICIAL_ATTRIBUTION.disclaimer,
    fetched_at: null,
    expires_at: null,
    stale: false,
    reason,
  };
}

export function combineMeta(...metas: Volcano3dMeta[]): Volcano3dMeta {
  const isSnapshot = metas.some((m) => m.mode !== "LIVE API");
  const fetchedTimes = metas
    .map((m) => (m.fetched_at ? Date.parse(m.fetched_at) : Number.NaN))
    .filter((t) => Number.isFinite(t));
  const expiresTimes = metas
    .map((m) => (m.expires_at ? Date.parse(m.expires_at) : Number.NaN))
    .filter((t) => Number.isFinite(t));

  return {
    mode: isSnapshot ? "SNAPSHOT LOKAL" : "LIVE API",
    source: OFFICIAL_ATTRIBUTION.provider,
    disclaimer: OFFICIAL_ATTRIBUTION.disclaimer,
    fetched_at:
      fetchedTimes.length > 0
        ? new Date(Math.min(...fetchedTimes)).toISOString()
        : null,
    expires_at:
      expiresTimes.length > 0
        ? new Date(Math.min(...expiresTimes)).toISOString()
        : null,
    stale: metas.some((m) => m.stale),
    reason: metas.find((m) => Boolean(m.reason))?.reason ?? null,
  };
}

function sha256Hex(text: string): string {
  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update(text);
  return hasher.digest("hex");
}

function inDateRange(
  timeUtc: string,
  startDate: string | null,
  endDate: string | null,
): boolean {
  const day = timeUtc.slice(0, 10);
  if (startDate && day < startDate) return false;
  if (endDate && day > endDate) return false;
  return true;
}

export function createVolcano3dService(options: Volcano3dServiceOptions = {}) {
  const magma = options.magma ?? getMagmaClient();
  const snapshot = options.snapshot ?? getPostmanSnapshot();
  const llm = options.llm ?? getLlmClient();
  const now = options.now ?? (() => Date.now());
  const cache = options.cache ?? new TtlCache(800, now);
  const tileCache = options.tileCache ?? new TtlCache(400, now);
  const weatherFetch = options.weatherFetch ?? fetch;
  const logger = options.logger ?? console;

  const logTimes = new Map<string, number>();

  function logFallback(key: string, err: unknown): void {
    const code =
      err instanceof MagmaError
        ? err.code
        : typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code)
          : "ERR";
    const throttleKey = `${key}:${code}`;
    const last = logTimes.get(throttleKey) ?? 0;
    if (now() - last < LOG_THROTTLE_MS) return;
    logTimes.set(throttleKey, now());
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn(`[volcano3d] ${key}: ${msg} -> fallback snapshot`);
  }

  async function fromMagma<T>(
    key: string,
    ttlMs: number,
    live: () => Promise<T>,
    snap: () => T,
    opts: { auth?: boolean } = {},
  ): Promise<{ data: T; meta: Volcano3dMeta }> {
    const auth = opts.auth ?? true;
    const cfg = magma.getConfigStatus();

    if (auth && !cfg.hasCredentials) {
      return {
        data: snap(),
        meta: snapshotMeta(
          cfg.credentialsProblem || "Kredensial MAGMA belum diisi di .env",
        ),
      };
    }

    try {
      const res = await cache.get(key, ttlMs, live);
      return {
        data: res.value,
        meta: liveMeta(res, cfg.credentialsProblem),
      };
    } catch (err) {
      if (
        err instanceof MagmaError &&
        (err.code === "NOT_FOUND" || err.code === "BAD_REQUEST")
      ) {
        throw err;
      }
      logFallback(key, err);
      return {
        data: snap(),
        meta: snapshotMeta(reasonForError(err, cfg.credentialsProblem)),
      };
    }
  }

  async function analyzeRekomendasi(
    text: string,
  ): Promise<RekomendasiAnalysis & { sha256: string }> {
    const analysis = await llm.analyzeRekomendasi(text);
    return {
      ...analysis,
      sha256: analysis.sha256 ?? sha256Hex(text),
    };
  }

  async function getStatus(): Promise<Volcano3dStatusResponse> {
    const cfg = magma.getConfigStatus();
    const token = cfg.hasCredentials ? await magma.tokenStatus() : null;
    const llmStatus = await llm.getStatus();

    return {
      source: OFFICIAL_ATTRIBUTION.provider,
      disclaimer: OFFICIAL_ATTRIBUTION.disclaimer,
      default_mode: cfg.hasCredentials ? "LIVE API" : "SNAPSHOT LOKAL",
      credentials_configured: cfg.hasCredentials,
      credentials_problem: cfg.credentialsProblem,
      token,
      rekomendasi_engine:
        llmStatus.enabled && llmStatus.model
          ? `llm:${llmStatus.model} (fallback heuristik)`
          : "heuristik deterministik",
    };
  }

  async function getVolcanoes(): Promise<{
    data: Volcano3dItem[];
    meta: Volcano3dMeta;
  }> {
    const [listRes, statusRes] = await Promise.all([
      fromMagma(
        "list",
        VOLCANO3D_TTL.list,
        async () => {
          const body = await magma.apiV2<unknown>("/api/v2/volcano/list");
          expectShape(Array.isArray(body) && body.length > 0);
          return body as SnapshotRecord[];
        },
        () => snapshot.volcanoList(),
      ),
      fromMagma(
        "status-date",
        VOLCANO3D_TTL.list,
        async () => {
          const body = await magma.apiV2<{ latest?: unknown }>(
            "/api/v2/volcano/list/status-date",
          );
          expectShape(Boolean(body && Array.isArray(body.latest)));
          return body;
        },
        () => snapshot.statusDate(),
      ),
    ]);

    // Status live & snapshot tidak boleh dicampur
    const sameMode = listRes.meta.mode === statusRes.meta.mode;
    const data = buildVolcanoList(
      listRes.data,
      sameMode ? statusRes.data : null,
    );

    return {
      data,
      meta: combineMeta(listRes.meta, statusRes.meta),
    };
  }

  async function requireVolcano(code: string): Promise<{
    volcano: Volcano3dItem;
    listMeta: Volcano3dMeta;
  }> {
    const { data, meta } = await getVolcanoes();
    const volcano = data.find((v) => v.code === code);
    if (!volcano) {
      throw new HttpError(404, `Gunung api dengan kode ${code} tidak ditemukan`);
    }
    return { volcano, listMeta: meta };
  }

  async function getVolcanoDetail(
    code: string,
  ): Promise<Volcano3dDetailResponse> {
    const { volcano, listMeta } = await requireVolcano(code);

    const [varRes, vonaRes] = await Promise.all([
      fromMagma(
        `var:${code}`,
        VOLCANO3D_TTL.report,
        async () => {
          const body = await magma.apiV2<{ data?: unknown[] }>(
            `/api/v2/volcano/var/${code}`,
          );
          expectShape(Boolean(body && Array.isArray(body.data)));
          return body as { data: SnapshotRecord[] };
        },
        () => ({ data: snapshot.varsFor(code) }),
      ),
      fromMagma(
        `vona-filter:${code}::`,
        VOLCANO3D_TTL.report,
        async () => {
          const body = await magma.apiV2<{ data?: unknown[] }>(
            "/api/v2/volcano/vona/filter",
            { code },
          );
          expectShape(Boolean(body && Array.isArray(body.data)));
          return body as { data: SnapshotRecord[] };
        },
        () => ({ data: snapshot.vonasFor(code) }),
      ),
    ]);

    const varLatest =
      varRes.data.data.length > 0
        ? normalizeVar(varRes.data.data[0], volcano)
        : null;
    const vonaLatest =
      vonaRes.data.data.length > 0
        ? normalizeVona(vonaRes.data.data[0], volcano)
        : null;

    const rekText = varLatest?.rekomendasi ?? "";
    const rekAnalysis = await analyzeRekomendasi(rekText);

    return {
      data: {
        volcano,
        var_latest: varLatest,
        vona_latest: vonaLatest,
        rekomendasi: {
          text: rekText,
          report_date: varLatest?.report_date ?? null,
          ...rekAnalysis,
        },
      },
      meta: {
        ...combineMeta(listMeta, varRes.meta, vonaRes.meta),
        parts: {
          status: listMeta,
          var: varRes.meta,
          vona: vonaRes.meta,
        },
      },
    };
  }

  async function getHistory(
    code: string,
    startDate: string | null,
    endDate: string | null,
  ): Promise<Volcano3dHistoryResponse> {
    const { volcano } = await requireVolcano(code);
    const cfg = magma.getConfigStatus();
    const sKey = startDate ?? "";
    const eKey = endDate ?? "";

    const warnings: string[] = [];
    let rawVars: unknown[] = [];
    let rawVens: unknown[] = [];
    let rawVonas: unknown[] = [];
    let totals: [number | null, number | null, number | null] = [
      null,
      null,
      null,
    ];
    let meta: Volcano3dMeta;

    const loadSnapshotHistory = (reason: string) => {
      rawVars = snapshot.varsFor(code);
      rawVens = snapshot.vensFor(code);
      rawVonas = snapshot.vonasFor(code);
      totals = [null, null, null];
      meta = snapshotMeta(reason);
    };

    if (!cfg.hasCredentials) {
      loadSnapshotHistory(
        cfg.credentialsProblem || "Kredensial MAGMA belum diisi di .env",
      );
    } else {
      try {
        // Langkah 2: verifikasi token sebelum 3 panggilan paralel
        await magma.getBearerToken();

        const query: Record<string, string | undefined> = {
          code,
          start_date: startDate ?? undefined,
          end_date: endDate ?? undefined,
        };

        const fetchReport = async (pathname: string) => {
          const body = await magma.apiV2<{
            data?: unknown[];
            total?: unknown;
            meta?: { total?: unknown };
          }>(pathname, query);
          expectShape(Boolean(body && Array.isArray(body.data)));
          return body;
        };

        const results = await Promise.allSettled([
          cache.get(`var-filter:${code}:${sKey}:${eKey}`, VOLCANO3D_TTL.report, () =>
            fetchReport("/api/v2/volcano/var/filter"),
          ),
          cache.get(`ven-filter:${code}:${sKey}:${eKey}`, VOLCANO3D_TTL.report, () =>
            fetchReport("/api/v2/volcano/ven/filter"),
          ),
          cache.get(`vona-filter:${code}:${sKey}:${eKey}`, VOLCANO3D_TTL.report, () =>
            fetchReport("/api/v2/volcano/vona/filter"),
          ),
        ]);

        const labels = ["VAR", "VEN", "VONA"] as const;
        const okMetas: Volcano3dMeta[] = [];
        let firstError: unknown = null;

        for (let i = 0; i < results.length; i++) {
          const r = results[i]!;
          if (r.status === "fulfilled") {
            const body = r.value.value;
            const list = Array.isArray(body.data) ? body.data : [];
            if (i === 0) rawVars = list;
            else if (i === 1) rawVens = list;
            else rawVonas = list;
            totals[i] = totalOf(body);
            okMetas.push(liveMeta(r.value, cfg.credentialsProblem));
          } else {
            const reason = r.reason;
            if (reason instanceof MagmaError && reason.code === "BAD_REQUEST") {
              throw reason;
            }
            if (firstError === null) firstError = reason;
            const msg = reason instanceof Error ? reason.message : String(reason);
            warnings.push(`${labels[i]} gagal dimuat dari API live: ${msg}`);
          }
        }

        // Langkah 3: kalau SEMUANYA gagal, lempar error pertama agar jatuh bersih ke snapshot
        if (okMetas.length === 0) {
          throw firstError ?? new MagmaError("UPSTREAM", "Semua panggilan riwayat gagal", 502);
        }

        meta = combineMeta(...okMetas);
      } catch (err) {
        if (err instanceof MagmaError && err.code === "BAD_REQUEST") {
          throw err;
        }
        warnings.length = 0;
        logFallback(`history:${code}`, err);
        loadSnapshotHistory(reasonForError(err, cfg.credentialsProblem));
      }
    }

    let varEvents = rawVars.map((r) => normalizeVar(r, volcano));
    let venEvents = rawVens.map((v) => normalizeVen(v));
    let vonaEvents = rawVonas.map((v) => normalizeVona(v, volcano));

    // Filter tanggal hanya pada mode snapshot (mode live sudah difilter di upstream)
    if (meta!.mode === "SNAPSHOT LOKAL" && (startDate || endDate)) {
      varEvents = varEvents.filter((e) =>
        inDateRange(e.time_utc, startDate, endDate),
      );
      venEvents = venEvents.filter((e) =>
        inDateRange(e.time_utc, startDate, endDate),
      );
      vonaEvents = vonaEvents.filter((e) =>
        inDateRange(e.time_utc, startDate, endDate),
      );
    }

    const events: NormalizedHistoryEvent[] = [
      ...varEvents,
      ...venEvents,
      ...vonaEvents,
    ].sort((a, b) => a.time_utc.localeCompare(b.time_utc));

    const counts: Volcano3dHistoryCount[] = [
      { type: "VAR", shown: varEvents.length, total: totals[0] ?? varEvents.length },
      { type: "VEN", shown: venEvents.length, total: totals[1] ?? venEvents.length },
      {
        type: "VONA",
        shown: vonaEvents.length,
        total: totals[2] ?? vonaEvents.length,
      },
    ];

    return {
      data: {
        volcano_code: code,
        start_date: startDate,
        end_date: endDate,
        counts,
        events,
        warnings,
      },
      meta: meta!,
    };
  }

  async function getVisual(code: string): Promise<Volcano3dVisualResponse> {
    await requireVolcano(code);

    const res = await fromMagma(
      `visual:${code}`,
      VOLCANO3D_TTL.visual,
      async () => {
        const body = await magma.apiV2<{
          data?: { total?: unknown; data?: unknown[] };
        }>("/api/v2/volcano/visual", {
          volcano_code: code,
          page: 0,
          size: 20,
        });
        expectShape(Boolean(body?.data && Array.isArray(body.data.data)));
        return body.data as { total?: unknown; data: unknown[] };
      },
      () => {
        const rows = snapshot.visualFor(code);
        return { total: rows.length, data: rows };
      },
    );

    const cameras = res.data.data.map(normalizeVisualCamera);
    const totalNum = Number(res.data.total);
    return {
      data: {
        total: Number.isFinite(totalNum) ? totalNum : cameras.length,
        cameras,
      },
      meta: res.meta,
    };
  }

  async function getHelicorder(
    code: string,
  ): Promise<Volcano3dHelicorderResponse> {
    await requireVolcano(code);

    const res = await fromMagma(
      `helicorder:${code}`,
      VOLCANO3D_TTL.visual,
      async () => {
        const body = await magma.apiV2<{
          data?: { total?: unknown; data?: unknown[] };
        }>("/api/v2/volcano/helicorder", {
          volcano_code: code,
          page: 0,
          size: 20,
        });
        expectShape(Boolean(body?.data && Array.isArray(body.data.data)));
        return body.data as { total?: unknown; data: unknown[] };
      },
      () => {
        const rows = snapshot.helicorderFor(code);
        return { total: rows.length, data: rows };
      },
    );

    const stations = res.data.data.map(normalizeHelicorderItem);
    const totalNum = Number(res.data.total);
    return {
      data: {
        total: Number.isFinite(totalNum) ? totalNum : stations.length,
        stations,
      },
      meta: res.meta,
    };
  }

  async function getHelicorderDetail(
    scnl: string,
  ): Promise<Volcano3dHelicorderDetailResponse> {
    const res = await fromMagma(
      `helicorder-detail:${scnl}`,
      VOLCANO3D_TTL.visual,
      async () => {
        const body = await magma.apiV2<{ data?: { scnl?: unknown } }>(
          `/api/v2/volcano/helicorder/${encodeURIComponent(scnl)}/detail`,
        );
        expectShape(Boolean(body?.data && body.data.scnl));
        return body.data as SnapshotRecord;
      },
      () => snapshot.helicorderDetail(scnl),
    );

    if (!res.data) {
      throw new HttpError(
        404,
        `Stasiun ${scnl} tidak ada di snapshot lokal`,
      );
    }

    return {
      data: normalizeHelicorderItem(res.data),
      meta: res.meta,
    };
  }

  async function getLocation(
    lat: number,
    lng: number,
  ): Promise<Volcano3dLocationResponse> {
    const lat5 = lat.toFixed(5);
    const lng5 = lng.toFixed(5);
    const cfg = magma.getConfigStatus();

    try {
      const res = await cache.get(
        `my-location:${lat5}:${lng5}`,
        VOLCANO3D_TTL.geo,
        async () => {
          const body = await magma.publicJson<{ data?: unknown }>(
            "/api/public/geohazard/my-location",
            { lat: lat5, lng: lng5 },
          );
          expectShape(
            Boolean(
              body?.data &&
                typeof body.data === "object" &&
                !Array.isArray(body.data),
            ),
          );
          return body.data as Record<string, unknown>;
        },
      );
      return {
        data: res.value,
        meta: liveMeta(res, cfg.credentialsProblem),
      };
    } catch (err) {
      if (err instanceof MagmaError && err.code === "BAD_REQUEST") {
        throw new HttpError(
          400,
          "Koordinat ditolak oleh layanan my-location",
        );
      }
      logFallback(`my-location:${lat5}:${lng5}`, err);
      const snap = snapshot.myLocation(lat, lng);
      if (snap) {
        return {
          data: snap,
          meta: snapshotMeta(reasonForError(err, cfg.credentialsProblem)),
        };
      }
      throw new HttpError(
        503,
        "Layanan Geohazard Location Awareness MAGMA tidak dapat dihubungi; info zona untuk titik ini tidak tersedia",
      );
    }
  }

  async function getWeather(code: string): Promise<Volcano3dWeatherResponse> {
    const { volcano } = await requireVolcano(code);

    const res = await cache.get(
      `weather:${code}`,
      VOLCANO3D_TTL.weather,
      async () => {
        const url = new URL("https://api.open-meteo.com/v1/forecast");
        url.searchParams.set("latitude", String(volcano.lat));
        url.searchParams.set("longitude", String(volcano.lng));
        if (volcano.elevation > 0) {
          url.searchParams.set("elevation", String(volcano.elevation));
        }
        url.searchParams.set(
          "current",
          "temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m",
        );
        url.searchParams.set(
          "hourly",
          "precipitation,precipitation_probability,wind_speed_700hPa,wind_direction_700hPa,geopotential_height_700hPa",
        );
        url.searchParams.set("forecast_hours", "12");
        url.searchParams.set("timezone", "auto");
        url.searchParams.set("wind_speed_unit", "kmh");

        let resp: Response;
        try {
          resp = await weatherFetch(url.toString(), {
            signal: AbortSignal.timeout(10_000),
          });
        } catch {
          throw new HttpError(502, "Open-Meteo tidak dapat dihubungi");
        }

        if (!resp.ok) {
          throw new HttpError(
            502,
            `Open-Meteo mengembalikan HTTP ${resp.status}`,
          );
        }

        const json = (await resp.json()) as {
          timezone?: string;
          timezone_abbreviation?: string;
          elevation?: number;
          current?: Record<string, unknown>;
          hourly?: {
            time?: string[];
            precipitation?: Array<number | null>;
            precipitation_probability?: Array<number | null>;
            wind_speed_700hPa?: Array<number | null>;
            wind_direction_700hPa?: Array<number | null>;
            geopotential_height_700hPa?: Array<number | null>;
          };
        };

        const times = Array.isArray(json.hourly?.time) ? json.hourly.time : [];
        const hourly: Volcano3dWeatherHourly[] = times.map((t, i) => ({
          time: t,
          precipitation: json.hourly?.precipitation?.[i] ?? null,
          precipitation_probability:
            json.hourly?.precipitation_probability?.[i] ?? null,
          wind_speed_700hPa: json.hourly?.wind_speed_700hPa?.[i] ?? null,
          wind_direction_700hPa:
            json.hourly?.wind_direction_700hPa?.[i] ?? null,
          geopotential_height_700hPa:
            json.hourly?.geopotential_height_700hPa?.[i] ?? null,
        }));

        return {
          timezone: json.timezone_abbreviation || json.timezone || "UTC",
          elevation:
            typeof json.elevation === "number" ? json.elevation : null,
          current: json.current ?? {},
          hourly,
        };
      },
    );

    return {
      data: res.value,
      meta: {
        mode: "LIVE API",
        source: "Open-Meteo.com (CC BY 4.0)",
        disclaimer: OFFICIAL_ATTRIBUTION.disclaimer,
        fetched_at: new Date(res.fetchedAt).toISOString(),
        expires_at: new Date(res.fetchedAt + res.ttlMs).toISOString(),
        stale: res.stale,
        reason: res.stale ? "Open-Meteo gagal; menampilkan cache terakhir" : null,
      },
    };
  }

  async function getWmsTile(
    layers: string,
    bbox: string,
  ): Promise<MagmaPublicImage> {
    const layersRes = await fromMagma(
      "map-layers",
      VOLCANO3D_TTL.layers,
      async () => {
        const body = await magma.publicJson<{
          data?: { workspaces?: unknown[]; layers?: unknown[] };
        }>("/api/public/geohazard/map-layer/layers");
        expectShape(Boolean(body?.data && Array.isArray(body.data.workspaces)));
        return {
          workspaces: body.data!.workspaces!,
          layers: Array.isArray(body.data?.layers) ? body.data!.layers! : [],
        };
      },
      () => snapshot.mapLayers(),
      { auth: false },
    );

    const allowedWorkspaces = extractWorkspaceNames(layersRes.data.workspaces);
    const workspace = layers.split(":")[0] ?? "";
    if (!allowedWorkspaces.includes(workspace)) {
      throw new HttpError(
        400,
        `Workspace "${workspace}" tidak diizinkan (${allowedWorkspaces.join(", ")})`,
      );
    }

    const tileRes = await tileCache.get(
      `${layers}|${bbox}`,
      VOLCANO3D_TTL.wms,
      () =>
        magma.publicImage("/api/public/geohazard/map-layer/wms", {
          service: "WMS",
          request: "GetMap",
          layers,
          styles: "",
          format: "image/png",
          transparent: "true",
          version: "1.1.1",
          tiled: "true",
          width: 256,
          height: 256,
          srs: "EPSG:3857",
          bbox,
        }),
    );

    return tileRes.value;
  }

  return {
    getStatus,
    getVolcanoes,
    requireVolcano,
    getVolcanoDetail,
    getHistory,
    getVisual,
    getHelicorder,
    getHelicorderDetail,
    getLocation,
    getWeather,
    getWmsTile,
  };
}

export type Volcano3dService = ReturnType<typeof createVolcano3dService>;
