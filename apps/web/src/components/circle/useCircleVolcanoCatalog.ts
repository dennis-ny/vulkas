import { useEffect, useState } from "react";
import { fetchVolcano3dList, type Volcano3dItem } from "@/lib/volcano3d-api";

export function useCircleVolcanoCatalog(enabled = true) {
  const [summits, setSummits] = useState<Volcano3dItem[]>([]);
  const [catalogUpdatedAt, setCatalogUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void fetchVolcano3dList(controller.signal)
      .then(({ data, meta }) => {
        if (controller.signal.aborted) return;
        setSummits(data.filter(({ lat, lng }) => Number.isFinite(lat) && Number.isFinite(lng)));
        setCatalogUpdatedAt(meta?.fetched_at ?? null);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [enabled]);

  return { summits, catalogUpdatedAt };
}
