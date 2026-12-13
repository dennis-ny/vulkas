import {
  type CircleMemberStateDto,
  type CirclePinStateDto,
  formatMemberAgeId,
} from "@/lib/circle-api";
import {
  buildPrimaryRadiusGeoJson,
  buildSectorZonesGeoJson,
  type VolcanoMapDetail,
} from "@/lib/radar-map-geo";
import { cn } from "@/lib/utils";
import { Crosshair, Globe2, Info, MapPin, RefreshCw } from "lucide-react";
import type * as maplibregl from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

export interface CircleMapCanvasProps {
  volcano?: VolcanoMapDetail | null;
  catalogSummits?: readonly {
    code: string;
    name: string;
    lat: number;
    lng: number;
  }[];
  members?: readonly CircleMemberStateDto[];
  fixedPins?: readonly CirclePinStateDto[];
  pickedPoint?: { lat: number; lng: number } | null;
  interactivePick?: boolean;
  fitOnLoad?: boolean;
  onViewportChange?: (lat: number, lng: number, zoom: number) => void;
  onSelectMember?: (member: CircleMemberStateDto) => void;
  onSelectSummit?: (code: string, name: string, point?: { x: number; y: number }) => void;
  onMapClick?: (lat: number, lng: number) => void;
  heightClass?: string;
  /** Mode peta layar penuh tanpa border/radius kotak. */
  fullBleed?: boolean;
  /** ID anggota yang sedang difokuskan (mis. saat S-08 terbuka). */
  focusMemberId?: string | null;
  /** Padding bawah peta dalam piksel agar pin tidak tertutup bottom sheet. */
  bottomPaddingPx?: number;
  /** Offset CSS `bottom` untuk kontrol peta, legenda, dan atribusi agar menempel di atas tepi sheet (mobile). */
  overlayBottomStyle?: string;
  /** Callback tombol segarkan (⟳) di kontrol peta. */
  onRefresh?: () => void;
  /** Status sedang menyegarkan data. */
  refreshing?: boolean;
  /** Waktu pembaruan MAGMA ringkas untuk chip atribusi di atas tepi sheet. */
  magmaUpdatedLabel?: string | null;
}

const CATALOG_PADDING = { top: 84, bottom: 132, left: 24, right: 24 };
const DEFAULT_CENTER: [number, number] = [118, -2.5];
const EMPTY_MEMBERS: readonly CircleMemberStateDto[] = [];
const EMPTY_PINS: readonly CirclePinStateDto[] = [];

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

function createSummitIcon() {
  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 48;
  const context = canvas.getContext("2d");
  if (!context) return null;

  context.beginPath();
  context.arc(24, 24, 22, 0, 2 * Math.PI);
  context.fillStyle = "#0F0B2C";
  context.fill();
  context.lineWidth = 4;
  context.strokeStyle = "#FFFFFF";
  context.stroke();

  context.beginPath();
  context.moveTo(24, 15);
  context.lineTo(33, 31);
  context.lineTo(15, 31);
  context.closePath();
  context.fillStyle = "#FED41E";
  context.fill();
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

function makeSummitEl(name: string, statusLabel: string, onSelect?: () => void): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "flex flex-col items-center pointer-events-none select-none";
  const pill = document.createElement("div");
  pill.className =
    "mb-1 whitespace-nowrap rounded-full border border-[#0F0B2C]/15 bg-white px-2.5 py-0.5 text-[10px] font-extrabold text-[#0F0B2C] shadow";
  pill.textContent = `G. ${name} • ${statusLabel}`;
  const tri = document.createElement(onSelect ? "button" : "div");
  tri.className =
    "flex size-6 items-center justify-center rounded-full border-2 border-white bg-[#0F0B2C] text-[10px] font-bold text-[#FED41E] shadow-md";
  tri.textContent = "▲";
  if (tri instanceof HTMLButtonElement && onSelect) {
    tri.type = "button";
    tri.classList.add("pointer-events-auto", "cursor-pointer");
    tri.setAttribute("aria-label", `Lihat informasi G. ${name}`);
    tri.addEventListener("click", (event) => {
      event.stopPropagation();
      onSelect();
    });
  }
  wrap.appendChild(pill);
  wrap.appendChild(tri);
  return wrap;
}

