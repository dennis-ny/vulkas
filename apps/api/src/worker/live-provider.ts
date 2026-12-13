import { getMagmaClient, type MagmaClient, type QueryParams } from "../magma";
import type { RawRecord } from "./mappers";
import type { SyncDataProvider } from "./sync-worker";

function isRecord(value: unknown): value is RawRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function createLiveSyncDataProvider(
  client: Pick<MagmaClient, "apiV2"> = getMagmaClient(),
): SyncDataProvider {
  async function list(path: string, query?: QueryParams): Promise<RawRecord[]> {
    const body = await client.apiV2<unknown>(path, query);
    const data = isRecord(body) ? body.data : body;
    const rows = isRecord(data) ? data.data : data;
    if (!Array.isArray(rows) || !rows.every(isRecord)) {
      throw new Error(`Format respons MAGMA tidak valid untuk ${path}`);
    }
    return rows;
  }

  return {
    fetchVolcanoList: () => list("/api/v2/volcano/list"),
    fetchVarAll: () => list("/api/v2/volcano/var"),
    fetchVenPage1: () => list("/api/v2/volcano/ven", { page: 1 }),
    fetchVonaPage1: () => list("/api/v2/volcano/vona", { page: 1 }),
    fetchGroundMovement: () => list("/api/v2/ground-movement"),
    fetchEarthquake: () => list("/api/v2/earthquake-tsunami"),
  };
}
