import {
  VULNERABILITY_COLOR_MAP,
  type OperatorRadarPinDto,
  type OperatorVolcanoRadarResponse,
  type VolcanoSelectorOption,
} from "@/lib/operator-radar";
import {
  classifyCitizenCompliance,
  COMPLIANCE_LABELS,
  getNearbyVillagesForVolcano,
  summarizeCitizenCompliance,
  type NearbyVillageInfo,
} from "@/lib/operator-villages";
import {
  buildPrimaryRadiusGeoJson,
  buildSectorZonesGeoJson,
  type VolcanoExtractedZone,
} from "@/lib/radar-map-geo";
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Globe2,
  Home,
  Lock,
  MapPinOff,
  Minus,
  Plus,
} from "lucide-react";
import type * as maplibregl from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";

export interface OperatorRadarMapProps {
  radarData: OperatorVolcanoRadarResponse | null;
  volcanoOptions?: readonly VolcanoSelectorOption[];
  onSelectVolcano?: (code: string) => void;
  pins: readonly OperatorRadarPinDto[];
  selectedPinTag: string | null;
  onSelectPin: (publicTag: string) => void;
  /** Pin yang sedang disorot saat hover di daftar prioritas desktop. */
  hoveredPinTag?: string | null;
  /** Mode peta layar penuh untuk viewport mobile (< 768 px). */
  fullScreen?: boolean;
  /** Mode mengisi seluruh tinggi container induk untuk layout desktop baru. */
  fillParent?: boolean;
  /** Sembunyikan overlay desktop (legenda & toggle pojok) karena mobile memakai kontrol di atas bottom sheet. */
  hideInlineOverlays?: boolean;
  /** Counter pemicu untuk memusatkan ulang kamera peta ke puncak gunung terpilih. */
  recenterTrigger?: number;
}

const DEFAULT_CENTER: [number, number] = [112.922, -8.108]; // G. Semeru

function createOsmStyle(): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      osm: {
        type: "raster",
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize: 256,
        attribution: "© OpenStreetMap contributors",
      },
    },
    layers: [
      {
        id: "osm-tiles",
        type: "raster",
        source: "osm",
        minzoom: 0,
        maxzoom: 19,
      },
    ],
  };
}

const SUMMIT_PIN_CLASS =
  "flex items-center justify-center rounded-full border-2 border-white bg-[#0F0B2C] font-bold text-[#FED41E] shadow-lg";

function createSummitMarkerElement(
  name: string,
  statusLabel: string,
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "flex flex-col items-center pointer-events-none select-none";

  const pill = document.createElement("div");
  pill.className =
    "mb-1 whitespace-nowrap rounded-full border border-[#0F0B2C]/20 bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#0F0B2C] shadow-md";
  pill.textContent = `G. ${name} • ${statusLabel}`;

  const pin = document.createElement("div");
  pin.className =
    `${SUMMIT_PIN_CLASS} size-7 text-[12px]`;
  pin.textContent = "▲";

  wrap.appendChild(pill);
  wrap.appendChild(pin);
  return wrap;
}

function addVillageLabelIcon(
  map: maplibregl.Map,
  v: NearbyVillageInfo,
): string {
  const distText = `${v.distanceKm.toFixed(1).replace(".", ",")} km`;
  const text = `${v.name} · ${distText}`;
  const exposure = v.insidePrimary
    ? "primary"
    : v.inSector
      ? "sector"
      : "outside";
  const id = `village:${exposure}:${text}`;
  if (map.hasImage(id)) return id;

  const ratio = Math.min(3, Math.ceil(window.devicePixelRatio || 1));
  const font =
    '700 11px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const measureCanvas = document.createElement("canvas");
  const mCtx = measureCanvas.getContext("2d");
  const textW = mCtx
    ? (() => {
        mCtx.font = font;
        return Math.ceil(mCtx.measureText(text).width);
      })()
    : text.length * 6;

  const boxW = textW + 16;
  const boxH = 20;
  const width = boxW + 6;
  const height = boxH + 10;

  const canvas = document.createElement("canvas");
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext("2d");
  if (!ctx) return id;

  const borderColor =
    exposure === "primary"
      ? "#F65A4B"
      : exposure === "sector"
        ? "#F2994A"
        : "#0F0B2C";

  ctx.scale(ratio, ratio);
  ctx.shadowColor = "rgba(15,11,44,0.22)";
  ctx.shadowBlur = 4;
  ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
  ctx.beginPath();
  ctx.roundRect(3, 2, boxW, boxH, 999);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Titik kecil di bawah pil sebagai jangkar desa
  ctx.beginPath();
  ctx.arc(width / 2, height - 3, 3, 0, Math.PI * 2);
  ctx.fillStyle = borderColor;
  ctx.fill();

  ctx.font = font;
  ctx.fillStyle = "#0F0B2C";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, width / 2, 2 + boxH / 2 + 0.5);

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  map.addImage(id, imgData, { pixelRatio: ratio });
  return id;
}

