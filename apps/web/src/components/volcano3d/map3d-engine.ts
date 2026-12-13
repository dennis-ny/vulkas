import {
  circleRing,
  destination,
  DIR_SHORT,
  meanBearing,
  sectorRing,
  type CompassDirection,
} from "@vulkas/shared";
import * as maplibregl from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type {
  ErrorEvent as MapLibreErrorEvent,
  GeoJSONSource,
  LngLatBoundsLike,
  Map as MapLibreMap,
  MapMouseEvent,
  StyleSpecification,
} from "maplibre-gl";
import type {
  AshPlumeData,
  Volcano3dItem,
  Volcano3dZone,
} from "@/lib/volcano3d-api";
import {
  BASEMAPS,
  type BasemapConfig,
  type BasemapId,
  type InspectPinKind,
  type Map3dCallbacks,
} from "./map3d-config";

maplibregl.setWorkerUrl(maplibreWorkerUrl);

export { BASEMAPS };
export type { BasemapConfig, BasemapId, InspectPinKind, Map3dCallbacks };

export const DEM_SOURCE = {
  type: "raster-dem" as const,
  tiles: ["/api/volcano3d/dem/{z}/{x}/{y}.png"],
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

// Parameter tampilan asap (silakan disesuaikan sambil melihat hasilnya)
const ASH_LEVELS = 26; // jumlah irisan tinggi
const ASH_PUFFS = 84; // 2.184 butiran per kolom
const ASH_PUFFS_LOW_GPU = 36; // 936 butiran statis
const ASH_RING = Array.from({ length: 8 }, (_, i) => {
  const angle = (i * Math.PI * 2) / 8;
  return [Math.cos(angle), Math.sin(angle)] as const;
});
// Susun penampang lingkaran untuk membulatkan ujung tiap butir.
const ASH_BANDS = [
  [-1, -0.48, 0.68],
  [-0.48, 0.48, 1],
  [0.48, 1, 0.68],
] as const;
// Inti yang rapat cukup satu penampang. Pertahankan detail pada tepi yang terlihat.
const ASH_CORE_BANDS = [[-1, 1, 1]] as const;
const ASH_ANIM_INTERVAL_MS = 180;
const ASH_RISE_SECONDS = 14; // Durasi animasi visual, bukan kecepatan erupsi.

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

/** PRNG deterministik agar bentuk gumpalan stabil antar frame. */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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
  const zoom = clamp(13.2 - Math.log2(extent / 2), 10.0, 13.0);
  return { zoom, pitch: 60, bearing: 0 };
}

type LabelKind = "crater" | "circle" | "sector";

function fmtKm(km: number): string {
  return Number.isInteger(km)
    ? `${km} km`
    : `${km.toFixed(1).replace(".", ",")} km`;
}

function addLabelIcon(
  map: MapLibreMap,
  text: string,
  kind: LabelKind,
): string {
  const id = `label:${kind}:${text}`;
  if (map.hasImage(id)) return id;

  const styles: Record<
    LabelKind,
    { bg: string; fg: string; border?: string; size: number; tri: number }
  > = {
    crater: {
      bg: "rgba(15, 11, 44, 0.92)",
      fg: "#ffffff",
      border: "#FED41E",
      size: 12,
      tri: 14,
    },
    circle: {
      bg: "rgba(246, 90, 75, 0.95)",
      fg: "#ffffff",
      size: 11,
      tri: 0,
    },
    sector: {
      bg: "rgba(242, 153, 74, 0.96)",
      fg: "#0f0b2c",
      size: 11,
      tri: 0,
    },
  };

  const st = styles[kind];
  const ratio = Math.min(2, Math.ceil(window.devicePixelRatio || 1));
  const font = `700 ${st.size}px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif`;

  const measureCanvas = document.createElement("canvas");
  const mCtx = measureCanvas.getContext("2d");
  const textW = mCtx
    ? (() => {
        mCtx.font = font;
        return Math.ceil(mCtx.measureText(text).width);
      })()
    : text.length * 7;

  const boxW = textW + 14;
  const boxH = st.size + 9;
  const width = boxW + 6;
  const height = boxH + st.tri + 6;

  const canvas = document.createElement("canvas");
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext("2d");
  if (!ctx) return id;

  ctx.scale(ratio, ratio);
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 3;
  ctx.fillStyle = st.bg;
  ctx.beginPath();
  ctx.roundRect(3, 3, boxW, boxH, 6);
  ctx.fill();

  ctx.shadowBlur = 0;
  if (st.border) {
    ctx.strokeStyle = st.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  if (st.tri > 0) {
    const base = height - 3;
    ctx.fillStyle = st.border ?? "#ffffff";
    ctx.beginPath();
    ctx.moveTo(width / 2 - 7, base);
    ctx.lineTo(width / 2 + 7, base);
    ctx.lineTo(width / 2, base - 12);
    ctx.closePath();
    ctx.fill();
  }

  ctx.font = font;
  ctx.fillStyle = st.fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, width / 2, 3 + boxH / 2 + 0.5);

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  map.addImage(id, imgData, { pixelRatio: ratio });
  return id;
}

