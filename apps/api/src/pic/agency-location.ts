import type {
  Recommendation,
  Volcano,
  VolcanoRecommendation,
} from "@prisma/client";
import { indonesiaCoordSchema } from "@vulkas/shared";

type CatalogEntry = Pick<Volcano, "code" | "lat" | "lng"> & {
  recommendations: Pick<
    VolcanoRecommendation,
    "source" | "sourceRef" | "extracted" | "recommendation" | "extractionStatus"
  >[];
};

export function agencyLocation(
  report: Pick<
    Recommendation,
    | "category"
    | "volcanoCode"
    | "lat"
    | "lng"
    | "sourceRef"
    | "recommendationText"
  >,
  entry?: CatalogEntry,
) {
  const volcanic = report.category === "VAR" || report.category === "VEN";
  const volcano =
    volcanic && entry?.code === report.volcanoCode ? entry : undefined;
  const coords = (v: { lat: number | null; lng: number | null }) =>
    indonesiaCoordSchema.safeParse({ lat: v.lat, lng: v.lng }).data;
  const direct = coords(report);
  const point = direct ?? (volcano && coords(volcano));
  if (!point) return null;

  // A newer bulletin for the same volcano must not supply this task's radius.
  const match = volcano?.recommendations.find(
    (item) =>
      item.source === report.category &&
      item.sourceRef === report.sourceRef &&
      item.recommendation === report.recommendationText &&
      ["ok", "heuristic"].includes(item.extractionStatus),
  );
  const value = match?.extracted;
  const radius =
    value && typeof value === "object" && !Array.isArray(value)
      ? value.main_radius_km
      : null;
  return {
    ...point,
    volcanic,
    from_catalog: !direct,
    radius_km:
      typeof radius === "number" && Number.isFinite(radius) && radius > 0
        ? radius
        : null,
  };
}
