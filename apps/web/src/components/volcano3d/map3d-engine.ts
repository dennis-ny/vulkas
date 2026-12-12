import * as maplibregl from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type {
  GeoJSONSource,
  LngLatBoundsLike,
  Map as MapLibreMap,
  MapMouseEvent,
  StyleSpecification,
} from "maplibre-gl";
import type { Volcano3dItem } from "@/lib/volcano3d-api";

maplibregl.setWorkerUrl(maplibreWorkerUrl);

export type BasemapId = "s2" | "topo" | "osm";

export interface BasemapConfig {
  id: BasemapId;
  label: string;
  tiles: string[];
  maxzoom: number;
  attribution: string;
}

export const BASEMAPS: readonly BasemapConfig[] = [
  {
    id: "s2",
    label: "Citra Sentinel-2 (EOX)",
    tiles: [
      "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg",
    ],
    maxzoom: 15,
    attribution:
      '<a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless</a> by EOX IT Services GmbH (Copernicus Sentinel data 2016 &amp; 2017), CC BY 4.0',
  },
  {
    id: "topo",
    label: "Topografi (OpenTopoMap)",
    tiles: [
      "https://a.tile.opentopomap.org/{z}/{x}/{y}.png",
      "https://b.tile.opentopomap.org/{z}/{x}/{y}.png",
      "https://c.tile.opentopomap.org/{z}/{x}/{y}.png",
    ],
    maxzoom: 17,
    attribution:
      'Peta: © <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a> (CC-BY-SA) · Data: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, SRTM',
  },
  {
    id: "osm",
    label: "OpenStreetMap",
    tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
    maxzoom: 19,
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL)',
  },
] as const;

export const DEM_SOURCE = {
  type: "raster-dem" as const,
  tiles: [
    "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
  ],
  encoding: "terrarium" as const,
  tileSize: 256,
  maxzoom: 12,
  attribution:
    'Terrain: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Terrain Tiles (Mapzen/Terrarium, AWS Open Data)</a>',
};

const EMPTY_FC = {
  type: "FeatureCollection" as const,
  features: [],
};

const ORBIT_DEG_PER_PX = 0.45;
const TILT_DEG_PER_PX = 0.3;
const CLICK_TOLERANCE_PX = 3;
const GLIDE_WINDOW_MS = 160;
const ORBIT_DECEL = 1500;
const PAN_DECEL = 2500;
const GLIDE_MAX_DEG = 90;
const GLIDE_MAX_PX = 600;
const BUTTON_MASK = [1, 4, 2] as const;

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

function boundsAround(
  center: [number, number],
  halfKm: number,
): [[number, number], [number, number]] {
  const [lng, lat] = center;
  const dLat = halfKm / 111.32;
  const cosLat = Math.max(0.1, Math.cos((lat * Math.PI) / 180));
  const dLng = halfKm / (111.32 * cosLat);
  return [
    [lng - dLng, lat - dLat],
    [lng + dLng, lat + dLat],
  ];
}

function viewFor(maxExtentKm: number | null | undefined) {
  const extent = Math.max(maxExtentKm ?? 0, 1.5);
  const zoom = clamp(13.6 - Math.log2(extent / 2), 10.8, 13.6);
  return { zoom, pitch: 60, bearing: 0 };
}

