import { buildVolcanoList } from "../apps/api/src/volcano3d/normalize";
import { getDemTile, resolveDemCacheDir } from "../apps/api/src/volcano3d/dem";
import { getPostmanSnapshot } from "../apps/api/src/magma/snapshot";

const MIN_ZOOM = 9;
const MAX_ZOOM = 12;
const MAX_TILES_LIMIT = 10_000;
const CONCURRENCY = 6;
const TILE_HALF_KM = 28.5; // visualHalfKm (26) + margin (2.5) sesuai map3d-engine.ts

function boundsAround(
  lng: number,
  lat: number,
  halfKm: number,
): [number, number, number, number] {
  const dLat = halfKm / 111.32;
  const cosLat = Math.max(0.1, Math.cos((lat * Math.PI) / 180));
  const dLng = halfKm / (111.32 * cosLat);
  return [lng - dLng, lat - dLat, lng + dLng, lat + dLat];
}

function lonToTileX(lon: number, z: number): number {
  const n = 2 ** z;
  return Math.max(0, Math.min(n - 1, Math.floor(((lon + 180) / 360) * n)));
}

function latToTileY(lat: number, z: number): number {
  const n = 2 ** z;
  const rad = (lat * Math.PI) / 180;
  const y =
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return Math.max(0, Math.min(n - 1, Math.floor(y)));
}

async function main() {
  const snapshot = getPostmanSnapshot();
  const volcanoes = buildVolcanoList(snapshot.volcanoes().data);
  const cacheDir = resolveDemCacheDir();

  const tileSet = new Set<string>();
  for (const v of volcanoes) {
    const [w, s, e, n] = boundsAround(v.lng, v.lat, TILE_HALF_KM);
    for (let z = MIN_ZOOM; z <= MAX_ZOOM; z++) {
      const xMin = lonToTileX(w, z);
      const xMax = lonToTileX(e, z);
      const yMin = latToTileY(n, z);
      const yMax = latToTileY(s, z);
      for (let x = xMin; x <= xMax; x++) {
        for (let y = yMin; y <= yMax; y++) {
          tileSet.add(`${z}/${x}/${y}`);
        }
      }
    }
  }

  const tiles = Array.from(tileSet);
  console.log(
    `[prewarm-dem] Gunung: ${volcanoes.length} | Zoom ${MIN_ZOOM}–${MAX_ZOOM} | Total tile unik: ${tiles.length} | Cache dir: ${cacheDir}`,
  );

  if (tiles.length > MAX_TILES_LIMIT) {
    console.error(
      `[prewarm-dem] Dibatalkan: jumlah tile (${tiles.length}) melebihi batas ${MAX_TILES_LIMIT}.`,
    );
    process.exit(1);
  }

  let cursor = 0;
  let okCount = 0;
  let errCount = 0;

  async function worker() {
    while (cursor < tiles.length) {
      const idx = cursor++;
      const key = tiles[idx]!;
      const [z, x, y] = key.split("/");
      try {
        await getDemTile(z!, x!, `${y}.png`, cacheDir);
        okCount++;
      } catch (err) {
        errCount++;
        console.warn(`[prewarm-dem] Gagal ${key}:`, err instanceof Error ? err.message : err);
      }
      if ((okCount + errCount) % 100 === 0) {
        console.log(`[prewarm-dem] Progres: ${okCount + errCount}/${tiles.length}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  console.log(`[prewarm-dem] Selesai. Sukses: ${okCount}, Gagal: ${errCount}`);
}

void main();

