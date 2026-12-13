import { haversineKm } from "@vulkas/shared";
import { type ComponentProps, useEffect, useState } from "react";
import { formatDateId } from "@/lib/circle-api";
import { fetchVolcanoMapDetail, type VolcanoMapDetail } from "@/lib/radar-map-geo";
import { useCircleVolcanoCatalog } from "./useCircleVolcanoCatalog";
import { CircleMapCanvas } from "./CircleMapCanvas";

type Props = Omit<ComponentProps<typeof CircleMapCanvas>, "volcano"> & {
  showAllSummits?: boolean;
  contextVolcanoCode?: string | null;
  pointVolcanoCode?: string | null;
};

export function CirclePointPickerMap({
  showAllSummits = false,
  contextVolcanoCode,
  pointVolcanoCode,
  ...props
}: Props) {
  const [initialFocus] = useState(Boolean(contextVolcanoCode || props.pickedPoint));
  const { summits, catalogUpdatedAt } = useCircleVolcanoCatalog(
    showAllSummits || !(contextVolcanoCode || pointVolcanoCode),
  );
  const [viewport, setViewport] = useState<{ lat: number; lng: number; zoom: number }>();
  const [detail, setDetail] = useState<VolcanoMapDetail | null>(null);

  let nearbyCode: string | undefined;
  if (viewport && viewport.zoom >= 8) {
    let nearestDistance = 100;
    for (const summit of summits) {
      const distance = haversineKm([viewport.lng, viewport.lat], [summit.lng, summit.lat]);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearbyCode = summit.code;
      }
    }
  }

  const code = pointVolcanoCode ?? contextVolcanoCode ?? nearbyCode;
  useEffect(() => {
    if (!code) return;
    let active = true;
    void fetchVolcanoMapDetail(code).then((next) => {
      if (active) setDetail(next);
    });
    return () => {
      active = false;
    };
  }, [code]);

  const volcano = detail?.code === code ? detail : null;
  const updated = catalogUpdatedAt ?? volcano?.recommendation_date ?? volcano?.since_date;
  return (
    <CircleMapCanvas
      {...props}
      interactivePick
      catalogSummits={showAllSummits ? summits : undefined}
      fitOnLoad={!showAllSummits && initialFocus && (!contextVolcanoCode || Boolean(volcano))}
      onViewportChange={(lat, lng, zoom) => setViewport({ lat, lng, zoom })}
      volcano={volcano}
      magmaUpdatedLabel={updated ? `Diperbarui ${formatDateId(updated)}` : null}
    />
  );
}