function addPinIcon(map: MapLibreMap, kind: InspectPinKind): string {
  const id = `pin:${kind}`;
  if (map.hasImage(id)) return id;

  const color = kind === "gps" ? "#be4bdb" : "#4dabf7";
  const ratio = Math.min(2, Math.ceil(window.devicePixelRatio || 1));
  const width = 24;
  const height = 32;

  const canvas = document.createElement("canvas");
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext("2d");
  if (!ctx) return id;

  ctx.scale(ratio, ratio);
  ctx.shadowColor = "rgba(0,0,0,0.7)";
  ctx.shadowBlur = 4;

  ctx.beginPath();
  ctx.moveTo(12, 30);
  ctx.arc(12, 11, 9, 0.75 * Math.PI, 0.25 * Math.PI);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(12, 11, 3, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  map.addImage(id, imgData, { pixelRatio: ratio });
  return id;
}

export interface Map3dEngine {
  readonly ready: Promise<void>;
  getMap(): MapLibreMap;
  setBasemap(id: BasemapId): void;
  setExaggeration(value: number): void;
  setLowGpuMode(enabled: boolean): void;
  showVolcano(
    volcano: Volcano3dItem,
    maxExtentKm?: number | null,
    zones?: Volcano3dZone[],
  ): void;
  updateVolcanoZones(
    maxExtentKm: number | null | undefined,
    zones: Volcano3dZone[],
  ): void;
  setZones(zones: Volcano3dZone[]): void;
  setAsh(ash: AshPlumeData | null): void;
  setInspect(lngLat: [number, number], kind: InspectPinKind): void;
  clearInspect(): void;
  setWms(layerName: string | null, onError?: () => void): void;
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
  const defaultPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  let currentVolcano: Volcano3dItem | null = null;
  let currentExaggeration = 1.5;
  let currentBasemap: BasemapId = "osm";
  let currentCrop: [number, number, number, number] | null = null;
  const loadedBasemaps = new Set<BasemapId>();
  let ashState: AshPlumeData | null = null;
  let currentWmsLayer: string | null = null;
  let currentWmsOnError: (() => void) | undefined;
  let activeWmsErrorListener: ((e: MapLibreErrorEvent & { sourceId?: string }) => void) | null =
    null;
  let spinning = false;
  let lowGpu = false;
  let destroyed = false;
  let exagTimer: number | null = null;
  let spinTimer: number | null = null;
  let loadingGen = 0;

  function markLoadingStart() {
    const gen = ++loadingGen;
    callbacks.onLoadingChange?.(true);
    map.once("idle", () => {
      if (!destroyed && gen === loadingGen) {
        callbacks.onLoadingChange?.(false);
      }
    });
  }

  // State animasi asap
  let ashPhase = 0;
  let ashTimer: number | null = null;

  const initialStyle: StyleSpecification = {
    version: 8,
    // Pencahayaan lembut & seragam agar permukaan atas asap tidak belang
    light: {
      anchor: "viewport",
      color: "#ffffff",
      intensity: 0.15,
      position: [1.15, 210, 60],
    },
    sources: {
      "crop-mask": { type: "geojson", data: EMPTY_FC },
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
        id: "crop-mask-fill",
        type: "fill",
        source: "crop-mask",
        filter: ["==", "$type", "Polygon"],
        paint: {
          "fill-color": "#0f0b2c",
          "fill-opacity": 1,
        },
      },
      {
        id: "crop-mask-border",
        type: "line",
        source: "crop-mask",
        filter: ["==", "$type", "LineString"],
        paint: {
          "line-color": "#4f59f2",
          "line-width": 2,
          "line-opacity": 0.85,
        },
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
        paint: {
          "fill-color": "#60646b",
          "fill-opacity": 0.22,
        },
      },
      {
        id: "ash-corridor-line",
        type: "line",
        source: "ash-corridor",
        paint: {
          "line-color": "#60646b",
          "line-opacity": 0.6,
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
          "fill-extrusion-opacity": 1,
          "fill-extrusion-vertical-gradient": false,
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
      "sky-color": "#1a1545",
      "horizon-color": "#0f0b2c",
      "sky-horizon-blend": 0.55,
      "fog-color": "#0f0b2c",
      "fog-ground-blend": 0.9,
    },
  };

  const map = new maplibregl.Map({
    container,
    style: initialStyle,
    center: [112.92, -8.108],
    zoom: 12,
    pitch: 60,
    maxPitch: 75,
    minZoom: 9.2,
    maxZoom: 15,
    pixelRatio: defaultPixelRatio,
    fadeDuration: 0,
    refreshExpiredTiles: false,
    maxTileCacheSize: 64,
    dragRotate: false,
    boxZoom: false,
    attributionControl: false,
  });

  map.addControl(new maplibregl.AttributionControl({ compact: true }), "top-right");
  if (typeof window !== "undefined" && window.innerWidth < 768) {
    const collapseMobileAttrib = () => {
      const attrib = container.querySelector(".maplibregl-ctrl-attrib");
      if (attrib) {
        attrib.removeAttribute("open");
        attrib.classList.remove("maplibregl-compact-show");
      }
    };
    collapseMobileAttrib();
    map.once("load", collapseMobileAttrib);
    map.once("styledata", collapseMobileAttrib);
  }
  map.addControl(
    new maplibregl.NavigationControl({ visualizePitch: true }),
    "top-right",
  );

  const SPIN_DEG_PER_SEC = 12;
  const SPIN_MAX_MS = 60_000;

  function stopSpin() {
    if (spinTimer !== null) {
      window.clearInterval(spinTimer);
      spinTimer = null;
    }
    if (!spinning) return;
    spinning = false;
    map.stop();
    callbacks.onSpinChange?.(false);
  }

  function startSpin() {
    if (spinTimer !== null) {
      window.clearInterval(spinTimer);
      spinTimer = null;
    }
    const fps = lowGpu ? 20 : 30;
    const step = SPIN_DEG_PER_SEC / fps;
    const startedAt = performance.now();
    spinTimer = window.setInterval(() => {
      if (destroyed || performance.now() - startedAt > SPIN_MAX_MS) {
        stopSpin();
        return;
      }
      map.jumpTo({ bearing: map.getBearing() + step });
    }, 1000 / fps);
  }

  function toggleSpin(): boolean {
    if (spinning) {
      stopSpin();
      return false;
    }
    spinning = true;
    callbacks.onSpinChange?.(true);
    startSpin();
    return true;
  }

  const onVisibilityChange = () => {
    if (document.hidden) stopSpin();
  };
  document.addEventListener("visibilitychange", onVisibilityChange);

  const intersectionObserver =
    typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(
          (entries) => {
            if (entries.some((entry) => !entry.isIntersecting)) {
              stopSpin();
            }
          },
          { threshold: 0.05 },
        )
      : null;
  intersectionObserver?.observe(container);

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
  let dragRafId: number | null = null;
  let pendingDx = 0;
  let pendingDy = 0;

  function flushDragFrame() {
    dragRafId = null;
    if (!drag || (pendingDx === 0 && pendingDy === 0)) return;
    const dx = pendingDx;
    const dy = pendingDy;
    pendingDx = 0;
    pendingDy = 0;

    if (drag.mode === "orbit") {
      map.jumpTo({
        bearing: map.getBearing() + dx * ORBIT_DEG_PER_PX,
        pitch: clamp(map.getPitch() - dy * TILT_DEG_PER_PX, 0, 75),
      });
    } else {
      map.panBy([-dx, -dy], { duration: 0 });
    }
  }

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
    if (dragRafId !== null) {
      window.cancelAnimationFrame(dragRafId);
      dragRafId = null;
    }
    pendingDx = 0;
    pendingDy = 0;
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

    // Gabungkan semua event mousemove dalam 1 frame 60Hz agar tidak memicu jumpTo/panBy 125–1000x/detik
    pendingDx += dx;
    pendingDy += dy;
    if (dragRafId === null) {
      dragRafId = window.requestAnimationFrame(flushDragFrame);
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

  const onCanvasContextLost = (e: Event) => {
    e.preventDefault();
    stopSpin();
    callbacks.onContextLost?.();
  };
  canvas.addEventListener("webglcontextlost", onCanvasContextLost);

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

  function basemapOptions(bm: BasemapConfig) {
    if (lowGpu && (bm.id === "s2" || bm.id === "esri")) {
      return {
        tileSize: 512,
        maxzoom: bm.id === "s2" ? 13 : 12,
      };
    }
    return {
      tileSize: bm.tileSize ?? 256,
      maxzoom: bm.maxzoom,
    };
  }

  let cancelTransition: ((restore?: boolean) => void) | undefined;

  function clearLoadedBasemaps() {
    cancelTransition?.();
    for (const bmId of loadedBasemaps) {
      const layerId = `base-${bmId}`;
      if (map.getLayer(layerId)) map.removeLayer(layerId);
      if (map.getSource(bmId)) map.removeSource(bmId);
    }
    loadedBasemaps.clear();
  }

  function ensureBasemapLoaded(id: BasemapId) {
    if (!currentCrop || loadedBasemaps.has(id)) return;
    const bm = BASEMAPS.find((b) => b.id === id);
    if (!bm) return;

    const { tileSize, maxzoom } = basemapOptions(bm);
    const beforeLayer = map.getLayer("hillshade")
      ? "hillshade"
      : map.getLayer("wms")
        ? "wms"
        : "crop-mask-fill";
    map.addSource(bm.id, {
      type: "raster",
      tiles: bm.tiles,
      tileSize,
      maxzoom,
      attribution: bm.attribution,
      bounds: currentCrop,
    });
    // Kurangi detail di horizon tanpa menurunkan resolusi area dekat kamera.
    if (id !== "osm") map.setSourceTileLodParams(4, lowGpu ? 1.5 : 2, id);
    map.addLayer(
      {
        id: `base-${bm.id}`,
        type: "raster",
        source: bm.id,
        layout: {
          visibility: bm.id === currentBasemap ? "visible" : "none",
        },
        paint: {
          "raster-fade-duration": 0,
          "raster-contrast": id === "s2" || id === "esri" ? 0.09 : 0,
        },
      },
      beforeLayer,
    );
    loadedBasemaps.add(id);
  }

  function addHillshade() {
    if (lowGpu) return;
    map.addLayer(
      {
        id: "hillshade",
        type: "hillshade",
        source: "dem",
        paint: {
          "hillshade-exaggeration": 0.25,
          "hillshade-shadow-color": "#000000",
          "hillshade-highlight-color": "#ffffff",
          "hillshade-accent-color": "#000000",
          "hillshade-illumination-anchor": "map",
        },
      },
      map.getLayer("wms") ? "wms" : "crop-mask-fill",
    );

  }

  function cropTiles(bounds: [number, number, number, number]) {
    if (
      currentCrop &&
      currentCrop.every((v, i) => Math.abs(v - bounds[i]!) < 1e-6)
    ) {
      return;
    }

    if (currentCrop) {
      map.setTerrain(null);
      if (map.getLayer("hillshade")) map.removeLayer("hillshade");
      if (map.getSource("dem")) map.removeSource("dem");
      clearLoadedBasemaps();
    }

    currentCrop = bounds;
    markLoadingStart();

    map.addSource("dem", {
      ...DEM_SOURCE,
      bounds,
      maxzoom: lowGpu ? 11 : DEM_SOURCE.maxzoom,
    });

    // Lazy-add: hanya muat basemap yang sedang aktif saat ini
    ensureBasemapLoaded(currentBasemap);

    map.setTerrain({ source: "dem", exaggeration: currentExaggeration });
    addHillshade();

    if (currentWmsLayer) {
      setWms(currentWmsLayer, currentWmsOnError);
    }
  }

  function setZones(zones: Volcano3dZone[]) {
    if (!currentVolcano) return;
    const center: [number, number] = [currentVolcano.lng, currentVolcano.lat];
    const zoneFeatures: Array<{
      type: "Feature";
      geometry: { type: "Polygon"; coordinates: number[][][] };
      properties: { kind: "circle" | "sector"; radius_km: number };
    }> = [];
    const labelFeatures: Array<{
      type: "Feature";
      geometry: { type: "Point"; coordinates: [number, number] };
      properties: { icon: string; anchor: "bottom" | "center" };
    }> = [
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: center },
        properties: {
          icon: addLabelIcon(map, currentVolcano.name, "crater"),
          anchor: "bottom",
        },
      },
    ];

    for (const z of zones) {
      if (!Number.isFinite(z.radius_km) || z.radius_km <= 0) continue;

      if (z.type === "circle") {
        const ring = circleRing(center, z.radius_km, 64).map(([lng, lat]) => [
          lng,
          lat,
        ]);
        zoneFeatures.push({
          type: "Feature",
          geometry: { type: "Polygon", coordinates: [ring] },
          properties: { kind: "circle", radius_km: z.radius_km },
        });
        if (labelFeatures.length <= 8) {
          const [lng, lat] = destination(center, z.radius_km, 0);
          labelFeatures.push({
            type: "Feature",
            geometry: { type: "Point", coordinates: [lng, lat] },
            properties: {
              icon: addLabelIcon(map, `Radius ${fmtKm(z.radius_km)}`, "circle"),
              anchor: "center",
            },
          });
        }
      } else if (z.type === "sector" && z.arcs && z.arcs.length > 0) {
        for (const arc of z.arcs) {
          const ring = sectorRing(
            center,
            z.radius_km,
            arc.from,
            arc.to,
            3,
          ).map(([lng, lat]) => [lng, lat]);
          zoneFeatures.push({
            type: "Feature",
            geometry: { type: "Polygon", coordinates: [ring] },
            properties: { kind: "sector", radius_km: z.radius_km },
          });
        }

        if (labelFeatures.length <= 8) {
          const firstArc = z.arcs[0]!;
          const midBearing = (firstArc.from + firstArc.to) / 2;
          const [lng, lat] = destination(center, z.radius_km, midBearing);
          const shortDirs = (z.directions ?? [])
            .map((d) => DIR_SHORT[d as CompassDirection] ?? d.toUpperCase())
            .filter(Boolean)
            .join("/");
          const labelText = shortDirs
            ? `${shortDirs} ${fmtKm(z.radius_km)}`
            : `Sektor ${fmtKm(z.radius_km)}`;
          labelFeatures.push({
            type: "Feature",
            geometry: { type: "Point", coordinates: [lng, lat] },
            properties: {
              icon: addLabelIcon(map, labelText, "sector"),
              anchor: "center",
            },
          });
        }
      }
    }

    const zonesSrc = map.getSource("zones") as GeoJSONSource | undefined;
    zonesSrc?.setData({
      type: "FeatureCollection",
      features: zoneFeatures,
    });

    const labelsSrc = map.getSource("labels") as GeoJSONSource | undefined;
    labelsSrc?.setData({
      type: "FeatureCollection",
      features: labelFeatures,
    });
  }

  function setWms(layerName: string | null, onError?: () => void) {
    if (activeWmsErrorListener) {
      map.off("error", activeWmsErrorListener);
      activeWmsErrorListener = null;
    }
    if (map.getLayer("wms")) map.removeLayer("wms");
    if (map.getSource("wms")) map.removeSource("wms");

    const trimmed = layerName?.trim() || null;
    currentWmsLayer = trimmed;
    currentWmsOnError = onError;
    if (!trimmed) return;

    map.addSource("wms", {
      type: "raster",
      tiles: [
        `/api/volcano3d/wms?layers=${encodeURIComponent(trimmed)}&bbox={bbox-epsg-3857}`,
      ],
      tileSize: 256,
      attribution: "Layer WMS: MAGMA Indonesia, PVMBG",
      bounds: currentCrop ?? undefined,
    });

    map.addLayer(
      {
        id: "wms",
        type: "raster",
        source: "wms",
        paint: {
          "raster-opacity": 0.65,
          "raster-fade-duration": 0,
        },
      },
      "crop-mask-fill",
    );

    activeWmsErrorListener = (e) => {
      if (e.sourceId === "wms") {
        onError?.();
      }
    };
    map.on("error", activeWmsErrorListener);
  }

  function setBasemap(id: BasemapId) {
    if (currentBasemap === id) return;
    cancelTransition?.(true);
    if (currentBasemap === id) return;
    const previous = currentBasemap;
    currentBasemap = id;
    if (!currentCrop) return;
    ensureBasemapLoaded(id);
    const target = `base-${id}`;
    const anchor = map.getLayer("hillshade") ? "hillshade"
      : map.getLayer("wms") ? "wms" : "crop-mask-fill";
    map.moveLayer(target, anchor);
    map.setLayoutProperty(target, "visibility", "visible");

    // Pertahankan peta lama di bawah tile baru, termasuk saat kembali ke cache.
    let hadError = false;
    const onTileError = (event: MapLibreErrorEvent & { sourceId?: string }) => {
      if (event.sourceId === id) hadError = true;
    };
    const finish = (restore = false) => {
      window.clearTimeout(timeout);
      map.off("render", checkReady);
      map.off("error", onTileError);
      cancelTransition = undefined;
      if (restore) currentBasemap = previous;
      map.setLayoutProperty(restore ? target : `base-${previous}`, "visibility", "none");
      callbacks.onBasemapLoading?.(false);
    };
    const settle = () => {
      finish(hadError);
      if (hadError) callbacks.onBasemapError?.(previous);
    };
    const checkReady = () => {
      if (map.isSourceLoaded(id)) settle();
    };
    const timeout = window.setTimeout(settle, 15000);
    cancelTransition = finish;
    callbacks.onBasemapLoading?.(true);
    map.on("error", onTileError);
    map.on("render", checkReady);
  }

  function reloadDem() {
    if (!currentCrop) return;
    markLoadingStart();
    map.setTerrain(null);
    if (map.getLayer("hillshade")) map.removeLayer("hillshade");
    if (map.getSource("dem")) map.removeSource("dem");
    map.addSource("dem", {
      ...DEM_SOURCE,
      bounds: currentCrop,
      maxzoom: lowGpu ? 11 : DEM_SOURCE.maxzoom,
    });
    map.setTerrain({ source: "dem", exaggeration: currentExaggeration });
    addHillshade();
  }

  function setLowGpuMode(enabled: boolean) {
    if (lowGpu === enabled) return;
    lowGpu = enabled;
    if (enabled) stopAshAnim();
    else if (ashState) startAshAnim();
    map.setPixelRatio(enabled ? 1 : defaultPixelRatio);
    map.setMaxPitch(enabled ? 60 : 75);
    if (ashState) refreshAsh();
    if (spinTimer !== null) startSpin();
    if (currentCrop) {
      clearLoadedBasemaps();
      ensureBasemapLoaded(currentBasemap);
      reloadDem();
    }
  }

  function elevationAt(p: [number, number]): number | null {
    try {
      const val = map.queryTerrainElevation(p);
      return typeof val === "number" && Number.isFinite(val) && val > 0
        ? val
        : null;
    } catch {
      return null;
    }
  }

  function startAshAnim() {
    if (ashTimer !== null || lowGpu || destroyed) return;
    let lastFrame = performance.now();
    let pending = false;
    ashTimer = window.setInterval(() => {
      if (pending || lowGpu || destroyed || !ashState || document.hidden) return;
      const now = performance.now();
      ashPhase += Math.min((now - lastFrame) / 1000, 0.6);
      lastFrame = now;
      // Tunggu pembaruan GeoJSON sebelumnya, tanpa menunggu semua tile peta.
      pending = true;
      Promise.resolve(refreshAsh(true)).finally(() => {
        pending = false;
      });
    }, ASH_ANIM_INTERVAL_MS);
  }

  function stopAshAnim() {
    if (ashTimer === null) return;
    window.clearInterval(ashTimer);
    ashTimer = null;
  }

  function refreshAsh(animationFrame = false) {
    const colSrc = map.getSource("ash-column") as GeoJSONSource | undefined;
    const corSrc = map.getSource("ash-corridor") as GeoJSONSource | undefined;
    if (!colSrc || !corSrc) return;

    if (!ashState || !currentVolcano || ashState.above_summit_m <= 0) {
      colSrc.setData(EMPTY_FC);
      corSrc.setData(EMPTY_FC);
      return;
    }

    const center: [number, number] = [currentVolcano.lng, currentVolcano.lat];
    const h = ashState.above_summit_m;
    const wind = meanBearing(ashState.bearings);
    const maxDriftM = wind
      ? Math.min(5000, Math.max(400, h * 2.2)) * Math.max(0.35, wind.strength)
      : 0;
    const rBase = 110;
    const rTop = Math.min(1600, Math.max(260, h * 0.45));
    const craterElev = elevationAt(center);

    type AshFeature = {
      type: "Feature";
      geometry: { type: "Polygon"; coordinates: number[][][] };
      properties: { base: number; top: number; color: string };
    };
    const core: AshFeature[] = [];
    const count = lowGpu ? ASH_PUFFS_LOW_GPU : ASH_PUFFS;
    // Proyeksi lokal untuk lingkaran kecil di sekitar kawah.
    const latPerKm = 1 / 111.32;
    const lngPerKm = latPerKm / Math.cos((center[1] * Math.PI) / 180);

    for (let i = 0; i < ASH_LEVELS; i++) {
      // Tiap irisan naik mengikuti lengkungan angin lalu muncul lagi di kawah.
      const fm = ((i + 0.5) / ASH_LEVELS + ashPhase / ASH_RISE_SECONDS) % 1;
      const f0 = Math.max(0, fm - 0.5 / ASH_LEVELS);
      const f1 = Math.min(1, fm + 0.5 / ASH_LEVELS);

      const c: [number, number] = wind
        ? [
            ...destination(
              center,
              (maxDriftM * fm ** 1.8) / 1000,
              wind.bearing,
            ),
          ]
        : center;
      const cElev = elevationAt(c);
      const lift =
        craterElev !== null && cElev !== null ? craterElev - cElev : 0;
      const base = Math.max(0, h * f0 * currentExaggeration + lift);
      const top = h * f1 * currentExaggeration + lift;
      if (top <= base) continue;

      // Profil: batang sempit di bawah, melebar bergelombang, tudung di puncak
      const billow = 1 + 0.22 * fm * Math.sin(fm * 11 + ashPhase * 0.5);
      const cap = fm > 0.85 ? 1 + (fm - 0.85) * 2.2 : 1;
      const radiusKm =
        ((rBase + (rTop - rBase) * fm ** 0.75) * billow * cap) / 1000;

      // Warna: coklat-abu gelap di bawah, abu kebiruan terang di atas
      const g = Math.round(46 + 76 * fm);
      const taper = Math.min(1, (1 - fm) * 12);
      for (let p = 0; p < count; p++) {
        const rnd = mulberry32(i * ASH_PUFFS + p + 1);
        // Spiral sudut emas mengisi pusat dan menyisakan butiran lepas di tepi.
        const spread = Math.sqrt((p + rnd()) / count);
        const phase = ashPhase * 1.6 + rnd() * Math.PI * 2;
        const angle = p * 2.399963 + i * 1.7 + 0.22 * Math.sin(phase);
        const offset = radiusKm * spread * (1 + 0.18 * Math.cos(phase));
        const x = c[0] + Math.cos(angle) * offset * lngPerKm;
        const y = c[1] + Math.sin(angle) * offset * latPerKm;
        const radius =
          radiusKm * (0.055 + 0.085 * rnd()) *
          (1 - 0.35 * spread) * (lowGpu ? 1.5 : 1) * taper;

        // Variasikan tinggi dan rona agar butiran tidak menyatu menjadi cakram.
        const mid = base + (top - base) * (0.1 + 0.8 * rnd() + 0.1 * Math.sin(phase));
        const half = Math.min(radius * 960, (top - base) * 0.9);
        const shade = g + Math.round((rnd() - 0.5) * 32);
        const color = `rgb(${shade + Math.round(8 * (1 - fm))}, ${shade}, ${shade + Math.round(4 * fm)})`;
        const bands = spread < 0.78 ? ASH_CORE_BANDS : ASH_BANDS;
        for (const [from, to, scale] of bands) {
          const bottom = Math.max(0, mid + from * half);
          const ceiling = Math.min(h * currentExaggeration + lift, mid + to * half);
          if (ceiling <= bottom) continue;
          const ring = ASH_RING.map(([dx, dy]) => [
            x + dx * radius * scale * lngPerKm,
            y + dy * radius * scale * latPerKm,
          ]);
          ring.push(ring[0]!);
          core.push({
            type: "Feature",
            geometry: { type: "Polygon", coordinates: [ring] },
            properties: { base: bottom, top: ceiling, color },
          });
        }
      }
    }

    const update = colSrc.setData({ type: "FeatureCollection", features: core });
    if (animationFrame) return update;

    const corridorKm = Math.min(16, Math.max(3, (h / 1000) * 6));
    const corFeatures = ashState.bearings.map((b) => {
      const ring = sectorRing(center, corridorKm, b - 15, b + 15, 3).map(
        ([lng, lat]) => [lng, lat],
      );
      return {
        type: "Feature" as const,
        geometry: { type: "Polygon" as const, coordinates: [ring] },
        properties: {},
      };
    });

    corSrc.setData({ type: "FeatureCollection", features: corFeatures });
  }

  function setAsh(ash: AshPlumeData | null) {
    ashState = ash && ash.above_summit_m > 0 ? ash : null;
    refreshAsh();
    if (ashState) {
      startAshAnim();
    } else {
      stopAshAnim();
    }
  }

  function setInspect(lngLat: [number, number], kind: InspectPinKind) {
    const src = map.getSource("inspect") as GeoJSONSource | undefined;
    if (!src || !currentVolcano) return;

    const center: [number, number] = [currentVolcano.lng, currentVolcano.lat];
    const iconId = addPinIcon(map, kind);

    src.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: [center, lngLat],
          },
          properties: {},
        },
        {
          type: "Feature",
          geometry: {
            type: "Point",
            coordinates: lngLat,
          },
          properties: {
            icon: iconId,
            anchor: "bottom",
          },
        },
      ],
    });
  }

  function clearInspect() {
    const src = map.getSource("inspect") as GeoJSONSource | undefined;
    src?.setData(EMPTY_FC);
  }

  function setExaggeration(value: number) {
    currentExaggeration = clamp(value, 1, 2.5);
    if (!currentCrop) return;
    if (exagTimer !== null) window.clearTimeout(exagTimer);
    exagTimer = window.setTimeout(() => {
      exagTimer = null;
      if (destroyed || !currentCrop) return;
      map.setTerrain({ source: "dem", exaggeration: currentExaggeration });
      refreshAsh();
    }, 150);
  }

  function updateCropMask(visualBounds: [number, number, number, number]) {
    const src = map.getSource("crop-mask") as GeoJSONSource | undefined;
    if (!src) return;
    const [w, s, e, n] = visualBounds;
    // Poligon dunia dengan lubang kotak presisi [w, s, e, n] + garis tepi kotak rapi
    const worldRing = [
      [-180, -85],
      [180, -85],
      [180, 85],
      [-180, 85],
      [-180, -85],
    ];
    const holeRing = [
      [w, s],
      [w, n],
      [e, n],
      [e, s],
      [w, s],
    ];
    const borderLine = [
      [w, s],
      [e, s],
      [e, n],
      [w, n],
      [w, s],
    ];

    src.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: {
            type: "Polygon",
            coordinates: [worldRing, holeRing],
          },
          properties: {},
        },
        {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: borderLine,
          },
          properties: {},
        },
      ],
    });
  }

  function showVolcano(
    volcano: Volcano3dItem,
    maxExtentKm?: number | null,
    zones: Volcano3dZone[] = [],
  ) {
    if (import.meta.env.DEV) {
      const t0 = performance.now();
      map.once("idle", () =>
        console.log("[3d] medan siap:", Math.round(performance.now() - t0), "ms"),
      );
    }
    markLoadingStart();
    stopSpin();
    currentVolcano = volcano;
    const center: [number, number] = [volcano.lng, volcano.lat];
    // Kotak visual presisi (±26–30 km), sedangkan tile DEM+basemap diberi margin +2.5 km agar pinggiran 100% terisi tanpa narik ring tile berlebih
    const visualHalfKm = clamp(Math.max(26, (maxExtentKm ?? 0) + 8), 26, 30);
    const visualBox = boundsAround(center, visualHalfKm);
    const tileBox = boundsAround(center, visualHalfKm + 2.5);
    const visualFlat: [number, number, number, number] = [
      visualBox[0][0],
      visualBox[0][1],
      visualBox[1][0],
      visualBox[1][1],
    ];
    const tileFlat: [number, number, number, number] = [
      tileBox[0][0],
      tileBox[0][1],
      tileBox[1][0],
      tileBox[1][1],
    ];

    map.setMaxBounds(null);
    map.jumpTo({ center, ...viewFor(maxExtentKm) });
    map.setMaxBounds(visualBox as LngLatBoundsLike);
    cropTiles(tileFlat);
    updateCropMask(visualFlat);
    setZones(zones);
    setAsh(null);
    clearInspect();
  }

  /** Perbarui zona & zoom kamera tanpa membongkar ulang DEM/basemap saat detail gunung tiba. */
  function updateVolcanoZones(
    maxExtentKm: number | null | undefined,
    zones: Volcano3dZone[],
  ) {
    if (!currentVolcano) return;
    setZones(zones);
    const target = viewFor(maxExtentKm);
    if (Math.abs(map.getZoom() - target.zoom) > 0.25) {
      map.jumpTo({
        center: [currentVolcano.lng, currentVolcano.lat],
        zoom: target.zoom,
      });
    }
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
    cancelTransition?.();
    destroyed = true;
    if (exagTimer !== null) {
      window.clearTimeout(exagTimer);
      exagTimer = null;
    }
    document.removeEventListener("visibilitychange", onVisibilityChange);
    intersectionObserver?.disconnect();
    stopAshAnim();
    stopSpin();
    endDrag();
    canvas.removeEventListener("webglcontextlost", onCanvasContextLost);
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
    setLowGpuMode,
    showVolcano,
    updateVolcanoZones,
    setZones,
    setAsh,
    setInspect,
    clearInspect,
    setWms,
    resetCamera,
    toggleSpin,
    stopSpin,
    resize: () => map.resize(),
    destroy,
  };
}