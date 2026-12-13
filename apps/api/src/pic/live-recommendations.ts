// Pisahkan ID cadangan per sumber agar dapat ditarik saat API pulih.
import type { SyncJobName } from "../worker/storage";
export function createLiveRecommendationFilter() {
  const byId = new Map<string, number>();
  const fallback = new Map<SyncJobName, string[]>();
  return {
    setFallback(job: SyncJobName, ids: string[]) {
      if (ids.length) fallback.set(job, ids);
      else fallback.delete(job);
    },
    get usingSnapshot() {
      return fallback.size > 0;
    },
    record(id: string, fetchedAt: Date) {
      byId.set(id, fetchedAt.getTime());
    },
    where() {
      if (!byId.size && !fallback.size) return { AND: { id: { in: [] as string[] } } };
      const batches = new Map<number, string[]>();
      for (const [id, timestamp] of byId) {
        const ids = batches.get(timestamp) ?? [];
        ids.push(id);
        batches.set(timestamp, ids);
      }
      const OR: { id: { in: string[] }; fetchedAt?: Date }[] =
        Array.from(batches, ([timestamp, ids]) => ({
          id: { in: ids },
          fetchedAt: new Date(timestamp),
        }));
      for (const ids of fallback.values()) OR.push({ id: { in: ids } });
      return { AND: { OR } };
    },
  };
}

export const liveRecommendations = createLiveRecommendationFilter();
