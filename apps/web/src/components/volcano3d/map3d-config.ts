export type BasemapId = "osm" | "topo" | "s2" | "esri";

export interface BasemapConfig {
  id: BasemapId;
  label: string;
  tiles: string[];
  maxzoom: number;
  tileSize?: number;
  attribution: string;
}

export const BASEMAPS: readonly BasemapConfig[] = [
  {
    id: "osm",
    label: "OpenStreetMap",
    tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
    maxzoom: 19,
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL)',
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
    id: "s2",
    label: "Citra Sentinel-2 (EOX)",
    tiles: [
      "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg",
    ],
    maxzoom: 14,
    tileSize: 256,
    attribution:
      '<a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless</a> by EOX IT Services GmbH (Copernicus Sentinel data 2016 &amp; 2017), CC BY 4.0',
  },
  {
    id: "esri",
    label: "Citra Satelit (Esri)",
    tiles: [
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    ],
    maxzoom: 16,
    tileSize: 256,
    attribution:
      'Tiles © <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a> — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
  },
] as const;

export type InspectPinKind = "click" | "gps";

export interface Map3dCallbacks {
  onPick?: (lngLat: [number, number]) => void;
  onSpinChange?: (spinning: boolean) => void;
  onLoadingChange?: (loading: boolean) => void;
  onBasemapLoading?: (loading: boolean) => void;
  onBasemapError?: (previous: BasemapId) => void;
  onContextLost?: () => void;
}

