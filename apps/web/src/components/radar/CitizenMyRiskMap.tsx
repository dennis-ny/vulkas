import type { VulnerabilityCategory } from "@vulkas/shared";
import {
  Loader2,
  LocateFixed,
  MapPin,
  MapPinOff,
  SlidersHorizontal,
} from "lucide-react";
import type * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui";
import { getVulnerabilityOption } from "@/lib/citizen-api";
import {
  buildPrimaryRadiusGeoJson,
  buildSectorZonesGeoJson,
  formatGpsAgeId,
  type VolcanoMapDetail,
} from "@/lib/radar-map-geo";

export interface CitizenMyRiskMapProps {
  volcano: VolcanoMapDetail | null;
  userCoords: { lat: number; lng: number } | null;
  locationUpdatedAt: string | null;
  vulnerability: VulnerabilityCategory;
  refreshingGps?: boolean;
  onOpenProfile: () => void;
  onRefreshGps: () => void;
}

const DEFAULT_CENTER: [number, number] = [112.922, -8.108]; // G. Semeru fallback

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

function createSummitMarkerElement(name: string, statusLabel: string): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "flex flex-col items-center pointer-events-none select-none";

  const pill = document.createElement("div");
  pill.className =
    "mb-1 whitespace-nowrap rounded-full border border-[#0F0B2C]/15 bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#0F0B2C] shadow-md";
  pill.textContent = `G. ${name} • ${statusLabel}`;

  const pin = document.createElement("div");
  pin.className =
    "flex size-7 items-center justify-center rounded-full border-2 border-white bg-[#0F0B2C] text-[12px] font-bold text-[#FED41E] shadow-lg";
  pin.textContent = "▲";

  wrap.appendChild(pill);
  wrap.appendChild(pin);
  return wrap;
}

function createUserMarkerElement(): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "relative flex size-6 items-center justify-center";

  const pulse = document.createElement("span");
  pulse.className =
    "absolute inline-flex size-6 animate-ping rounded-full bg-[#303CEC]/45";

  const dot = document.createElement("span");
  dot.className =
    "relative inline-flex size-4 rounded-full border-2 border-white bg-[#303CEC] shadow-md";

  wrap.appendChild(pulse);
  wrap.appendChild(dot);
  return wrap;
}

/**
 * Peta MapLibre 2D berbasis OpenStreetMap untuk tab Risiko Saya (W-02):
 * - Titik lokasi pengguna (#303CEC pulse)
 * - Marker puncak gunung api terkait
 * - Poligon lingkaran radius larangan utama (#F65A4B)
 * - Poligon sektor bahaya rekomendasi (#F2994A)
 * - Atribusi resmi © OpenStreetMap contributors
 */