function createCitizenPinElement(
  pin: OperatorRadarPinDto,
  selected: boolean,
  onClick: () => void,
): HTMLElement {
  const color = VULNERABILITY_COLOR_MAP[pin.vulnerability].color;
  const bucket = pin.emergency.effective_bucket;
  const compliance = classifyCitizenCompliance(pin);
  const isPulsing = bucket === "need_help_active";
  const isStayingInZone = compliance === "staying_in_zone";
  const isMoving = bucket === "moving_or_evacuating";
  const isSafe = bucket === "safe_or_exited";
  const isStaleOrUnresponsive =
    pin.freshness === "stale" || bucket === "unresponsive";

  const complianceNote =
    compliance === "staying_in_zone"
      ? ` · ${COMPLIANCE_LABELS.staying_in_zone}`
      : compliance === "evacuating_out"
        ? ` · ${COMPLIANCE_LABELS.evacuating_out}`
        : "";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.title = `Warga #${pin.public_tag} (${VULNERABILITY_COLOR_MAP[pin.vulnerability].label})${complianceNote}`;
  btn.ariaLabel = btn.title;
  btn.className = `relative flex size-8 cursor-pointer items-center justify-center focus:outline-none ${
    isStaleOrUnresponsive ? "opacity-45" : "opacity-100"
  }`;
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });

  // Lingkaran berdenyut untuk Butuh Bantuan (Aktif & Diam)
  if (isPulsing) {
    const pulse = document.createElement("span");
    pulse.className = "absolute inline-flex size-8 animate-ping rounded-full";
    pulse.style.backgroundColor = `${color}66`;
    btn.appendChild(pulse);
  }

  // Ring terpilih
  if (selected) {
    const ring = document.createElement("span");
    ring.className =
      "absolute inline-flex size-7 rounded-full border-[2.5px] border-[#0F0B2C] bg-white/40";
    btn.appendChild(ring);
  }

  // Titik utama dengan warna kategori kerentanan
  const dot = document.createElement("span");
  dot.className = `relative inline-flex size-4 rounded-full shadow-md ${
    isStaleOrUnresponsive
      ? "border-2 border-dashed border-[#0F0B2C]"
      : "border-2 border-white"
  }`;
  dot.style.backgroundColor = color;
  btn.appendChild(dot);

  // Indikator kepatuhan operasional: diam di zona larangan (!) vs bergerak keluar/aman (↗ / ✓)
  if (isMoving) {
    const arrow = document.createElement("span");
    arrow.className =
      "absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full border border-white bg-[#0F0B2C] text-[9px] font-extrabold text-[#FED41E] shadow";
    arrow.textContent = "↗";
    btn.appendChild(arrow);
  } else if (isSafe) {
    const check = document.createElement("span");
    check.className =
      "absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full border border-white bg-[#3C8558] text-[9px] font-extrabold text-white shadow";
    check.textContent = "✓";
    btn.appendChild(check);
  } else if (isStayingInZone) {
    const stay = document.createElement("span");
    stay.className =
      "absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full border border-white bg-[#F65A4B] text-[9px] font-extrabold text-white shadow";
    stay.textContent = "!";
    btn.appendChild(stay);
  }

  return btn;
}

/**
 * Peta MapLibre 2D Radar Evakuasi Operator (R-01 & R-02):
 * - Poligon radius larangan (#F65A4B) & sektor bahaya (#F2994A)
 * - Pin warga 4 warna (Umum #303CEC, Lansia #F65A4B, Disabilitas #F2994A, Ibu Hamil #8B5CF6)
 * - Penanda pulse, panah gerak, sinyal lama meredup, & centang hijau
 * - Kartu Mode Privasi Lokasi Aktif pada Level I–II tanpa darurat/drill
 */