function makeMemberEl(
  member: CircleMemberStateDto,
  onClick?: () => void,
): HTMLElement {
  const isStale24h = Boolean(member.location?.stale_24h);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `flex flex-col items-center cursor-pointer select-none focus:outline-none ${
    isStale24h ? "opacity-65" : ""
  }`;
  if (onClick) btn.addEventListener("click", onClick);

  const label = document.createElement("span");
  label.className = isStale24h
    ? "mb-1 whitespace-nowrap rounded-full border border-dashed border-muted-foreground bg-card px-2.5 py-0.5 text-[10px] font-bold text-muted-foreground shadow"
    : "mb-1 whitespace-nowrap rounded-full bg-ink px-2.5 py-0.5 text-[10px] font-bold text-white shadow";
  const ageText = formatMemberAgeId(member.location?.age_ms ?? null);
  const initial = member.nickname.trim().charAt(0).toUpperCase() || "?";
  const adminStar = member.role === "admin" ? " ★" : "";
  label.textContent = `${initial} · ${member.nickname}${adminStar} · ${ageText}`;

  const dot = document.createElement("span");
  const bg = isStale24h
    ? "bg-muted-foreground border-dashed"
    : member.safety_status?.status === "need_help"
      ? "bg-destructive"
      : member.safety_status?.status === "evacuating"
        ? "bg-accent"
        : member.safety_status?.status === "safe"
          ? "bg-safe"
          : "bg-primary";
  dot.className = `size-4 rounded-full border-2 border-white shadow-md ${bg}`;

  btn.appendChild(label);
  btn.appendChild(dot);
  return btn;
}

function makePinEl(pin: CirclePinStateDto): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "flex flex-col items-center pointer-events-none select-none";
  const tag = document.createElement("span");
  tag.className =
    "mb-0.5 whitespace-nowrap rounded-full border border-[#0F0B2C]/20 bg-[#FED41E] px-2 py-0.5 text-[10px] font-extrabold text-[#0F0B2C] shadow";
  tag.textContent = pin.label;
  const dot = document.createElement("span");
  dot.className = "size-3 rotate-45 border-2 border-white bg-[#0F0B2C] shadow";
  wrap.appendChild(tag);
  wrap.appendChild(dot);
  return wrap;
}

function makePickedEl(): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "flex flex-col items-center pointer-events-none select-none";
  const tag = document.createElement("span");
  tag.className =
    "mb-1 whitespace-nowrap rounded-full bg-[#303CEC] px-2.5 py-0.5 text-[10px] font-bold text-white shadow";
  tag.textContent = "Titik Simulasi";
  const dot = document.createElement("span");
  dot.className =
    "size-4 rounded-full border-2 border-white bg-[#303CEC] shadow-md";
  wrap.appendChild(tag);
  wrap.appendChild(dot);
  return wrap;
}

/**
 * Peta MapLibre 2D OpenStreetMap untuk Lingkar Keluarga (S-07) & Simulasi Titik (S-19).
 */
