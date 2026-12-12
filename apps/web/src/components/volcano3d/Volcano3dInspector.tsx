import {
  bearingDeg,
  compassName,
  haversineKm,
  inArc,
  OFFICIAL_ATTRIBUTION,
} from "@vulkas/shared";
import { Loader2, MapPin, Navigation, X } from "lucide-react";
import { memo, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import type {
  Volcano3dDetail,
  Volcano3dItem,
  Volcano3dLocationData,
  Volcano3dMeta,
} from "@/lib/volcano3d-api";
import { cn } from "@/lib/utils";
import type { InspectPinKind } from "./map3d-engine";

export interface InspectedPointState {
  lat: number;
  lng: number;
  kind: InspectPinKind;
  loading: boolean;
  data: Volcano3dLocationData | null;
  meta: Volcano3dMeta | null;
  error: string | null;
}

export interface Volcano3dInspectorProps {
  volcano: Volcano3dItem;
  detail: Volcano3dDetail | null;
  point: InspectedPointState;
  onClose: () => void;
}

function fmtKmId(km: number): string {
  return km.toLocaleString("id-ID", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtRadius(r: number): string {
  return Number.isInteger(r)
    ? `${r} km`
    : `${r.toFixed(1).replace(".", ",")} km`;
}

export const Volcano3dInspector = memo(function Volcano3dInspector({
  volcano,
  detail,
  point,
  onClose,
}: Volcano3dInspectorProps) {
  const geo = useMemo(() => {
    const crater: [number, number] = [volcano.lng, volcano.lat];
    const target: [number, number] = [point.lng, point.lat];
    const distanceKm = haversineKm(crater, target);
    const bearing = bearingDeg(crater, target);
    const direction = compassName(bearing);

    const rek = detail?.rekomendasi;
    const mainRadius = rek?.main_radius_km ?? null;
    const insideMain = mainRadius !== null && distanceKm <= mainRadius;
    const matchingSectors = (rek?.zones ?? []).filter(
      (z) =>
        z.type === "sector" &&
        distanceKm <= z.radius_km &&
        Boolean(z.arcs?.some((a) => inArc(bearing, a))),
    );

    return {
      distanceKm,
      bearing,
      direction,
      mainRadius,
      insideMain,
      matchingSectors,
      hasAnyZone: Boolean(rek && rek.zones.length > 0),
    };
  }, [volcano, detail, point.lat, point.lng]);

  const comparison = useMemo(() => {
    if (geo.insideMain && geo.mainRadius !== null) {
      return {
        tone: "border-l-[#f65a4b] bg-[#f65a4b]/15 text-white",
        text: `Di dalam radius larangan utama (${fmtRadius(geo.mainRadius)}) rekomendasi resmi PVMBG. Jarak terukur ${fmtKmId(geo.distanceKm)} km dari kawah.`,
      };
    }
    if (geo.matchingSectors.length > 0) {
      const top = geo.matchingSectors.reduce((a, b) =>
        b.radius_km > a.radius_km ? b : a,
      );
      const dirs = top.directions?.join(", ") || geo.direction;
      return {
        tone: "border-l-[#f2994a] bg-[#f2994a]/15 text-white",
        text: `Di dalam sektor bahaya arah ${dirs} (${fmtRadius(top.radius_km)}) rekomendasi resmi PVMBG. Jarak terukur ${fmtKmId(geo.distanceKm)} km dari kawah.`,
      };
    }
    if (geo.hasAnyZone) {
      const refText =
        geo.mainRadius !== null
          ? `radius utama ${fmtRadius(geo.mainRadius)} dan sektor`
          : "sektor";
      return {
        tone: "border-l-[#3c8558] bg-[#3c8558]/15 text-[#e7ecf2]",
        text: `Berada ${fmtKmId(geo.distanceKm)} km dari kawah (di luar ${refText} rekomendasi tertulis saat ini). Tetap patuhi arahan resmi PVMBG & BPBD setempat.`,
      };
    }
    return {
      tone: "border-l-[#6e6b85] bg-[#18133d] text-[#b6b3cc]",
      text: `Jarak terukur ${fmtKmId(geo.distanceKm)} km ke arah ${geo.direction} dari kawah. Belum ada radius/sektor numerik pada rekomendasi tertulis.`,
    };
  }, [geo]);

  const loc = point.data;
  const wilayah = [loc?.kab_kota, loc?.provinsi].filter(Boolean).join(", ");

  return (
    <Card
      id="inspector"
      aria-live="polite"
      className="border border-[#303cec]/60 bg-[#0f0b2c] text-white"
    >
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex size-6 items-center justify-center rounded-full text-white",
                point.kind === "gps" ? "bg-[#be4bdb]" : "bg-[#303cec]",
              )}
            >
              {point.kind === "gps" ? (
                <Navigation className="size-3.5" aria-hidden="true" />
              ) : (
                <MapPin className="size-3.5" aria-hidden="true" />
              )}
            </span>
            <div>
              <CardTitle className="text-sm text-white">
                {point.kind === "gps" ? "Lokasi GPS Saya" : "Inspektor Titik"}
              </CardTitle>
              <p className="text-[11px] font-mono text-[#b6b3cc]">
                {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Tutup inspektor titik"
            onClick={onClose}
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full bg-[#18133d] text-[#b6b3cc] hover:bg-[#2a2456] hover:text-white"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </CardHeader>

      <CardContent className="space-y-2.5 pt-0 text-xs">
        {/* Jarak Haversine & Arah dari Kawah */}
        <div className="rounded-2xl bg-[#18133d] px-3 py-2">
          <p className="text-xs font-extrabold text-white">
            {fmtKmId(geo.distanceKm)} km{" "}
            <span className="font-semibold text-[#fed41e]">
              arah {geo.direction}
            </span>{" "}
            <span className="font-medium text-[#b6b3cc]">
              ({Math.round(geo.bearing)}° dari kawah G. {volcano.name})
            </span>
          </p>
        </div>

        {/* Perbandingan Faktual Terhadap Radius & Sektor Rekomendasi */}
        <div
          className={cn(
            "rounded-xl border-l-4 px-3 py-2 text-[11px] leading-relaxed",
            comparison.tone,
          )}
        >
          {comparison.text}
        </div>

        {/* Profil Geohazard (/api/volcano3d/location) */}
        {point.loading ? (
          <div className="flex items-center gap-2 py-2 text-[11px] text-[#b6b3cc]">
            <Loader2 className="size-3.5 animate-spin text-[#fed41e]" />
            <span>Memeriksa profil kebencanaan MAGMA…</span>
          </div>
        ) : point.error ? (
          <p className="rounded-xl border border-[#f2994a]/40 bg-[#f2994a]/15 px-3 py-2 text-[11px] text-[#fed41e]">
            {point.error}
          </p>
        ) : loc ? (
          <dl className="space-y-1.5 rounded-2xl bg-[#18133d] p-3 text-[11px]">
            <div className="flex justify-between gap-2">
              <dt className="text-[#b6b3cc]">Wilayah</dt>
              <dd className="text-right font-bold text-white">
                {wilayah || "—"}
              </dd>
            </div>

            <div className="border-t border-[#2a2456] pt-1.5">
              <dt className="text-[#b6b3cc]">KRB Gunung Api</dt>
              <dd className="mt-0.5 font-semibold text-white">
                {loc.volcano ? (
                  <>
                    {loc.volcano.namobj ?? "Gunung Api"}{" "}
                    {loc.volcano.indga != null && (
                      <span className="ml-1 rounded-full bg-[#f65a4b]/25 px-2 py-0.5 text-[10px] font-extrabold text-[#f65a4b]">
                        KRB {loc.volcano.indga}
                      </span>
                    )}
                    {loc.volcano.remark && (
                      <span className="mt-0.5 block font-normal text-[#b6b3cc]">
                        {loc.volcano.remark}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="font-normal text-[#b6b3cc]">
                    Di luar poligon KRB Gunung Api
                  </span>
                )}
              </dd>
            </div>

            {loc.volcano_advisory && (
              <div className="border-t border-[#2a2456] pt-1.5">
                <dt className="text-[#fed41e]">
                  Advisory Pemodelan Lahar (Provisional)
                </dt>
                <dd className="mt-0.5 text-[#e7ecf2]">
                  {loc.volcano_advisory.remark ||
                    loc.volcano_advisory.kelas ||
                    loc.volcano_advisory.namobj ||
                    "Terdapat catatan advisory lahar."}
                  <span className="mt-0.5 block text-[10px] italic text-[#b6b3cc]">
                    Informasi pemodelan sementara (provisional), bukan level KRB
                    resmi.
                  </span>
                </dd>
              </div>
            )}

            <div className="border-t border-[#2a2456] pt-1.5">
              <dt className="text-[#b6b3cc]">Kerentanan Gerakan Tanah</dt>
              <dd className="mt-0.5 font-semibold text-white">
                {loc.ground_movement?.unsur || "—"}
              </dd>
            </div>

            <div className="border-t border-[#2a2456] pt-1.5">
              <dt className="text-[#b6b3cc]">KRB Gempa Bumi</dt>
              <dd className="mt-0.5 font-semibold text-white">
                {loc.earthquake?.kelas || "—"}
              </dd>
            </div>

            <div className="border-t border-[#2a2456] pt-1.5">
              <dt className="text-[#b6b3cc]">Tsunami</dt>
              <dd className="mt-0.5 font-semibold text-white">
                {loc.tsunami?.kelas ||
                  loc.tsunami?.namobj ||
                  "Tidak termasuk kawasan rawan tsunami"}
              </dd>
            </div>

            <p className="border-t border-[#2a2456] pt-1.5 text-[10px] text-[#b6b3cc]">
              Sumber: {OFFICIAL_ATTRIBUTION.provider}
              {point.meta?.mode ? ` · ${point.meta.mode}` : ""}
            </p>
          </dl>
        ) : null}
      </CardContent>
    </Card>
  );
});