function addCraterLabelIcon(map: MapLibreMap, text: string): string {
  const id = `label:crater:${text}`;
  if (map.hasImage(id)) return id;

  const ratio = Math.min(3, Math.ceil(window.devicePixelRatio || 1));
  const font =
    '700 12px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const measureCanvas = document.createElement("canvas");
  const mCtx = measureCanvas.getContext("2d");
  const textW = mCtx
    ? (() => {
        mCtx.font = font;
        return Math.ceil(mCtx.measureText(text).width);
      })()
    : text.length * 7;

  const boxW = textW + 16;
  const boxH = 22;
  const tri = 14;
  const width = boxW + 6;
  const height = boxH + tri + 6;

  const canvas = document.createElement("canvas");
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext("2d");
  if (!ctx) return id;

  ctx.scale(ratio, ratio);
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 3;
  ctx.fillStyle = "rgba(15, 11, 44, 0.92)";
  ctx.beginPath();
  ctx.roundRect(3, 3, boxW, boxH, 6);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = "#FED41E";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const base = height - 3;
  ctx.fillStyle = "#FED41E";
  ctx.beginPath();
  ctx.moveTo(width / 2 - 7, base);
  ctx.lineTo(width / 2 + 7, base);
  ctx.lineTo(width / 2, base - 12);
  ctx.closePath();
  ctx.fill();

  ctx.font = font;
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, width / 2, 3 + boxH / 2 + 0.5);

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  map.addImage(id, imgData, { pixelRatio: ratio });
  return id;
}

export interface Map3dCallbacks {
  onPick?: (lngLat: [number, number]) => void;
  onSpinChange?: (spinning: boolean) => void;
}

export interface Map3dEngine {
  readonly ready: Promise<void>;
  getMap(): MapLibreMap;
  setBasemap(id: BasemapId): void;
  setExaggeration(value: number): void;
  showVolcano(volcano: Volcano3dItem, maxExtentKm?: number | null): void;
  resetCamera(maxExtentKm?: number | null): void;
  toggleSpin(): boolean;
  stopSpin(): void;
  resize(): void;
  destroy(): void;
}