export function CircleMapCanvas({
  volcano = null,
  catalogSummits,
  members = EMPTY_MEMBERS,
  fixedPins = EMPTY_PINS,
  pickedPoint = null,
  interactivePick = false,
  fitOnLoad = true,
  onViewportChange,
  onSelectMember,
  onMapClick,
  onSelectSummit,
  heightClass = "h-[340px] sm:h-[400px]",
  fullBleed = false,
  focusMemberId = null,
  bottomPaddingPx = 50,
  overlayBottomStyle,
  onRefresh,
  refreshing = false,
  magmaUpdatedLabel = null,
}: CircleMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapLoadedRef = useRef(false);
  const initialFitDoneRef = useRef(false);
  const catalogFitDoneRef = useRef(false);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;
  const onSelectSummitRef = useRef(onSelectSummit);
  onSelectSummitRef.current = onSelectSummit;
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;
  const onSelectMemberRef = useRef(onSelectMember);
  onSelectMemberRef.current = onSelectMember;
  const bottomPaddingRef = useRef(bottomPaddingPx);
  bottomPaddingRef.current = bottomPaddingPx;

  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState(false);

  const getCameraPadding = useCallback(() => {
    const isDesktop =
      typeof window !== "undefined" && window.innerWidth >= 768;
    if (fullBleed && isDesktop) {
      return { top: 88, bottom: 80, left: 424, right: 40 };
    }
    return {
      top: fullBleed ? 96 : 60,
      bottom: Math.max(50, bottomPaddingRef.current),
      left: 40,
      right: 40,
    };
  }, [fullBleed]);

  const handleFitCatalog = useCallback(async () => {
    const map = mapRef.current;
    if (!map || !catalogSummits?.length) return;
    const { LngLatBounds } = await import("maplibre-gl");
    if (map !== mapRef.current) return;
    const bounds = new LngLatBounds();
    for (const summit of catalogSummits) bounds.extend([summit.lng, summit.lat]);
    map.fitBounds(bounds, { padding: CATALOG_PADDING, maxZoom: 8, duration: 450 });
  }, [catalogSummits]);

  const handleFitAll = useCallback(async () => {
    const map = mapRef.current;
    if (!map) return;
    const ml = await import("maplibre-gl");
    const bounds = new ml.LngLatBounds();
    let count = 0;

    if (volcano) {
      bounds.extend([volcano.lng, volcano.lat]);
      count += 1;
    }
    for (const pin of fixedPins) {
      bounds.extend([pin.lng, pin.lat]);
      count += 1;
    }
    for (const m of members) {
      if (
        typeof m.location?.lat === "number" &&
        typeof m.location?.lng === "number"
      ) {
        bounds.extend([m.location.lng, m.location.lat]);
        count += 1;
      }
    }

    const padding = getCameraPadding();
    if (count >= 2) {
      map.fitBounds(bounds, {
        padding,
        maxZoom: 13,
        duration: 450,
      });
    } else if (count === 1) {
      map.flyTo({
        center: bounds.getCenter(),
        zoom: 11,
        padding,
        duration: 400,
      });
    }
  }, [volcano, fixedPins, members, getCameraPadding]);

  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;

    import("maplibre-gl")
      .then((mod) => {
        if (cancelled || !containerRef.current) return;
        const ml = mod;
        ml.setWorkerUrl(maplibreWorkerUrl);
        const map = new ml.Map({
          container: containerRef.current,
          style: createOsmStyle(),
          center: pickedPoint
            ? [pickedPoint.lng, pickedPoint.lat]
            : volcano && (fitOnLoad || !catalogSummits) ? [volcano.lng, volcano.lat] : DEFAULT_CENTER,
          zoom: pickedPoint || (volcano && (fitOnLoad || !catalogSummits)) ? 11 : 4,
          attributionControl: false,
        });

        map.on("load", () => {
          if (cancelled) return;
          mapLoadedRef.current = true;

          map.addSource("circle-sectors", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          map.addLayer({
            id: "circle-sectors-fill",
            type: "fill",
            source: "circle-sectors",
            paint: { "fill-color": "#F2994A", "fill-opacity": 0.2 },
          });
          map.addLayer({
            id: "circle-sectors-line",
            type: "line",
            source: "circle-sectors",
            paint: {
              "line-color": "#F2994A",
              "line-width": 2,
              "line-dasharray": [3, 2],
            },
          });

          map.addSource("circle-radius", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          map.addSource("circle-user-to-volcano-line", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          map.addLayer({
            id: "circle-user-to-volcano-line-layer",
            type: "line",
            source: "circle-user-to-volcano-line",
            paint: {
              "line-color": "#303CEC",
              "line-width": 2.5,
              "line-dasharray": [2, 2],
            },
          });
          map.addLayer({
            id: "circle-radius-fill",
            type: "fill",
            source: "circle-radius",
            paint: { "fill-color": "#F65A4B", "fill-opacity": 0.16 },
          });
          map.addLayer({
            id: "circle-radius-line",
            type: "line",
            source: "circle-radius",
            paint: { "line-color": "#F65A4B", "line-width": 2.5 },
          });
          if (catalogSummits) {
            map.addSource("circle-summits", {
              type: "geojson",
              data: { type: "FeatureCollection", features: [] },
            });
            const icon = createSummitIcon();
            if (!icon) return;
            map.addImage("circle-summit-icon", icon, { pixelRatio: 2 });
            map.addLayer({
              id: "circle-summits",
              type: "symbol",
              source: "circle-summits",
              layout: {
                "icon-image": "circle-summit-icon",
                "icon-size": ["interpolate", ["linear"], ["zoom"], 3, 0.5, 10, 1],
                "icon-allow-overlap": true,
              },
            });

            const label = new ml.Popup({ closeButton: false, closeOnClick: false, offset: 10 });
            map.on("mousemove", "circle-summits", (event) => {
              const summit = event.features?.[0];
              if (summit?.geometry.type !== "Point") return;
              const [lng, lat] = summit.geometry.coordinates;
              label.setLngLat([lng!, lat!]).setText(`G. ${summit.properties.name}`).addTo(map);
            });
            map.on("mouseleave", "circle-summits", () => label.remove());
            if (onSelectSummitRef.current) {
              map.on("mouseenter", "circle-summits", () => {
                map.getCanvas().style.cursor = "pointer";
              });
              map.on("mouseleave", "circle-summits", () => {
                map.getCanvas().style.cursor = "";
              });
              map.on("click", "circle-summits", (event) => {
                const summit = event.features?.[0]?.properties;
                if (typeof summit?.code === "string" && typeof summit.name === "string") {
                  label.remove();
                  onSelectSummitRef.current?.(summit.code, summit.name, {
                    x: event.point.x,
                    y: event.point.y,
                  });
                }
              });
            }
          }
        });

        if (interactivePick) {
          map.on("moveend", () => {
            const center = map.getCenter();
            onViewportChangeRef.current?.(center.lat, center.lng, map.getZoom());
          });
          map.getCanvas().style.cursor = "crosshair";
          map.on("click", (e) => {
            onMapClickRef.current?.(e.lngLat.lat, e.lngLat.lng);
          });
        }

        mapRef.current = map;
        setMapReady(true);
      })
      .catch(() => {
        if (!cancelled) setMapError(true);
      });

    return () => {
      cancelled = true;
      for (const m of markersRef.current) m.remove();
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
      mapLoadedRef.current = false;
      initialFitDoneRef.current = false;
      catalogFitDoneRef.current = false;
    };
  }, [interactivePick]);

  useEffect(() => {
    let cancelled = false;

    async function sync() {
      const ml = await import("maplibre-gl");
      const map = mapRef.current;
      if (cancelled || !map) return;

      const apply = () => {
        if (cancelled || !mapRef.current) return;

        const summitSource = map.getSource<maplibregl.GeoJSONSource>("circle-summits");
        if (summitSource && catalogSummits?.length) {
          summitSource.setData({
            type: "FeatureCollection",
            features: catalogSummits.map(({ code, name, lng, lat }) => ({
              type: "Feature",
              properties: { code, name },
              geometry: { type: "Point", coordinates: [lng, lat] },
            })),
          });
          map.setFilter("circle-summits", ["!=", ["get", "code"], volcano?.code ?? ""]);

        }

        for (const m of markersRef.current) m.remove();
        markersRef.current = [];

        const primarySrc = map.getSource("circle-radius") as
          | maplibregl.GeoJSONSource
          | undefined;
        const sectorSrc = map.getSource("circle-sectors") as
          | maplibregl.GeoJSONSource
          | undefined;

        if (primarySrc && sectorSrc) {
          primarySrc.setData(
            buildPrimaryRadiusGeoJson(
              volcano?.lng ?? 0,
              volcano?.lat ?? 0,
              volcano?.primary_radius_km ?? null,
            ) as unknown as Parameters<maplibregl.GeoJSONSource["setData"]>[0],
          );
          sectorSrc.setData(
            buildSectorZonesGeoJson(
              volcano?.lng ?? 0,
              volcano?.lat ?? 0,
              volcano?.zones ?? [],
            ) as unknown as Parameters<maplibregl.GeoJSONSource["setData"]>[0],
          );
        }

        const bounds = new ml.LngLatBounds();
        let pointsCount = 0;

        if (volcano) {
          const mk = new ml.Marker({
            element: makeSummitEl(
              volcano.name,
              volcano.status_label,
              onSelectSummitRef.current ? () => onSelectSummitRef.current?.(volcano.code, volcano.name) : undefined,
            ),
            anchor: "bottom",
          })
            .setLngLat([volcano.lng, volcano.lat])
            .addTo(map);
          markersRef.current.push(mk);
          bounds.extend([volcano.lng, volcano.lat]);
          pointsCount += 1;
        }

        for (const pin of fixedPins) {
          const mk = new ml.Marker({
            element: makePinEl(pin),
            anchor: "bottom",
          })
            .setLngLat([pin.lng, pin.lat])
            .addTo(map);
          markersRef.current.push(mk);
          bounds.extend([pin.lng, pin.lat]);
          pointsCount += 1;
        }

        for (const member of members) {
          const lat = member.location?.lat;
          const lng = member.location?.lng;
          if (typeof lat !== "number" || typeof lng !== "number") continue;
          const mk = new ml.Marker({
            element: makeMemberEl(member, () =>
              onSelectMemberRef.current?.(member),
            ),
            anchor: "bottom",
          })
            .setLngLat([lng, lat])
            .addTo(map);
          markersRef.current.push(mk);
          bounds.extend([lng, lat]);
          pointsCount += 1;
        }

        if (pickedPoint) {
          const mk = new ml.Marker({
            element: makePickedEl(),
            anchor: "bottom",
          })
            .setLngLat([pickedPoint.lng, pickedPoint.lat])
            .addTo(map);
          markersRef.current.push(mk);
          bounds.extend([pickedPoint.lng, pickedPoint.lat]);
          pointsCount += 1;
        }

        if (catalogSummits?.length && !catalogFitDoneRef.current) {
          catalogFitDoneRef.current = true;
          if (!pickedPoint && (!fitOnLoad || pointsCount === 0)) {
            const catalogBounds = new ml.LngLatBounds();
            for (const summit of catalogSummits) catalogBounds.extend([summit.lng, summit.lat]);
            map.fitBounds(catalogBounds, { padding: CATALOG_PADDING, maxZoom: 8, duration: 0 });
          }
        }

        const selfMember =
          members.find(
            (m) =>
              m.is_self &&
              typeof m.location?.lat === "number" &&
              typeof m.location?.lng === "number",
          ) ??
          members.find(
            (m) =>
              typeof m.location?.lat === "number" &&
              typeof m.location?.lng === "number",
          );

        const lineSource = map.getSource("circle-user-to-volcano-line") as
          | maplibregl.GeoJSONSource
          | undefined;
        if (lineSource) {
          lineSource.setData(
            selfMember?.location && volcano
              ? {
                  type: "FeatureCollection",
                  features: [
                    {
                      type: "Feature",
                      properties: {},
                      geometry: {
                        type: "LineString",
                        coordinates: [
                          [selfMember.location.lng, selfMember.location.lat],
                          [volcano.lng, volcano.lat],
                        ],
                      },
                    },
                  ],
                }
              : { type: "FeatureCollection", features: [] },
          );
        }

        // Jalankan pemusatan otomatis hanya sekali saat inisialisasi awal
        // agar polling 30 detik & geseran bottom sheet tidak menyentak viewport pengguna.
        if (fitOnLoad && !initialFitDoneRef.current && pointsCount > 0) {
          const padding = getCameraPadding();
          if (selfMember?.location) {
            map.flyTo({
              center: [selfMember.location.lng, selfMember.location.lat],
              zoom: volcano ? 11 : 12,
              padding,
              duration: 400,
            });
          } else if (pointsCount >= 2) {
            map.fitBounds(bounds, {
              padding,
              maxZoom: 13,
              duration: 400,
            });
          } else {
            const center = bounds.getCenter();
            map.flyTo({
              center,
              zoom: 11,
              padding,
              duration: 300,
            });
          }
          initialFitDoneRef.current = true;
        }
      };

      if (mapLoadedRef.current) {
        apply();
      } else {
        map.once("load", apply);
      }
    }

    if (mapReady) void sync();
    return () => {
      cancelled = true;
    };
  }, [mapReady, volcano, catalogSummits, members, fixedPins, pickedPoint, fitOnLoad, interactivePick, getCameraPadding]);

  // Efek kamera terpisah khusus ketika anggota difokuskan (mis. saat S-08 dibuka)
  useEffect(() => {
    if (!focusMemberId) return;
    const map = mapRef.current;
    if (!map) return;
    const focused = members.find((m) => m.id === focusMemberId);
    if (
      !focused ||
      typeof focused.location?.lat !== "number" ||
      typeof focused.location?.lng !== "number"
    ) {
      return;
    }

    const fly = () => {
      map.flyTo({
        center: [focused.location!.lng!, focused.location!.lat!],
        zoom: 13.5,
        padding: getCameraPadding(),
        duration: 450,
      });
    };

    if (mapLoadedRef.current) {
      fly();
    } else {
      map.once("load", fly);
    }
  }, [focusMemberId, getCameraPadding]);

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden bg-muted",
        fullBleed
          ? "h-full"
          : `rounded-[24px] border border-border shadow-sm ${heightClass}`,
      )}
    >
      {!mapError ? (
        <div
          ref={containerRef}
          aria-label="Peta Lingkar Keluarga OpenStreetMap"
          className="h-full w-full"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-6 text-center text-sm text-muted-foreground">
          <MapPin className="size-6 text-primary" aria-hidden="true" />
          <p className="font-bold text-foreground">
            Peta interaktif tidak dapat dimuat di perangkat ini
          </p>
        </div>
      )}

      {/* Kontrol peta (kanan) + Legenda & Atribusi (kiri-bawah) — menempel di atas tepi sheet */}
      <div
        className={cn(
          "pointer-events-none absolute inset-x-3 z-10 flex flex-col gap-2 transition-[bottom] duration-200 ease-out",
          overlayBottomStyle
            ? "bottom-[var(--map-overlay-bottom)]"
            : "bottom-2",
          fullBleed && "md:bottom-24 md:left-[424px] md:right-4",
        )}
        style={
          overlayBottomStyle
            ? ({ "--map-overlay-bottom": overlayBottomStyle } as CSSProperties)
            : undefined
        }
      >
        {/* Kontrol peta kanan: Segarkan (⟳) & Tampilkan semua keluarga (◎) */}
        {fullBleed && (
          <div className="flex items-center justify-end gap-2">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={refreshing}
                aria-label="Segarkan data lingkar"
                title="Segarkan data lingkar"
                className="pointer-events-auto inline-flex size-12 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-card/95 text-foreground shadow-floating transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                <RefreshCw
                  className={cn("size-5", refreshing && "animate-spin")}
                  aria-hidden="true"
                />
              </button>
            )}
            {Boolean(catalogSummits?.length) && (
              <button
                type="button"
                onClick={() => void handleFitCatalog()}
                aria-label="Tampilkan semua gunung"
                title="Tampilkan semua gunung"
                className="pointer-events-auto inline-flex size-12 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-card/95 text-foreground shadow-floating hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Globe2 className="size-5" aria-hidden="true" />
              </button>
            )}
            {!interactivePick && (
              <button
                type="button"
                onClick={() => void handleFitAll()}
                aria-label="Tampilkan semua keluarga"
                title="Tampilkan semua keluarga"
                className="pointer-events-auto inline-flex size-12 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-card/95 text-foreground shadow-floating transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Crosshair className="size-5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* Legenda ringkas + OSM + Chip Atribusi MAGMA (desktop: kanan, legenda di bawah sumber MAGMA) */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 md:flex-col-reverse md:items-end">
          <div className="flex flex-wrap items-center gap-2 rounded-full bg-card/95 px-2.5 py-1 text-[11px] font-semibold text-foreground shadow-floating">
            <span className="inline-flex items-center gap-1">
              <span
                className="size-2 rounded-full bg-destructive"
                aria-hidden="true"
              />
              Radius larangan
            </span>
            {Boolean(catalogSummits?.length) && (
              <span className="inline-flex items-center gap-1">
                <span className="inline-flex size-3.5 items-center justify-center rounded-full border border-white bg-ink text-[8px] leading-none text-accent" aria-hidden="true">
                  ▲
                </span>
                Puncak gunung
              </span>
            )}
            {!interactivePick && (
              <>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="size-2 rounded-full bg-primary"
                    aria-hidden="true"
                  />
                  Anggota
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="size-2 rotate-45 bg-accent ring-1 ring-ink"
                    aria-hidden="true"
                  />
                  Titik tetap
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(fullBleed || volcano) && (
              <span className="pointer-events-auto inline-flex items-center gap-1 rounded-full bg-card/95 px-2.5 py-1 text-[10px] font-bold text-foreground shadow-floating">
                <Info
                  className="size-3 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>
                  Sumber: MAGMA Indonesia, PVMBG
                  {magmaUpdatedLabel ? ` · ${magmaUpdatedLabel}` : ""}
                  {interactivePick && (
                    <span className="block">
                      Aplikasi ini bukan merupakan kanal peringatan resmi PVMBG
                    </span>
                  )}
                </span>
              </span>
            )}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer"
              className="pointer-events-auto rounded-full bg-card/95 px-2.5 py-1 text-[10px] font-semibold text-muted-foreground no-underline shadow-floating hover:text-foreground"
            >
              © OSM
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
