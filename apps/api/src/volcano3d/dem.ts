import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { HttpError } from "./validate";

const UPSTREAM_DEM_URL =
  "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const UPSTREAM_TIMEOUT_MS = 10_000;

const INDONESIA_DEM_BBOX = {
  minLon: 94,
  maxLon: 142,
  minLat: -11,
  maxLat: 6,
} as const;

const inFlight = new Map<string, Promise<Buffer>>();

function parseStrictUint(raw: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new HttpError(400, "Koordinat tile DEM harus berupa bilangan bulat non-negatif");
  }
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) {
    throw new HttpError(400, "Koordinat tile DEM di luar batas aman");
  }
  return n;
}

function tileToLatDeg(y: number, n: number): number {
  const rad = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)));
  return (rad * 180) / Math.PI;
}

export function isDemTileInIndonesia(z: number, x: number, y: number): boolean {
  const n = 2 ** z;
  const west = (x / n) * 360 - 180;
  const east = ((x + 1) / n) * 360 - 180;
  const north = tileToLatDeg(y, n);
  const south = tileToLatDeg(y + 1, n);

  return (
    east >= INDONESIA_DEM_BBOX.minLon &&
    west <= INDONESIA_DEM_BBOX.maxLon &&
    north >= INDONESIA_DEM_BBOX.minLat &&
    south <= INDONESIA_DEM_BBOX.maxLat
  );
}

export function validateDemParams(
  rawZ: string,
  rawX: string,
  rawYFile: string,
): { z: number; x: number; y: number } {
  if (!rawYFile.endsWith(".png")) {
    throw new HttpError(400, "Format tile DEM harus .png");
  }
  const z = parseStrictUint(rawZ);
  const x = parseStrictUint(rawX);
  const y = parseStrictUint(rawYFile.slice(0, -4));

  if (z < 0 || z > 12) {
    throw new HttpError(400, "Zoom tile DEM harus antara 0 hingga 12");
  }
  const limit = 2 ** z;
  if (x < 0 || x >= limit || y < 0 || y >= limit) {
    throw new HttpError(400, "Koordinat x/y tile DEM di luar jangkauan zoom");
  }
  if (!isDemTileInIndonesia(z, x, y)) {
    throw new HttpError(404, "Tile DEM di luar wilayah Indonesia");
  }

  return { z, x, y };
}

export function resolveDemCacheDir(): string {
  return process.env.DEM_CACHE_DIR?.trim() || "./cache/dem";
}

export async function getDemTile(
  rawZ: string,
  rawX: string,
  rawYFile: string,
  cacheDir: string = resolveDemCacheDir(),
): Promise<Buffer> {
  const { z, x, y } = validateDemParams(rawZ, rawX, rawYFile);
  const key = `${z}/${x}/${y}`;
  const filePath = path.join(cacheDir, String(z), String(x), `${y}.png`);

  try {
    return await readFile(filePath);
  } catch {
    // Cache miss — lanjutkan ke single-flight fetch
  }

  const existing = inFlight.get(key);
  if (existing) {
    return existing;
  }

  const task = (async () => {
    const url = `${UPSTREAM_DEM_URL}/${z}/${x}/${y}.png`;
    let res: Response;
    try {
      res = await fetch(url, {
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
    } catch {
      throw new HttpError(502, "Gagal mengambil tile DEM dari upstream (timeout/jaringan)");
    }

    if (!res.ok) {
      throw new HttpError(502, `Upstream DEM mengembalikan HTTP ${res.status}`);
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0) {
      throw new HttpError(502, "Upstream DEM mengembalikan respons kosong");
    }

    const dir = path.dirname(filePath);
    const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random()
      .toString(36)
      .slice(2, 8)}`;

    try {
      await mkdir(dir, { recursive: true });
      await writeFile(tmpPath, buf);
      await rename(tmpPath, filePath);
    } catch {
      await rm(tmpPath, { force: true }).catch(() => {});
    }

    return buf;
  })();

  inFlight.set(key, task);
  try {
    return await task;
  } finally {
    inFlight.delete(key);
  }
}