export function createMap3dEngine(
  container: HTMLElement,
  callbacks: Map3dCallbacks = {},
): Map3dEngine {
  let currentVolcano: Volcano3dItem | null = null;
  let currentExaggeration = 1.5;
  let currentBasemap: BasemapId = "s2";
  let currentCrop: [number, number, number, number] | null = null;
  let spinning = false;
  let destroyed = false;

  const initialStyle: StyleSpecification = {
    version: 8,
    sources: {
      zones: { type: "geojson", data: EMPTY_FC },
      "ash-corridor": { type: "geojson", data: EMPTY_FC },
      "ash-column": { type: "geojson", data: EMPTY_FC },
      inspect: { type: "geojson", data: EMPTY_FC },
      labels: { type: "geojson", data: EMPTY_FC },
    },
    layers: [
      {
        id: "background",
        type: "background",
        paint: { "background-color": "#0f0b2c" },
      },
      {
        id: "zones-fill",
        type: "fill",
        source: "zones",
        paint: {
          "fill-color": [
            "match",
            ["get", "kind"],
            "circle",
            "#f65a4b",
            "#f2994a",
          ],
          "fill-opacity": ["match", ["get", "kind"], "circle", 0.2, 0.24],
        },
      },
      {
        id: "zones-line",
        type: "line",
        source: "zones",
        paint: {
          "line-color": [
            "match",
            ["get", "kind"],
            "circle",
            "#f65a4b",
            "#f2994a",
          ],
          "line-width": 2.2,
        },
      },
      {
        id: "ash-corridor-fill",
        type: "fill",
        source: "ash-corridor",
        paint: { "fill-color": "#5b5049", "fill-opacity": 0.38 },
      },
      {
        id: "ash-corridor-line",
        type: "line",
        source: "ash-corridor",
        paint: {
          "line-color": "#3b332e",
          "line-width": 1.5,
          "line-dasharray": [2, 2],
        },
      },
      {
        id: "inspect-line",
        type: "line",
        source: "inspect",
        filter: ["==", "$type", "LineString"],
        paint: {
          "line-color": "#ffffff",
          "line-width": 2,
          "line-dasharray": [1.5, 1.5],
        },
      },
      {
        id: "ash-column",
        type: "fill-extrusion",
        source: "ash-column",
        paint: {
          "fill-extrusion-color": ["get", "color"],
          "fill-extrusion-base": ["get", "base"],
          "fill-extrusion-height": ["get", "top"],
          "fill-extrusion-opacity": 0.85,
          "fill-extrusion-vertical-gradient": true,
        },
      },
      {
        id: "labels",
        type: "symbol",
        source: "labels",
        layout: {
          "icon-image": ["get", "icon"],
          "icon-anchor": ["get", "anchor"],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "icon-pitch-alignment": "viewport",
          "icon-rotation-alignment": "viewport",
        },
      },
      {
        id: "inspect-pin",
        type: "symbol",
        source: "inspect",
        filter: ["==", "$type", "Point"],
        layout: {
          "icon-image": ["get", "icon"],
          "icon-anchor": ["get", "anchor"],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "icon-pitch-alignment": "viewport",
          "icon-rotation-alignment": "viewport",
        },
      },
    ],
    sky: {
      "sky-color": "#283768",
      "horizon-color": "#8ba4c9",
      "sky-horizon-blend": 0.6,
      "fog-color": "#8ba4c9",
      "fog-ground-blend": 0.95,
    },
  };

  const map = new maplibregl.Map({
    container,
    style: initialStyle,
    center: [112.92, -8.108],
    zoom: 12,
    pitch: 60,
    maxPitch: 75,
    minZoom: 10.5,
    maxZoom: 15,
    dragRotate: false,
    boxZoom: false,
    attributionControl: false,
  });

  map.addControl(new maplibregl.AttributionControl({ compact: true }), "top-right");
  map.addControl(
    new maplibregl.NavigationControl({ visualizePitch: true }),
    "top-right",
  );

  function stopSpin() {
    if (!spinning) return;
    spinning = false;
    map.stop();
    callbacks.onSpinChange?.(false);
  }

  function spinStep() {
    if (!spinning || destroyed) return;
    map.easeTo({
      bearing: map.getBearing() + 60,
      duration: 5000,
      easing: (t: number) => t,
    });
    map.once("moveend", () => {
      if (spinning && !destroyed) spinStep();
    });
  }

  function toggleSpin(): boolean {
    if (spinning) {
      stopSpin();
      return false;
    }
    spinning = true;
    callbacks.onSpinChange?.(true);
    spinStep();
    return true;
  }

  // Kontrol mouse linear + luncur halus (glide) di fase capture
  const canvasContainer = map.getCanvasContainer();
  const canvas = map.getCanvas();

  interface DragSample {
    t: number;
    dx: number;
    dy: number;
  }
  interface DragState {
    mode: "orbit" | "pan";
    button: number;
    x0: number;
    y0: number;
    x: number;
    y: number;
    moved: boolean;
    samples: DragSample[];
  }

  let drag: DragState | null = null;
  let suppressClick = false;

  function glide(
    mode: "orbit" | "pan",
    samples: DragSample[],
    releasedAt: number,
  ) {
    let anchor = 0;
    for (let i = samples.length - 1; i >= 0; i--) {
      if (releasedAt - samples[i]!.t > GLIDE_WINDOW_MS) {
        anchor = i;
        break;
      }
    }
    const moves = samples.slice(anchor + 1);
    if (moves.length === 0) return;

    const dt = Math.max(16, releasedAt - samples[anchor]!.t);
    let sumDx = 0;
    let sumDy = 0;
    for (const s of moves) {
      sumDx += s.dx;
      sumDy += s.dy;
    }
    const vx = sumDx / dt;
    const vy = sumDy / dt;

    const glideMs = (dist: number, speed: number) =>
      clamp((3000 * dist) / Math.max(1e-3, Math.abs(speed)), 250, 900);

    if (mode === "orbit") {
      const speed = vx * ORBIT_DEG_PER_PX * 1000;
      const dist = Math.min(GLIDE_MAX_DEG, (speed * speed) / (2 * ORBIT_DECEL));
      if (dist > 0.5) {
        map.easeTo({
          bearing: map.getBearing() + Math.sign(speed) * dist,
          duration: glideMs(dist, speed),
          easing: easeOutCubic,
        });
      }
    } else {
      const speed = Math.hypot(vx, vy) * 1000;
      const dist = Math.min(GLIDE_MAX_PX, (speed * speed) / (2 * PAN_DECEL));
      if (dist > 2) {
        map.panBy(
          [(-vx * 1000 * dist) / speed, (-vy * 1000 * dist) / speed],
          { duration: glideMs(dist, speed), easing: easeOutCubic },
        );
      }
    }
  }

  function endDrag() {
    if (!drag) return;
    drag = null;
    canvasContainer.classList.remove("dragging");
    window.removeEventListener("mousemove", onWindowMove, true);
    window.removeEventListener("mouseup", onWindowUp, true);
    window.removeEventListener("blur", endDrag);
  }

  function onWindowMove(e: MouseEvent) {
    if (!drag) return;
    e.stopPropagation();
    const mask = BUTTON_MASK[drag.button] ?? 1;
    if ((e.buttons & mask) === 0) {
      endDrag();
      return;
    }

    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;

    if (!drag.moved) {
      if (
        Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) <
        CLICK_TOLERANCE_PX
      ) {
        return;
      }
      drag.moved = true;
      canvasContainer.classList.add("dragging");
    }

    if (drag.mode === "orbit") {
      map.jumpTo({
        bearing: map.getBearing() + dx * ORBIT_DEG_PER_PX,
        pitch: clamp(map.getPitch() - dy * TILT_DEG_PER_PX, 0, 75),
      });
    } else {
      map.panBy([-dx, -dy], { duration: 0 });
    }

    const t = e.timeStamp;
    drag.samples.push({ t, dx, dy });
    while (drag.samples.length > 2 && t - drag.samples[1]!.t > GLIDE_WINDOW_MS) {
      drag.samples.shift();
    }
  }

  function onWindowUp(e: MouseEvent) {
    if (!drag || e.button !== drag.button) return;
    e.stopPropagation();
    const { mode, moved, samples } = drag;
    endDrag();
    suppressClick = moved;
    if (moved) {
      glide(mode, samples, e.timeStamp);
    }
  }

  const onContainerMouseMove = (e: MouseEvent) => {
    e.stopPropagation();
  };
  const onContainerContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const onContainerClick = (e: MouseEvent) => {
    if (suppressClick) {
      suppressClick = false;
      e.stopPropagation();
    }
  };
  const onContainerMouseDown = (e: MouseEvent) => {
    if (e.button !== 0 && e.button !== 2 && e.button !== 1) return;
    e.stopPropagation();
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    if (drag) return;
    stopSpin();
    map.stop();
    suppressClick = false;
    drag = {
      mode: e.button === 0 ? "orbit" : "pan",
      button: e.button,
      x0: e.clientX,
      y0: e.clientY,
      x: e.clientX,
      y: e.clientY,
      moved: false,
      samples: [{ t: e.timeStamp, dx: 0, dy: 0 }],
    };
    window.addEventListener("mousemove", onWindowMove, true);
    window.addEventListener("mouseup", onWindowUp, true);
    window.addEventListener("blur", endDrag);
  };

  canvasContainer.addEventListener("mousemove", onContainerMouseMove, true);
  canvasContainer.addEventListener("contextmenu", onContainerContextMenu, true);
  canvasContainer.addEventListener("click", onContainerClick, true);
  canvasContainer.addEventListener("mousedown", onContainerMouseDown, true);

  map.on("dragstart", stopSpin);
  map.on("wheel", stopSpin);
  map.on("touchstart", stopSpin);
  map.on("click", (e: MapMouseEvent) => {
    callbacks.onPick?.([e.lngLat.lng, e.lngLat.lat]);
  });

  function cropTiles(bounds: [number, number, number, number]) {
    if (
      currentCrop &&
      currentCrop.every((v, i) => Math.abs(v - bounds[i]!) < 1e-6)
    ) {
      return;
    }

    if (currentCrop) {
      map.setTerrain(null);
      if (map.getSource("dem")) map.removeSource("dem");
      for (const bm of BASEMAPS) {
        const layerId = `base-${bm.id}`;
        if (map.getLayer(layerId)) map.removeLayer(layerId);
        if (map.getSource(bm.id)) map.removeSource(bm.id);
      }
    }

    currentCrop = bounds;

    map.addSource("dem", {
      ...DEM_SOURCE,
      bounds,
    });

    const beforeLayer = map.getLayer("wms") ? "wms" : "zones-fill";
    for (const bm of BASEMAPS) {
      map.addSource(bm.id, {
        type: "raster",
        tiles: bm.tiles,
        tileSize: 256,
        maxzoom: bm.maxzoom,
        attribution: bm.attribution,
        bounds,
      });
      map.addLayer(
        {
          id: `base-${bm.id}`,
          type: "raster",
          source: bm.id,
          layout: {
            visibility: bm.id === currentBasemap ? "visible" : "none",
          },
        },
        beforeLayer,
      );
    }

    map.setTerrain({ source: "dem", exaggeration: currentExaggeration });
  }

  function setBasemap(id: BasemapId) {
    currentBasemap = id;
    if (!currentCrop) return;
    for (const bm of BASEMAPS) {
      const layerId = `base-${bm.id}`;
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(
          layerId,
          "visibility",
          bm.id === id ? "visible" : "none",
        );
      }
    }
  }

  function setExaggeration(value: number) {
    currentExaggeration = clamp(value, 1, 2.5);
    if (!currentCrop) return;
    map.setTerrain({ source: "dem", exaggeration: currentExaggeration });
  }

  function showVolcano(volcano: Volcano3dItem, maxExtentKm?: number | null) {
    stopSpin();
    currentVolcano = volcano;
    const center: [number, number] = [volcano.lng, volcano.lat];
    const halfKm = clamp((maxExtentKm ?? 0) + 6, 18, 25);
    const box = boundsAround(center, halfKm);
    const flatBounds: [number, number, number, number] = [
      box[0][0],
      box[0][1],
      box[1][0],
      box[1][1],
    ];

    map.setMaxBounds(null);
    map.jumpTo({ center, ...viewFor(maxExtentKm) });
    map.setMaxBounds(box as LngLatBoundsLike);
    cropTiles(flatBounds);

    const iconId = addCraterLabelIcon(map, volcano.name);
    const labelsSrc = map.getSource("labels") as GeoJSONSource | undefined;
    labelsSrc?.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: center },
          properties: { icon: iconId, anchor: "bottom" },
        },
      ],
    });
  }

  function resetCamera(maxExtentKm?: number | null) {
    if (!currentVolcano) return;
    stopSpin();
    map.easeTo({
      center: [currentVolcano.lng, currentVolcano.lat],
      ...viewFor(maxExtentKm),
      duration: 900,
    });
  }

  const ready = new Promise<void>((resolve) => {
    if (map.isStyleLoaded()) {
      resolve();
    } else {
      map.once("style.load", () => resolve());
    }
  });

  function destroy() {
    destroyed = true;
    stopSpin();
    endDrag();
    canvasContainer.removeEventListener("mousemove", onContainerMouseMove, true);
    canvasContainer.removeEventListener(
      "contextmenu",
      onContainerContextMenu,
      true,
    );
    canvasContainer.removeEventListener("click", onContainerClick, true);
    canvasContainer.removeEventListener("mousedown", onContainerMouseDown, true);
    map.remove();
  }

  return {
    ready,
    getMap: () => map,
    setBasemap,
    setExaggeration,
    showVolcano,
    resetCamera,
    toggleSpin,
    stopSpin,
    resize: () => map.resize(),
    destroy,
  };
}