export function OperatorRadarMap({
  radarData,
  volcanoOptions,
  onSelectVolcano,
  pins,
  selectedPinTag,
  onSelectPin,
  hoveredPinTag = null,
  fullScreen = false,
  fillParent = false,
  hideInlineOverlays = false,
  recenterTrigger = 0,
}: OperatorRadarMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapLoadedRef = useRef(false);
  const summitMarkerRef = useRef<maplibregl.Marker | null>(null);
  const pinMarkersRef = useRef<maplibregl.Marker[]>([]);
  const lastVolcanoCodeRef = useRef<string | null>(null);

  const [mapError, setMapError] = useState(false);
  const [showVillages, setShowVillages] = useState(true);
  const [legendOpen, setLegendOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setLegendOpen(window.innerWidth >= 1600);
  }, []);

  const volcano = radarData?.volcano ?? null;
  const privacyLocked = radarData?.privacy_locked ?? false;

  const catalogSummits = useMemo(
    () => volcanoOptions?.filter(({ lat, lng }) => Number.isFinite(lat) && Number.isFinite(lng)),
    [volcanoOptions],
  );
  const selectedVolcanoCode = volcano?.code;

  async function showAllVolcanoes() {
    const map = mapRef.current;
    if (!map || !catalogSummits?.length) return;
    const { LngLatBounds } = await import("maplibre-gl");
    if (map !== mapRef.current) return;
    const bounds = new LngLatBounds();
    for (const summit of catalogSummits) bounds.extend([summit.lng, summit.lat]);
    map.fitBounds(bounds, {
      padding: fullScreen
        ? { top: 132, bottom: 240, left: 32, right: 32 }
        : 48,
      maxZoom: 11,
      duration: 450,
    });
  }

  const nearbyVillages = useMemo(
    () => getNearbyVillagesForVolcano(volcano),
    [volcano],
  );
  const complianceSummary = useMemo(
    () => summarizeCitizenCompliance(pins),
    [pins],
  );

  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;

    import("maplibre-gl")
      .then((ml) => {
        if (cancelled || !containerRef.current) return;
        ml.setWorkerUrl(maplibreWorkerUrl);

        const initialCenter: [number, number] = volcano
          ? [volcano.lng, volcano.lat]
          : DEFAULT_CENTER;

        const map = new ml.Map({
          container: containerRef.current,
          style: createOsmStyle(),
          center: initialCenter,
          zoom: 11,
          attributionControl: false,
        });

        map.on("load", () => {
          if (cancelled) return;
          mapLoadedRef.current = true;

          map.addSource("operator-sector-zones", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          map.addLayer({
            id: "operator-sector-zones-fill",
            type: "fill",
            source: "operator-sector-zones",
            paint: {
              "fill-color": "#F2994A",
              "fill-opacity": 0.22,
            },
          });
          map.addLayer({
            id: "operator-sector-zones-line",
            type: "line",
            source: "operator-sector-zones",
            paint: {
              "line-color": "#F2994A",
              "line-width": 2,
              "line-dasharray": [3, 2],
            },
          });

          map.addSource("operator-primary-radius", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          map.addLayer({
            id: "operator-primary-radius-fill",
            type: "fill",
            source: "operator-primary-radius",
            paint: {
              "fill-color": "#F65A4B",
              "fill-opacity": 0.16,
            },
          });
          map.addLayer({
            id: "operator-primary-radius-line",
            type: "line",
            source: "operator-primary-radius",
            paint: {
              "line-color": "#F65A4B",
              "line-width": 2.5,
            },
          });

          // Layer symbol GPU desa terdekat (tanpa DOM Marker HTML)
          map.addSource("operator-villages", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          map.addLayer({
            id: "operator-villages-labels",
            type: "symbol",
            source: "operator-villages",
            layout: {
              "icon-image": ["get", "icon"],
              "icon-anchor": "bottom",
              "icon-allow-overlap": false,
              "icon-padding": 4,
            },
          });
        });

        map.on("error", () => {
          // Abaikan kegagalan tile OSM sementara
        });

        mapRef.current = map;
      })
      .catch(() => {
        if (!cancelled) setMapError(true);
      });

    return () => {
      cancelled = true;
      summitMarkerRef.current?.remove();
      summitMarkerRef.current = null;
      for (const m of pinMarkersRef.current) m.remove();
      pinMarkersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
      mapLoadedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!catalogSummits?.length || !onSelectVolcano) return;
    let cancelled = false;
    const markers: maplibregl.Marker[] = [];
    void import("maplibre-gl").then((ml) => {
      const map = mapRef.current;
      if (!map || cancelled) return;

      for (const summit of catalogSummits) {
        if (summit.code === selectedVolcanoCode) continue;
        const button = document.createElement("button");
        button.type = "button";
        button.className = `${SUMMIT_PIN_CLASS} size-5 cursor-pointer text-[9px] hover:size-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`;
        button.title = `G. ${summit.name} · ${summit.official_status_label}`;
        button.setAttribute("aria-label", `Pilih G. ${summit.name}`);
        button.textContent = "▲";
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          onSelectVolcano(summit.code);
        });
        markers.push(new ml.Marker({ element: button, anchor: "center" })
          .setLngLat([summit.lng, summit.lat])
          .addTo(map));
      }
    });
    return () => {
      cancelled = true;
      for (const marker of markers) marker.remove();
    };
  }, [catalogSummits, selectedVolcanoCode, onSelectVolcano]);

  // Sinkronkan zona rekomendasi, marker gunung, dan titik warga
  useEffect(() => {
    let cancelled = false;

    async function syncMap() {
      if (!volcano) return;
      const ml = await import("maplibre-gl");
      const map = mapRef.current;
      if (cancelled || !map) return;

      const apply = () => {
        if (cancelled || !mapRef.current) return;

        const primarySource = map.getSource("operator-primary-radius") as
          | maplibregl.GeoJSONSource
          | undefined;
        const sectorSource = map.getSource("operator-sector-zones") as
          | maplibregl.GeoJSONSource
          | undefined;

        if (primarySource && sectorSource) {
          primarySource.setData(
            buildPrimaryRadiusGeoJson(
              volcano.lng,
              volcano.lat,
              volcano.primary_radius_km,
            ) as unknown as Parameters<maplibregl.GeoJSONSource["setData"]>[0],
          );
          sectorSource.setData(
            buildSectorZonesGeoJson(
              volcano.lng,
              volcano.lat,
              volcano.zones as unknown as readonly VolcanoExtractedZone[],
            ) as unknown as Parameters<maplibregl.GeoJSONSource["setData"]>[0],
          );
        }

        // Layer symbol GPU desa terdekat
        const villageSource = map.getSource("operator-villages") as
          | maplibregl.GeoJSONSource
          | undefined;
        if (villageSource) {
          villageSource.setData({
            type: "FeatureCollection",
            features: showVillages
              ? nearbyVillages.map((v) => ({
                  type: "Feature" as const,
                  geometry: {
                    type: "Point" as const,
                    coordinates: [v.lng, v.lat],
                  },
                  properties: {
                    icon: addVillageLabelIcon(map, v),
                  },
                }))
              : [],
          });
        }

        // Marker puncak gunung
        summitMarkerRef.current?.remove();
        summitMarkerRef.current = new ml.Marker({
          element: createSummitMarkerElement(
            volcano.name,
            volcano.official_status_label,
          ),
          anchor: "bottom",
        })
          .setLngLat([volcano.lng, volcano.lat])
          .addTo(map);

        // Pin warga (kosong mutlak apabila privacy_locked === true)
        for (const m of pinMarkersRef.current) m.remove();
        pinMarkersRef.current = [];

        if (!privacyLocked) {
          for (const pin of pins) {
            const marker = new ml.Marker({
              element: createCitizenPinElement(
                pin,
                pin.public_tag === selectedPinTag ||
                  pin.public_tag === hoveredPinTag,
                () => onSelectPin(pin.public_tag),
              ),
              anchor: "center",
            })
              .setLngLat([pin.lng, pin.lat])
              .addTo(map);
            pinMarkersRef.current.push(marker);
          }
        }

        if (lastVolcanoCodeRef.current !== volcano.code) {
          lastVolcanoCodeRef.current = volcano.code;
          map.flyTo({
            center: [volcano.lng, volcano.lat],
            zoom: 11,
            duration: 600,
          });
        }
      };

      if (mapLoadedRef.current) {
        apply();
      } else {
        map.once("load", apply);
      }
    }

    void syncMap();
    return () => {
      cancelled = true;
    };
  }, [
    volcano,
    privacyLocked,
    pins,
    selectedPinTag,
    hoveredPinTag,
    onSelectPin,
    showVillages,
    nearbyVillages,
  ]);

  // Geser halus kamera bila user memilih pin dari daftar samping
  useEffect(() => {
    const map = mapRef.current;
    if (!map || privacyLocked || !selectedPinTag) return;
    const found = pins.find((p) => p.public_tag === selectedPinTag);
    if (!found) return;
    map.easeTo({
      center: [found.lng, found.lat],
      duration: 450,
    });
  }, [selectedPinTag, privacyLocked, pins]);

  // Pusatkan ulang kamera ke puncak gunung saat tombol recenter ditekan (mobile)
  useEffect(() => {
    if (!recenterTrigger) return;
    const map = mapRef.current;
    if (!map || !volcano) return;
    map.flyTo({
      center: [volcano.lng, volcano.lat],
      zoom: 11,
      duration: 500,
    });
  }, [recenterTrigger, volcano]);

  return (
    <div
      className={
        fullScreen
          ? "relative h-dvh w-full overflow-hidden bg-muted"
          : fillParent
            ? "relative h-full min-h-[400px] w-full overflow-hidden bg-muted"
            : "relative h-[460px] w-full overflow-hidden rounded-[24px] border border-border bg-muted shadow-card lg:h-[580px]"
      }
    >
      {mapError ? (
        <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
          <MapPinOff
            className="size-8 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="text-sm font-bold text-foreground">
            Peta OpenStreetMap tidak dapat dimuat di browser ini
          </p>
          <p className="max-w-sm text-xs text-muted-foreground">
            Statistik jiwa dan daftar prioritas penjangkauan di panel kanan
            tetap diperbarui secara real-time.
          </p>
        </div>
      ) : (
        <div ref={containerRef} className="h-full w-full" />
      )}

      {!mapError && Boolean(catalogSummits?.length) && onSelectVolcano && (
        <button
          type="button"
          aria-label="Tampilkan semua gunung"
          onClick={() => void showAllVolcanoes()}
          className={`absolute left-3 z-10 inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-3 text-xs font-bold text-foreground shadow-card hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary ${fullScreen ? "top-28" : "top-3"}`}
        >
          <Globe2 className="size-4" aria-hidden="true" />
          Semua gunung
        </button>
      )}

      {/* Ringkasan Kepatuhan Evakuasi (hanya mode legacy non-fillParent) */}
      {!hideInlineOverlays && !fillParent && radarData && !privacyLocked && (
        <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-destructive/40 bg-card/95 px-2.5 py-1 text-[10px] font-bold text-foreground shadow-sm">
            <span className="inline-flex size-4 items-center justify-center rounded-full bg-destructive text-[9px] font-extrabold text-white">
              !
            </span>
            <span>
              {COMPLIANCE_LABELS.staying_in_zone}:{" "}
              <strong>{complianceSummary.stayingInZone}</strong>
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-safe/40 bg-card/95 px-2.5 py-1 text-[10px] font-bold text-foreground shadow-sm">
            <span className="inline-flex size-4 items-center justify-center rounded-full bg-safe text-[9px] font-extrabold text-white">
              ↗
            </span>
            <span>
              {COMPLIANCE_LABELS.evacuating_out}:{" "}
              <strong>{complianceSummary.evacuatingOut}</strong>
            </span>
          </span>
        </div>
      )}

      {/* Toggle Overlay Desa Terdekat (Kanan Atas) */}
      {!hideInlineOverlays && nearbyVillages.length > 0 && (
        <button
          type="button"
          aria-pressed={showVillages}
          onClick={() => setShowVillages((prev) => !prev)}
          className={`absolute right-3 top-3 z-10 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold shadow-sm transition-colors ${
            showVillages
              ? "border-ink bg-ink text-white"
              : "border-border bg-card/95 text-foreground hover:bg-muted"
          }`}
        >
          <Home className="size-3.5 text-accent" aria-hidden="true" />
          <span>Desa Terdekat ({nearbyVillages.length})</span>
        </button>
      )}

      {/* Kartu Mode Privasi (hanya pada mode legacy non-fillParent; pada fillParent tampil di panel kanan) */}
      {!hideInlineOverlays && !fillParent && radarData && privacyLocked && (
        <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-ink/25 p-4">
          <div
            data-slot="privacy-lock-card"
            className="max-w-md rounded-[24px] border-2 border-ink bg-card p-6 text-center shadow-floating"
          >
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary text-white">
              <Lock className="size-5" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-lg font-extrabold text-foreground">
              Mode Privasi Lokasi Aktif
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              G. {radarData.volcano.name} saat ini berstatus{" "}
              <strong className="text-foreground">
                {radarData.volcano.official_status_label}
              </strong>
              . Tercatat{" "}
              <strong className="text-foreground">
                {radarData.summary.total_devices_24h} perangkat warga
              </strong>{" "}
              aktif dalam 24 jam terakhir. Demi pelindungan data pribadi, titik
              koordinat presisi warga hanya dibuka saat gunung berstatus Level
              III (Siaga), Level IV (Awas), terjadi letusan baru, atau selama
              Simulasi Latihan.
            </p>
          </div>
        </div>
      )}

      {/* Legenda Peta Ringkas Dapat Dilipat (Kiri Bawah) */}
      {!hideInlineOverlays && (
        <div className="absolute bottom-3 left-3 z-10 max-w-[320px]">
          {fillParent ? (
            <div className="rounded-2xl border border-border/80 bg-card/95 text-[11px] font-semibold text-foreground shadow-card">
              <button
                type="button"
                aria-expanded={legendOpen}
                onClick={() => setLegendOpen((prev) => !prev)}
                className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-xs font-extrabold text-foreground"
              >
                <span>Legenda</span>
                {legendOpen ? (
                  <ChevronDown className="size-3.5" aria-hidden="true" />
                ) : (
                  <ChevronUp className="size-3.5" aria-hidden="true" />
                )}
              </button>
              {legendOpen && (
                <div className="border-t border-border/70 px-3 py-2 text-[10px]">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1">
                      <span className="size-2.5 rounded-full bg-destructive" />{" "}
                      Lansia
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="size-2.5 rounded-full bg-alert" />{" "}
                      Disabilitas
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="size-2.5 rounded-full bg-info" /> Ibu
                      Hamil
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="size-2.5 rounded-full bg-primary" /> Umum
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="pointer-events-none rounded-2xl border border-border/80 bg-card/95 px-3 py-2 text-[10px] font-semibold text-foreground shadow-card">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-full bg-destructive" />{" "}
                  Lansia
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-full bg-alert" />{" "}
                  Disabilitas
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-full bg-info" /> Ibu Hamil
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-full bg-primary" /> Umum
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] text-muted-foreground">
                <span>● Denyut: Butuh Bantuan</span>
                <span>↗ Bergerak Menjauh</span>
                <span>◌ Meredup: Sinyal &gt; 15 mnt</span>
                <span>✓ Aman/Keluar</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Kontrol Peta Kanan Bawah (◎ Recenter, +, -) pada mode fillParent */}
      {!hideInlineOverlays && fillParent && (
        <div className="absolute bottom-9 right-3 z-10 flex flex-col gap-1.5">
          <button
            type="button"
            title="Pusatkan ke puncak gunung"
            aria-label="Pusatkan peta ke puncak gunung"
            onClick={() => {
              const map = mapRef.current;
              if (!map || !volcano) return;
              map.flyTo({
                center: [volcano.lng, volcano.lat],
                zoom: 11,
                duration: 500,
              });
            }}
            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-border bg-card/95 text-foreground shadow-card hover:bg-muted"
          >
            <Crosshair className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Perbesar peta"
            aria-label="Perbesar peta"
            onClick={() => mapRef.current?.zoomIn({ duration: 250 })}
            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-border bg-card/95 text-foreground shadow-card hover:bg-muted"
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Perkecil peta"
            aria-label="Perkecil peta"
            onClick={() => mapRef.current?.zoomOut({ duration: 250 })}
            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-border bg-card/95 text-foreground shadow-card hover:bg-muted"
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Kredit OpenStreetMap Wajib (Kanan Bawah) */}
      {!hideInlineOverlays && (
        <div className="pointer-events-none absolute bottom-2 right-2 z-10 rounded-full bg-card/90 px-2.5 py-0.5 text-[10px] font-semibold text-muted-foreground shadow-sm">
          © OpenStreetMap contributors
        </div>
      )}
    </div>
  );
}
