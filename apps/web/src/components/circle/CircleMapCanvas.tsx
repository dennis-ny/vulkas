import { MapPin } from "lucide-react";
import type * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef, useState } from "react";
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

export interface CircleMapCanvasProps {
  volcano?: VolcanoMapDetail | null;
  members?: readonly CircleMemberStateDto[];
  fixedPins?: readonly CirclePinStateDto[];
  pickedPoint?: { lat: number; lng: number } | null;
  interactivePick?: boolean;
  onSelectMember?: (member: CircleMemberStateDto) => void;
  onMapClick?: (lat: number, lng: number) => void;
  heightClass?: string;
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

function makeSummitEl(name: string, statusLabel: string): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "flex flex-col items-center pointer-events-none select-none";
  const pill = document.createElement("div");
  pill.className =
    "mb-1 whitespace-nowrap rounded-full border border-[#0F0B2C]/15 bg-white px-2.5 py-0.5 text-[10px] font-extrabold text-[#0F0B2C] shadow";
  pill.textContent = `G. ${name} • ${statusLabel}`;
  const tri = document.createElement("div");
  tri.className =
    "flex size-6 items-center justify-center rounded-full border-2 border-white bg-[#0F0B2C] text-[10px] font-bold text-[#FED41E] shadow-md";
  tri.textContent = "▲";
  wrap.appendChild(pill);
  wrap.appendChild(tri);
  return wrap;
}

function makeMemberEl(
  member: CircleMemberStateDto,
  onClick?: () => void,
): HTMLElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `flex flex-col items-center cursor-pointer select-none focus:outline-none ${
    member.location?.stale_24h ? "opacity-60" : ""
  }`;
  if (onClick) btn.addEventListener("click", onClick);

  const label = document.createElement("span");
  label.className =
    "mb-1 whitespace-nowrap rounded-full bg-[#0F0B2C] px-2.5 py-0.5 text-[10px] font-bold text-white shadow";
  const ageText = formatMemberAgeId(member.location?.age_ms ?? null);
  label.textContent = `${member.nickname} · ${ageText}`;

  const dot = document.createElement("span");
  const bg =
    member.safety_status?.status === "need_help"
      ? "bg-[#F65A4B]"
      : member.safety_status?.status === "evacuating"
        ? "bg-[#FED41E]"
        : member.safety_status?.status === "safe"
          ? "bg-[#3C8558]"
          : "bg-[#303CEC]";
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
  dot.className =
    "size-3 rotate-45 border-2 border-white bg-[#0F0B2C] shadow";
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
  members = [],
  fixedPins = [],
  pickedPoint = null,
  interactivePick = false,
  onSelectMember,
  onMapClick,
  heightClass = "h-[340px] sm:h-[400px]",
}: CircleMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapLoadedRef = useRef(false);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;

  const [mapError, setMapError] = useState(false);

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
          center: volcano ? [volcano.lng, volcano.lat] : DEFAULT_CENTER,
          zoom: 11,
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
        });

        if (interactivePick) {
          map.getCanvas().style.cursor = "crosshair";
          map.on("click", (e) => {
            onMapClickRef.current?.(e.lngLat.lat, e.lngLat.lng);
          });
        }

        mapRef.current = map;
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
    };
  }, [interactivePick]);

  useEffect(() => {
    let cancelled = false;

    async function sync() {
      const map = mapRef.current;
      if (!map) return;
      const ml = await import("maplibre-gl");
      if (cancelled || !mapRef.current) return;

      const apply = () => {
        if (cancelled || !mapRef.current) return;

        for (const m of markersRef.current) m.remove();
        markersRef.current = [];

        const primarySrc = map.getSource("circle-radius") as
          | maplibregl.GeoJSONSource
          | undefined;
        const sectorSrc = map.getSource("circle-sectors") as
          | maplibregl.GeoJSONSource
          | undefined;

        if (volcano && primarySrc && sectorSrc) {
          primarySrc.setData(
            buildPrimaryRadiusGeoJson(
              volcano.lng,
              volcano.lat,
              volcano.primary_radius_km,
            ) as unknown as Parameters<maplibregl.GeoJSONSource["setData"]>[0],
          );
          sectorSrc.setData(
            buildSectorZonesGeoJson(
              volcano.lng,
              volcano.lat,
              volcano.zones,
            ) as unknown as Parameters<maplibregl.GeoJSONSource["setData"]>[0],
          );
        }

        const bounds = new ml.LngLatBounds();
        let pointsCount = 0;

        if (volcano) {
          const mk = new ml.Marker({
            element: makeSummitEl(volcano.name, volcano.status_label),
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
            element: makeMemberEl(
              member,
              onSelectMember ? () => onSelectMember(member) : undefined,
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

        if (!interactivePick && pointsCount >= 2) {
          map.fitBounds(bounds, {
            padding: { top: 60, bottom: 50, left: 40, right: 40 },
            maxZoom: 13,
            duration: 400,
          });
        } else if (!interactivePick && pointsCount === 1 && volcano) {
          map.flyTo({
            center: [volcano.lng, volcano.lat],
            zoom: 11,
            duration: 300,
          });
        }
      };

      if (mapLoadedRef.current) {
        apply();
      } else {
        map.once("load", apply);
      }
    }

    void sync();
    return () => {
      cancelled = true;
    };
  }, [volcano, members, fixedPins, pickedPoint, interactivePick, onSelectMember]);

  return (
    <div
      className={`relative w-full overflow-hidden rounded-[24px] border border-border bg-[#E8ECF4] shadow-sm ${heightClass}`}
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

      <div className="pointer-events-none absolute inset-x-3 bottom-2 z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 rounded-full bg-card/92 px-2.5 py-1 text-[10px] font-semibold text-foreground shadow-sm">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-[#F65A4B]" aria-hidden="true" />
            Radius larangan
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-[#303CEC]" aria-hidden="true" />
            Anggota
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rotate-45 bg-[#FED41E] ring-1 ring-[#0F0B2C]" aria-hidden="true" />
            Titik tetap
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