export function CitizenMyRiskMap({
  volcano,
  userCoords,
  locationUpdatedAt,
  vulnerability,
  refreshingGps = false,
  onOpenProfile,
  onRefreshGps,
}: CitizenMyRiskMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapLoadedRef = useRef(false);
  const summitMarkerRef = useRef<maplibregl.Marker | null>(null);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);

  const [mapError, setMapError] = useState(false);
  const [gpsAgeTick, setGpsAgeTick] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setGpsAgeTick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // Inisialisasi MapLibre GL secara aman hanya di sisi klien
  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;

    import("maplibre-gl")
      .then((mod) => {
        if (cancelled || !containerRef.current) return;
        const ml = mod;
        ml.setWorkerUrl(maplibreWorkerUrl);
        const initialCenter: [number, number] = volcano
          ? [volcano.lng, volcano.lat]
          : userCoords
            ? [userCoords.lng, userCoords.lat]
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

          map.addSource("sector-zones", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          map.addLayer({
            id: "sector-zones-fill",
            type: "fill",
            source: "sector-zones",
            paint: {
              "fill-color": "#F2994A",
              "fill-opacity": 0.22,
            },
          });
          map.addLayer({
            id: "sector-zones-line",
            type: "line",
            source: "sector-zones",
            paint: {
              "line-color": "#F2994A",
              "line-width": 2,
              "line-dasharray": [3, 2],
            },
          });

          map.addSource("primary-radius", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          map.addLayer({
            id: "primary-radius-fill",
            type: "fill",
            source: "primary-radius",
            paint: {
              "fill-color": "#F65A4B",
              "fill-opacity": 0.18,
            },
          });
          map.addLayer({
            id: "primary-radius-line",
            type: "line",
            source: "primary-radius",
            paint: {
              "line-color": "#F65A4B",
              "line-width": 2.5,
            },
          });
        });

        map.on("error", () => {
          // Abaikan error tile sementara agar peta tidak crash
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
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
      mapLoadedRef.current = false;
    };
  }, []);

  // Sinkronkan poligon zona, marker puncak, & titik GPS pengguna
  useEffect(() => {
    let cancelled = false;

    async function syncOverlays() {
      const map = mapRef.current;
      if (!map) return;

      const mod = await import("maplibre-gl");
      if (cancelled || !mapRef.current) return;
      const ml = mod;

      const apply = () => {
        if (cancelled || !mapRef.current) return;

        // 1. Update poligon radius utama & sektor bahaya
        const primarySource = map.getSource("primary-radius") as
          | maplibregl.GeoJSONSource
          | undefined;
        const sectorSource = map.getSource("sector-zones") as
          | maplibregl.GeoJSONSource
          | undefined;

        if (volcano && primarySource && sectorSource) {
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
              volcano.zones,
            ) as unknown as Parameters<maplibregl.GeoJSONSource["setData"]>[0],
          );
        }

        // 2. Marker puncak gunung
        summitMarkerRef.current?.remove();
        summitMarkerRef.current = null;
        if (volcano) {
          summitMarkerRef.current = new ml.Marker({
            element: createSummitMarkerElement(
              volcano.name,
              volcano.status_label,
            ),
            anchor: "bottom",
          })
            .setLngLat([volcano.lng, volcano.lat])
            .addTo(map);
        }

        // 3. Marker titik GPS pengguna
        userMarkerRef.current?.remove();
        userMarkerRef.current = null;
        if (userCoords) {
          userMarkerRef.current = new ml.Marker({
            element: createUserMarkerElement(),
            anchor: "center",
          })
            .setLngLat([userCoords.lng, userCoords.lat])
            .addTo(map);
        }

        // 4. Sesuaikan viewport agar mencakup puncak & pengguna
        if (volcano && userCoords) {
          const bounds = new ml.LngLatBounds(
            [volcano.lng, volcano.lat],
            [volcano.lng, volcano.lat],
          );
          bounds.extend([userCoords.lng, userCoords.lat]);
          map.fitBounds(bounds, {
            padding: { top: 88, bottom: 72, left: 48, right: 48 },
            maxZoom: 13,
            duration: 500,
          });
        } else if (volcano) {
          map.flyTo({
            center: [volcano.lng, volcano.lat],
            zoom: 11,
            duration: 400,
          });
        } else if (userCoords) {
          map.flyTo({
            center: [userCoords.lng, userCoords.lat],
            zoom: 12,
            duration: 400,
          });
        }
      };

      if (mapLoadedRef.current) {
        apply();
      } else {
        map.once("load", apply);
      }
    }

    void syncOverlays();
    return () => {
      cancelled = true;
    };
  }, [volcano, userCoords]);

  const vulnOption = getVulnerabilityOption(vulnerability);
  const hasGps = Boolean(userCoords || locationUpdatedAt);
  const gpsAgeText = formatGpsAgeId(locationUpdatedAt, gpsAgeTick);

  return (
    <div
      data-slot="citizen-my-risk-map"
      className="relative h-[380px] w-full overflow-hidden rounded-[24px] border border-border bg-[#E8ECF4] shadow-sm sm:h-[440px]"
    >
      {/* Kanvas MapLibre GL */}
      {!mapError ? (
        <div
          ref={containerRef}
          aria-label="Peta Risiko Saya berbasis OpenStreetMap"
          className="h-full w-full"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-6 text-center text-sm text-muted-foreground">
          <MapPin className="size-6 text-primary" aria-hidden="true" />
          <p className="font-bold text-foreground">
            Peta interaktif tidak dapat dimuat di perangkat ini
          </p>
          <p className="text-xs">
            Ringkasan jarak faktual &amp; status gunung tetap tersedia pada
            kartu di bawah.
          </p>
        </div>
      )}

      {/* Floating Top Bar: Kategori Kerentanan (kiri) & Status/Umur GPS (kanan) */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenProfile}
          className="pointer-events-auto inline-flex cursor-pointer items-center gap-2 rounded-full border border-border/80 bg-card/95 px-3.5 py-2 text-xs font-bold text-foreground shadow-md transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            aria-hidden="true"
            className="size-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: vulnOption.dotColor }}
          />
          <span>Kategori: {vulnOption.label}</span>
          <SlidersHorizontal
            className="size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
        </button>

        <Badge
          variant={hasGps ? "safe-soft" : "warning-soft"}
          className="pointer-events-auto border border-white/60 px-3 py-1.5 shadow-md"
        >
          {hasGps ? (
            <>
              <MapPin className="size-3" aria-hidden="true" />
              <span>GPS Aktif • {gpsAgeText}</span>
            </>
          ) : (
            <>
              <MapPinOff className="size-3" aria-hidden="true" />
              <span>Lokasi Belum Aktif</span>
            </>
          )}
        </Badge>
      </div>

      {/* Tombol segarkan / pusatkan GPS (kanan bawah peta) */}
      <button
        type="button"
        onClick={onRefreshGps}
        disabled={refreshingGps}
        aria-label="Perbarui posisi GPS sekarang"
        className="absolute bottom-9 right-3 z-10 inline-flex size-11 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground shadow-md transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
      >
        {refreshingGps ? (
          <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
        ) : (
          <LocateFixed className="size-5 text-primary" aria-hidden="true" />
        )}
      </button>

      {/* Legenda ringkas + Atribusi wajib OpenStreetMap */}
      <div className="pointer-events-none absolute inset-x-3 bottom-2 z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 rounded-full bg-card/92 px-2.5 py-1 text-[10px] font-semibold text-foreground shadow-sm">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-[#F65A4B]" aria-hidden="true" />
            Radius larangan
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-[#F2994A]" aria-hidden="true" />
            Sektor bahaya
          </span>
        </div>

        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
          className="pointer-events-auto rounded-full bg-card/92 px-2.5 py-1 text-[10px] font-semibold text-muted-foreground no-underline shadow-sm hover:text-foreground"
        >
          © OpenStreetMap contributors
        </a>
      </div>
    </div>
  );
}
