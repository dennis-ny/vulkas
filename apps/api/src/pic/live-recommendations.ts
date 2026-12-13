// Baris lama tidak menyimpan asal data. Hanya tampilkan batch yang diterima
// langsung dari MAGMA sejak proses API ini dimulai.
export function createLiveRecommendationFilter() {
  const byId = new Map<string, number>();
  return {
    record(id: string, fetchedAt: Date) {
      byId.set(id, fetchedAt.getTime());
    },
    where() {
      if (!byId.size) return { AND: { id: { in: [] as string[] } } };
      const batches = new Map<number, string[]>();
      for (const [id, timestamp] of byId) {
        const ids = batches.get(timestamp) ?? [];
        ids.push(id);
        batches.set(timestamp, ids);
      }
      return {
        AND: {
          OR: Array.from(batches, ([timestamp, ids]) => ({
            id: { in: ids },
            fetchedAt: new Date(timestamp),
          })),
        },
      };
    },
  };
}

export const liveRecommendations = createLiveRecommendationFilter();
