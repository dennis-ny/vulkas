import {
  bearingDeg,
  compassName,
  haversineKm,
  inArc,
  OFFICIAL_ATTRIBUTION,
} from "@vulkas/shared";
import { Loader2, MapPin, Navigation, X } from "lucide-react";
import { memo, useMemo } from "react";
import { Card, CardContent } from "@/components/ui";
import type {
  Volcano3dDetail,
  Volcano3dItem,
  Volcano3dLocationData,
  Volcano3dMeta,
} from "@/lib/volcano3d-api";
import { cn } from "@/lib/utils";
import type { InspectPinKind } from "./map3d-config";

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
        tone: "border-l-destructive bg-destructive text-white",
        text: `Di dalam radius larangan utama (${fmtRadius(geo.mainRadius)}) rekomendasi resmi PVMBG. Jarak terukur ${fmtKmId(geo.distanceKm)} km dari kawah.`,
      };
    }
    if (geo.matchingSectors.length > 0) {
      const top = geo.matchingSectors.reduce((a, b) =>
        b.radius_km > a.radius_km ? b : a,
      );
      const dirs = top.directions?.join(", ") || geo.direction;
      return {
        tone: "border-l-alert bg-alert text-ink",
        text: `Di dalam sektor bahaya arah ${dirs} (${fmtRadius(top.radius_km)}) rekomendasi resmi PVMBG. Jarak terukur ${fmtKmId(geo.distanceKm)} km dari kawah.`,
      };
    }
    if (geo.hasAnyZone) {
      const refText =
        geo.mainRadius !== null
          ? `radius utama ${fmtRadius(geo.mainRadius)} dan sektor`
          : "sektor";
      return {
        tone: "border-l-safe bg-safe text-white",
        text: `Berada ${fmtKmId(geo.distanceKm)} km dari kawah (di luar ${refText} rekomendasi tertulis saat ini). Tetap patuhi arahan resmi PVMBG & BPBD setempat.`,
      };
    }
    return {
      tone: "border-l-accent bg-ink text-white",
      text: `Jarak terukur ${fmtKmId(geo.distanceKm)} km ke arah ${geo.direction} dari kawah. Belum ada radius/sektor numerik pada rekomendasi tertulis.`,
    };
  }, [geo]);

  const loc = point.data;
  const wilayah = [loc?.kab_kota, loc?.provinsi].filter(Boolean).join(", ");

  return (
    <div id="inspector" aria-live="polite" className="space-y-3 text-white">
      {/* Header Sheet Inspektor (di atas latar Electric Blue #303CEC) */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            className={cn(
              "inline-flex size-9 shrink-0 items-center justify-center rounded-full shadow-sm",
              point.kind === "gps"
                ? "bg-accent text-ink"
                : "bg-ink text-accent",
            )}
          >
            {point.kind === "gps" ? (
              <Navigation className="size-4" aria-hidden="true" />
            ) : (
              <MapPin className="size-4" aria-hidden="true" />
            )}
          </span>
          <div>
            <h3 className="text-base font-extrabold leading-tight tracking-tight text-white">
              {point.kind === "gps" ? "Lokasi GPS Saya" : "Inspektor Titik"}
            </h3>
            <p className="mt-0.5 font-mono text-[11px] font-medium text-white/80">
              {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-label="Tutup inspektor titik"
          onClick={onClose}
          className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      {/* Kartu Hero Jarak Haversine & Arah dari Kawah (Midnight Navy #0F0B2C) */}
      <div className="rounded-[20px] bg-ink px-4 py-3">
        <p className="text-sm font-extrabold text-white">
          {fmtKmId(geo.distanceKm)} km{" "}
          <span className="font-bold text-accent">arah {geo.direction}</span>{" "}
          <span className="text-xs font-medium text-white/75">
            ({Math.round(geo.bearing)}° dari kawah G. {volcano.name})
          </span>
        </p>
      </div>

      {/* Perbandingan Faktual Terhadap Radius & Sektor Rekomendasi */}
      <div
        className={cn(
          "rounded-[18px] border-l-4 px-3.5 py-2.5 text-xs font-semibold leading-relaxed",
          comparison.tone,
        )}
      >
        {comparison.text}
      </div>

      {/* Profil Geohazard (/api/volcano3d/location) — Kartu Putih Kontras Tinggi */}
      {point.loading ? (
        <div className="flex items-center gap-2 rounded-[20px] bg-white px-4 py-3 text-xs font-semibold text-ink">
          <Loader2 className="size-4 animate-spin text-primary" />
          <span>Memeriksa profil kebencanaan MAGMA…</span>
        </div>
      ) : point.error ? (
        <p className="rounded-[20px] bg-white px-4 py-3 text-xs font-bold text-destructive">
          {point.error}
        </p>
      ) : loc ? (
        <Card className="rounded-[22px] border-none bg-white text-ink shadow-none">
          <CardContent className="p-4">
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="font-medium text-[#6E6B85]">Wilayah</dt>
                <dd className="text-right font-extrabold text-ink">
                  {wilayah || "—"}
                </dd>
              </div>

              <div className="border-t border-[#E2E0EC] pt-2">
                <dt className="font-medium text-[#6E6B85]">KRB Gunung Api</dt>
                <dd className="mt-0.5 font-bold text-ink">
                  {loc.volcano ? (
                    <>
                      {loc.volcano.namobj ?? "Gunung Api"}{" "}
                      {loc.volcano.indga != null && (
                        <span className="ml-1 inline-flex rounded-full bg-destructive px-2 py-0.5 text-[10px] font-extrabold text-white">
                          KRB {loc.volcano.indga}
                        </span>
                      )}
                      {loc.volcano.remark && (
                        <span className="mt-0.5 block font-normal text-[#6E6B85]">
                          {loc.volcano.remark}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="font-normal text-[#6E6B85]">
                      Di luar poligon KRB Gunung Api
                    </span>
                  )}
                </dd>
              </div>

              {loc.volcano_advisory && (
                <div className="border-t border-[#E2E0EC] pt-2">
                  <dt className="font-bold text-ink">
                    Advisory Pemodelan Lahar (Provisional)
                  </dt>
                  <dd className="mt-0.5 text-ink">
                    {loc.volcano_advisory.remark ||
                      loc.volcano_advisory.kelas ||
                      loc.volcano_advisory.namobj ||
                      "Terdapat catatan advisory lahar."}
                    <span className="mt-0.5 block text-[10px] italic text-[#6E6B85]">
                      Informasi pemodelan sementara (provisional), bukan level
                      KRB resmi.
                    </span>
                  </dd>
                </div>
              )}

              <div className="border-t border-[#E2E0EC] pt-2">
                <dt className="font-medium text-[#6E6B85]">
                  Kerentanan Gerakan Tanah
                </dt>
                <dd className="mt-0.5 font-bold text-ink">
                  {loc.ground_movement?.unsur || "—"}
                </dd>
              </div>

              <div className="border-t border-[#E2E0EC] pt-2">
                <dt className="font-medium text-[#6E6B85]">KRB Gempa Bumi</dt>
                <dd className="mt-0.5 font-bold text-ink">
                  {loc.earthquake?.kelas || "—"}
                </dd>
              </div>

              <div className="border-t border-[#E2E0EC] pt-2">
                <dt className="font-medium text-[#6E6B85]">Tsunami</dt>
                <dd className="mt-0.5 font-bold text-ink">
                  {loc.tsunami?.kelas ||
                    loc.tsunami?.namobj ||
                    "Tidak termasuk kawasan rawan tsunami"}
                </dd>
              </div>

              <p className="border-t border-[#E2E0EC] pt-2 text-[10px] font-medium text-[#6E6B85]">
                Sumber: {OFFICIAL_ATTRIBUTION.provider}
                {point.meta?.mode ? ` · ${point.meta.mode}` : ""}
              </p>
            </dl>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
});
