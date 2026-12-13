import {
  bearingDeg,
  compassName,
  haversineKm,
  inArc,
  OFFICIAL_ATTRIBUTION,
} from "@vulkas/shared";
import {
  ExternalLink,
  FileText,
  Loader2,
  MapPin,
  Navigation,
  X,
} from "lucide-react";
import { memo, useMemo, useState } from "react";
import { VolcanoLevelBadge, type VolcanoLevel } from "@/components/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui";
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
  const [recSourceOpen, setRecSourceOpen] = useState(false);
  const [geohazardSource, setGeohazardSource] = useState<{
    sectionKey: "volcano" | "ground_movement" | "earthquake" | "tsunami";
    quotedFields: string[];
    title: string;
    badge?: string;
    layerName: string;
    verbatim: string;
  } | null>(null);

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
        linkClass: "decoration-accent hover:text-accent",
        prefix: "Di dalam ",
        linkLabel: `radius larangan utama (${fmtRadius(geo.mainRadius)})`,
        suffix: ` rekomendasi resmi PVMBG. Jarak terukur ${fmtKmId(geo.distanceKm)} km dari kawah.`,
      };
    }
    if (geo.matchingSectors.length > 0) {
      const top = geo.matchingSectors.reduce((a, b) =>
        b.radius_km > a.radius_km ? b : a,
      );
      const dirs = top.directions?.join(", ") || geo.direction;
      return {
        tone: "border-l-alert bg-alert text-ink",
        linkClass: "decoration-ink hover:opacity-80",
        prefix: "Di dalam ",
        linkLabel: `sektor bahaya arah ${dirs} (${fmtRadius(top.radius_km)})`,
        suffix: ` rekomendasi resmi PVMBG. Jarak terukur ${fmtKmId(geo.distanceKm)} km dari kawah.`,
      };
    }
    if (geo.hasAnyZone) {
      const refText =
        geo.mainRadius !== null
          ? `radius utama ${fmtRadius(geo.mainRadius)} dan sektor rekomendasi tertulis`
          : "sektor rekomendasi tertulis";
      return {
        tone: "border-l-safe bg-safe text-white",
        linkClass: "decoration-accent hover:text-accent",
        prefix: `Berada ${fmtKmId(geo.distanceKm)} km dari kawah (di luar `,
        linkLabel: refText,
        suffix: " saat ini). Tetap patuhi arahan resmi PVMBG & BPBD setempat.",
      };
    }
    return {
      tone: "border-l-accent bg-ink text-white",
      linkClass: "decoration-accent hover:text-accent",
      prefix: `Jarak terukur ${fmtKmId(geo.distanceKm)} km ke arah ${geo.direction} dari kawah. Belum ada radius/sektor numerik pada `,
      linkLabel: "rekomendasi tertulis resmi",
      suffix: ".",
    };
  }, [geo]);

  const activeLevel: VolcanoLevel =
    volcano.level === 4
      ? 4
      : volcano.level === 3
        ? 3
        : volcano.level === 2
          ? 2
          : 1;
  const recText = detail?.rekomendasi?.text?.trim() || null;
  const recDate = detail?.rekomendasi?.report_date ?? null;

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

      {/* Perbandingan Faktual Terhadap Radius & Sektor Rekomendasi (kutipan bergaris bawah bisa diklik untuk melihat laporan asli MAGMA) */}
      <div
        className={cn(
          "rounded-[18px] border-l-4 px-3.5 py-2.5 text-xs font-semibold leading-relaxed",
          comparison.tone,
        )}
      >
        {comparison.prefix}
        <button
          type="button"
          onClick={() => setRecSourceOpen(true)}
          className={cn(
            "inline cursor-pointer text-left font-extrabold underline decoration-2 underline-offset-4 transition-colors",
            comparison.linkClass,
          )}
        >
          {comparison.linkLabel}
        </button>
        {comparison.suffix}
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
              {wilayah && (
                <div className="flex justify-between gap-2">
                  <dt className="font-medium text-[#6E6B85]">Wilayah</dt>
                  <dd className="text-right font-extrabold text-ink">
                    {wilayah}
                  </dd>
                </div>
              )}

              {loc.volcano && (
                <div className="border-t border-[#E2E0EC] pt-2 first:border-t-0 first:pt-0">
                  <dt className="font-medium text-[#6E6B85]">KRB Gunung Api</dt>
                  <dd className="mt-0.5 font-bold text-ink">
                    <button
                      type="button"
                      onClick={() =>
                        setGeohazardSource({
                          sectionKey: "volcano",
                          quotedFields: [
                            "data.volcano.namobj",
                            ...(loc.volcano?.indga != null
                              ? ["data.volcano.indga"]
                              : []),
                            ...(loc.volcano?.remark
                              ? ["data.volcano.remark"]
                              : []),
                          ],
                          title: `${loc.volcano?.namobj ?? "Gunung Api"}${loc.volcano?.indga != null ? ` (KRB ${loc.volcano.indga})` : ""}`,
                          badge:
                            loc.volcano?.indga != null
                              ? `KRB ${loc.volcano.indga}`
                              : undefined,
                          layerName:
                            "Peta Kawasan Rawan Bencana (KRB) Gunung Api — MAGMA Indonesia, PVMBG",
                          verbatim:
                            loc.volcano?.remark?.trim() ||
                            `${loc.volcano?.namobj ?? "Gunung Api"}${loc.volcano?.indga != null ? ` (KRB ${loc.volcano.indga})` : ""}`,
                        })
                      }
                      className="cursor-pointer text-left transition-colors hover:text-primary"
                    >
                      <span className="underline decoration-primary/60 decoration-dotted underline-offset-4">
                        {loc.volcano.namobj ?? "Gunung Api"}
                      </span>
                      {loc.volcano.indga != null && (
                        <>
                          {" "}
                          <span className="inline-flex rounded-full bg-destructive px-2 py-0.5 text-[10px] font-extrabold text-white">
                            KRB {loc.volcano.indga}
                          </span>
                        </>
                      )}
                      {loc.volcano.remark && (
                        <span className="mt-0.5 block font-normal text-[#6E6B85] underline decoration-[#6E6B85]/50 decoration-dotted underline-offset-4">
                          {loc.volcano.remark}
                        </span>
                      )}
                    </button>
                  </dd>
                </div>
              )}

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

              {loc.ground_movement?.unsur && (
                <div className="border-t border-[#E2E0EC] pt-2">
                  <dt className="font-medium text-[#6E6B85]">
                    Kerentanan Gerakan Tanah
                  </dt>
                  <dd className="mt-0.5 font-bold text-ink">
                    <button
                      type="button"
                      onClick={() =>
                        setGeohazardSource({
                          sectionKey: "ground_movement",
                          quotedFields: [
                            "data.ground_movement.unsur",
                            ...(loc.ground_movement?.keterangan
                              ? ["data.ground_movement.keterangan"]
                              : []),
                          ],
                          title: `Kerentanan Gerakan Tanah: ${loc.ground_movement?.unsur}`,
                          badge: loc.ground_movement?.unsur ?? undefined,
                          layerName:
                            "Peta Zona Kerentanan Gerakan Tanah — MAGMA Indonesia, PVMBG",
                          verbatim:
                            loc.ground_movement?.keterangan?.trim() ||
                            `Unsur: ${loc.ground_movement?.unsur}`,
                        })
                      }
                      className="cursor-pointer text-left underline decoration-primary/60 decoration-dotted underline-offset-4 transition-colors hover:text-primary"
                    >
                      {loc.ground_movement.unsur}
                    </button>
                  </dd>
                </div>
              )}

              {loc.earthquake?.kelas && (
                <div className="border-t border-[#E2E0EC] pt-2">
                  <dt className="font-medium text-[#6E6B85]">KRB Gempa Bumi</dt>
                  <dd className="mt-0.5 font-bold text-ink">
                    <button
                      type="button"
                      onClick={() =>
                        setGeohazardSource({
                          sectionKey: "earthquake",
                          quotedFields: [
                            "data.earthquake.kelas",
                            ...(loc.earthquake?.namobj
                              ? ["data.earthquake.namobj"]
                              : []),
                          ],
                          title: loc.earthquake?.kelas ?? "KRB Gempa Bumi",
                          layerName:
                            "Peta Kawasan Rawan Bencana (KRB) Gempabumi — MAGMA Indonesia, PVMBG",
                          verbatim:
                            loc.earthquake?.namobj?.trim() ||
                            loc.earthquake?.kelas ||
                            "",
                        })
                      }
                      className="cursor-pointer text-left underline decoration-primary/60 decoration-dotted underline-offset-4 transition-colors hover:text-primary"
                    >
                      {loc.earthquake.kelas}
                    </button>
                  </dd>
                </div>
              )}

              {(loc.tsunami?.kelas || loc.tsunami?.namobj) && (
                <div className="border-t border-[#E2E0EC] pt-2">
                  <dt className="font-medium text-[#6E6B85]">Tsunami</dt>
                  <dd className="mt-0.5 font-bold text-ink">
                    <button
                      type="button"
                      onClick={() =>
                        setGeohazardSource({
                          sectionKey: "tsunami",
                          quotedFields: [
                            ...(loc.tsunami?.kelas
                              ? ["data.tsunami.kelas"]
                              : []),
                            ...(loc.tsunami?.namobj
                              ? ["data.tsunami.namobj"]
                              : []),
                            ...(loc.tsunami?.keterangan
                              ? ["data.tsunami.keterangan"]
                              : []),
                          ],
                          title:
                            loc.tsunami?.kelas ||
                            loc.tsunami?.namobj ||
                            "KRB Tsunami",
                          layerName:
                            "Peta Kawasan Rawan Bencana (KRB) Tsunami — MAGMA Indonesia, PVMBG",
                          verbatim:
                            loc.tsunami?.keterangan?.trim() ||
                            loc.tsunami?.namobj?.trim() ||
                            loc.tsunami?.kelas ||
                            "",
                        })
                      }
                      className="cursor-pointer text-left underline decoration-primary/60 decoration-dotted underline-offset-4 transition-colors hover:text-primary"
                    >
                      {loc.tsunami?.kelas || loc.tsunami?.namobj}
                    </button>
                  </dd>
                </div>
              )}

              <p className="border-t border-[#E2E0EC] pt-2 text-[10px] font-medium text-[#6E6B85]">
                Sumber: {OFFICIAL_ATTRIBUTION.provider}
                {point.meta?.mode ? ` · ${point.meta.mode}` : ""}
              </p>
            </dl>
          </CardContent>
        </Card>
      ) : null}
      {/* Modal Sumber Laporan Rekomendasi Resmi MAGMA */}
      <Dialog open={recSourceOpen} onOpenChange={setRecSourceOpen}>
        <DialogContent className="theme-3d-navy max-h-[82dvh] w-[calc(100vw-24px)] max-w-[520px] overflow-y-auto rounded-[24px] border border-white/20 bg-ink text-white shadow-floating">
          <DialogHeader>
            <div className="flex flex-wrap items-center gap-2">
              <VolcanoLevelBadge level={activeLevel} />
              {recDate && (
                <Badge
                  variant="outline"
                  className="border-white/25 text-white tabular-nums"
                >
                  Laporan {recDate.slice(0, 10)}
                </Badge>
              )}
            </div>
            <DialogTitle className="mt-1 flex items-center gap-2 text-base font-extrabold text-white">
              <FileText className="size-4 text-accent" aria-hidden="true" />
              <span>Sumber Rekomendasi Resmi — G. {volcano.name}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Kutipan teks rekomendasi resmi dari laporan aktivitas gunung api
              (VAR) MAGMA Indonesia, PVMBG yang menjadi dasar perhitungan radius
              &amp; sektor pada Inspektor Titik.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs leading-relaxed">
            {recText ? (
              <div className="rounded-2xl border border-white/15 bg-card p-3.5 whitespace-pre-line text-white/95">
                {recText}
              </div>
            ) : (
              <p className="rounded-2xl border border-white/15 bg-card p-3.5 text-muted-foreground">
                Teks rekomendasi lengkap belum tersedia di cache saat ini.
                Periksa langsung kanal resmi MAGMA Indonesia, PVMBG.
              </p>
            )}

            <div className="rounded-2xl border border-white/15 bg-card/70 px-3.5 py-2.5 text-[11px] text-white/80">
              <p className="font-bold text-white">
                Sumber: {OFFICIAL_ATTRIBUTION.provider}
                {recDate ? ` · Laporan ${recDate.slice(0, 10)}` : ""}
              </p>
              <p className="mt-0.5 text-muted-foreground">
                {OFFICIAL_ATTRIBUTION.disclaimer}
              </p>
            </div>
          </div>

          <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
            <a
              href="https://magma.esdm.go.id/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-accent hover:underline"
            >
              <span>Buka MAGMA ESDM</span>
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
            <Button
              type="button"
              size="sm"
              variant="accent"
              onClick={() => setRecSourceOpen(false)}
            >
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Sumber Data Geospasial Resmi MAGMA (KRB Gunung Api, Gerakan Tanah, Gempa Bumi, Tsunami) */}
      <Dialog
        open={geohazardSource !== null}
        onOpenChange={(open) => {
          if (!open) setGeohazardSource(null);
        }}
      >
        <DialogContent className="theme-3d-navy max-h-[82dvh] w-[calc(100vw-24px)] max-w-[520px] overflow-y-auto rounded-[24px] border border-white/20 bg-ink text-white shadow-floating">
          {geohazardSource && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  {geohazardSource.badge && (
                    <Badge variant="accent">{geohazardSource.badge}</Badge>
                  )}
                  <Badge
                    variant="outline"
                    className="border-white/25 text-white tabular-nums"
                  >
                    {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
                  </Badge>
                </div>
                <DialogTitle className="mt-1 flex items-center gap-2 text-base font-extrabold text-white">
                  <FileText
                    className="size-4 shrink-0 text-accent"
                    aria-hidden="true"
                  />
                  <span>{geohazardSource.title}</span>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {geohazardSource.layerName}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 text-xs leading-relaxed">
                {/* 1) Penjelasan Resmi dari Bagian yang Diklik */}
                <div className="space-y-1 rounded-2xl border border-accent/50 bg-accent/10 p-3.5">
                  <p className="text-[11px] font-extrabold text-accent">
                    Keterangan Resmi pada Bagian Ini
                  </p>
                  <p className="whitespace-pre-line text-white/95">
                    {geohazardSource.verbatim}
                  </p>
                </div>

                {/* 2) Ringkasan Lengkap Data Resmi PVMBG pada Titik Ini (bahasa manusia, bukan JSON) */}
                {loc && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-extrabold text-white/85">
                      Seluruh Data Geospasial Resmi pada Titik Ini
                    </p>
                    <div className="max-h-60 space-y-2 overflow-y-auto overscroll-contain pr-0.5">
                      {wilayah && (
                        <div className="rounded-xl border border-white/10 bg-card/70 px-3 py-2">
                          <p className="text-[10px] font-bold text-white/60">
                            Wilayah Administratif
                          </p>
                          <p className="font-bold text-white">{wilayah}</p>
                        </div>
                      )}

                      {loc.volcano && (
                        <div
                          className={cn(
                            "rounded-xl border px-3 py-2",
                            geohazardSource.sectionKey === "volcano"
                              ? "border-accent bg-accent/15 text-white"
                              : "border-white/10 bg-card/70 text-white/85",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[10px] font-bold text-white/70">
                              KRB Gunung Api
                            </p>
                            {geohazardSource.sectionKey === "volcano" && (
                              <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-extrabold text-ink">
                                Dikutip di sini
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 font-bold text-white">
                            {loc.volcano.namobj ?? "Gunung Api"}
                            {loc.volcano.indga != null
                              ? ` — KRB ${loc.volcano.indga}`
                              : ""}
                          </p>
                          {loc.volcano.remark && (
                            <p className="mt-0.5 text-[11px] text-white/85">
                              {loc.volcano.remark}
                            </p>
                          )}
                        </div>
                      )}

                      {loc.volcano_advisory && (
                        <div className="rounded-xl border border-white/10 bg-card/70 px-3 py-2 text-white/85">
                          <p className="text-[10px] font-bold text-white/70">
                            Advisory Pemodelan Lahar (Provisional)
                          </p>
                          <p className="mt-0.5 text-[11px] text-white/90">
                            {loc.volcano_advisory.remark ||
                              loc.volcano_advisory.kelas ||
                              loc.volcano_advisory.namobj}
                          </p>
                        </div>
                      )}

                      {loc.ground_movement?.unsur && (
                        <div
                          className={cn(
                            "rounded-xl border px-3 py-2",
                            geohazardSource.sectionKey === "ground_movement"
                              ? "border-accent bg-accent/15 text-white"
                              : "border-white/10 bg-card/70 text-white/85",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[10px] font-bold text-white/70">
                              Zona Kerentanan Gerakan Tanah
                            </p>
                            {geohazardSource.sectionKey ===
                              "ground_movement" && (
                              <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-extrabold text-ink">
                                Dikutip di sini
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 font-bold text-white">
                            Tingkat {loc.ground_movement.unsur}
                          </p>
                          {loc.ground_movement.keterangan && (
                            <p className="mt-0.5 text-[11px] text-white/85">
                              {loc.ground_movement.keterangan}
                            </p>
                          )}
                        </div>
                      )}

                      {loc.earthquake?.kelas && (
                        <div
                          className={cn(
                            "rounded-xl border px-3 py-2",
                            geohazardSource.sectionKey === "earthquake"
                              ? "border-accent bg-accent/15 text-white"
                              : "border-white/10 bg-card/70 text-white/85",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[10px] font-bold text-white/70">
                              KRB Gempa Bumi
                            </p>
                            {geohazardSource.sectionKey === "earthquake" && (
                              <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-extrabold text-ink">
                                Dikutip di sini
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 font-bold text-white">
                            {loc.earthquake.kelas}
                          </p>
                          {loc.earthquake.namobj && (
                            <p className="mt-0.5 text-[11px] text-white/85">
                              {loc.earthquake.namobj}
                            </p>
                          )}
                        </div>
                      )}

                      {(loc.tsunami?.kelas || loc.tsunami?.namobj) && (
                        <div
                          className={cn(
                            "rounded-xl border px-3 py-2",
                            geohazardSource.sectionKey === "tsunami"
                              ? "border-accent bg-accent/15 text-white"
                              : "border-white/10 bg-card/70 text-white/85",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[10px] font-bold text-white/70">
                              KRB Tsunami
                            </p>
                            {geohazardSource.sectionKey === "tsunami" && (
                              <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-extrabold text-ink">
                                Dikutip di sini
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 font-bold text-white">
                            {loc.tsunami?.kelas || loc.tsunami?.namobj}
                          </p>
                          {loc.tsunami?.keterangan && (
                            <p className="mt-0.5 text-[11px] text-white/85">
                              {loc.tsunami.keterangan}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="rounded-2xl border border-white/15 bg-card/70 px-3.5 py-2.5 text-[11px] text-white/80">
                  <p className="font-bold text-white">
                    Sumber: {OFFICIAL_ATTRIBUTION.provider}
                    {point.meta?.mode ? ` · ${point.meta.mode}` : ""}
                  </p>
                  <p className="mt-0.5 text-muted-foreground">
                    {OFFICIAL_ATTRIBUTION.disclaimer}
                  </p>
                </div>
              </div>

              <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
                <a
                  href="https://magma.esdm.go.id/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-accent hover:underline"
                >
                  <span>Buka MAGMA ESDM</span>
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
                <Button
                  type="button"
                  size="sm"
                  variant="accent"
                  onClick={() => setGeohazardSource(null)}
                >
                  Tutup
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
});
