import {
  mapEarthquakeToRecommendation,
  mapGroundMovementToRecommendation,
  mapVarToRecommendation,
  mapVenToRecommendation,
} from "./mappers";
import type { RecommendationUpsertInput, SyncJobName } from "./storage";
import type { SyncDataProvider } from "./sync-worker";

// Snapshot hanya untuk antrean PIC. Jangan picu alarm atau ubah status gunung.
export async function readPicFallback(
  provider: SyncDataProvider,
  job: SyncJobName,
  at: Date,
): Promise<RecommendationUpsertInput[]> {
  switch (job) {
    case "var":
      return (await provider.fetchVarAll()).flatMap(
        (raw) => mapVarToRecommendation(raw, at)?.recommendation ?? [],
      );
    case "ven":
      return (await provider.fetchVenPage1()).flatMap(
        (raw) => mapVenToRecommendation(raw, at)?.recommendation ?? [],
      );
    case "ground_movement":
      return (await provider.fetchGroundMovement()).flatMap(
        (raw) => mapGroundMovementToRecommendation(raw, at) ?? [],
      );
    case "earthquake":
      return (await provider.fetchEarthquake()).flatMap(
        (raw) => mapEarthquakeToRecommendation(raw, at) ?? [],
      );
    default:
      return [];
  }
}
