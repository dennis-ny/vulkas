import { INDONESIA_BOUNDS } from "@vulkas/shared";
import {
  Database,
  Loader2,
  MapPin,
  Mountain,
  PanelRightClose,
  PanelRightOpen,
  Radio,
  RotateCcw,
  RotateCw,
  Search,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AttributionFooter,
  VolcanoLevelBadge,
  type DataSourceMode,
  type VolcanoLevel,
} from "@/components/shared";
import { Badge, Button } from "@/components/ui";
import {
  fetchVolcano3dDetail,
  fetchVolcano3dList,
  fetchVolcano3dLocation,
  type AshPlumeData,
  type Volcano3dDetail,
  type Volcano3dItem,
  type Volcano3dMeta,
} from "@/lib/volcano3d-api";
import { cn } from "@/lib/utils";
import {
  BASEMAPS,
  type BasemapId,
  type InspectPinKind,
} from "./map3d-config";
import type { Map3dEngine } from "./map3d-engine";
import {
  Volcano3dInspector,
  type InspectedPointState,
} from "./Volcano3dInspector";
import { Volcano3dObservatoryTabs } from "./Volcano3dObservatoryTabs";
import {
  Volcano3dTimeline,
  type AshChipInfo,
  type TimelineMode,
} from "./Volcano3dTimeline";

const LEVEL_GROUPS: readonly { level: VolcanoLevel; label: string }[] = [
  { level: 4, label: "Level IV — Awas" },
  { level: 3, label: "Level III — Siaga" },
  { level: 2, label: "Level II — Waspada" },
  { level: 1, label: "Level I — Normal" },
];

function isInIndonesia(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= INDONESIA_BOUNDS.minLat &&
    lat <= INDONESIA_BOUNDS.maxLat &&
    lng >= INDONESIA_BOUNDS.minLng &&
    lng <= INDONESIA_BOUNDS.maxLng
  );
}

const LOW_GPU_STORAGE_KEY = "vulkas:3d:lowGpu";

function supportsWebGL2(): boolean {
  if (typeof document === "undefined") return true;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

function readInitialLowGpuState(): { enabled: boolean; autoDetected: boolean } {
  if (typeof window === "undefined") {
    return { enabled: false, autoDetected: false };
  }
  try {
    const saved = window.localStorage.getItem(LOW_GPU_STORAGE_KEY);
    if (saved === "true" || saved === "false") {
      return { enabled: saved === "true", autoDetected: false };
    }
  } catch {
    // Abaikan jika localStorage tidak tersedia
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const lowMem = typeof nav.deviceMemory === "number" && nav.deviceMemory <= 4;
  const lowCpu =
    typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 4;
  if (lowMem || lowCpu) {
    return { enabled: true, autoDetected: true };
  }
  return { enabled: false, autoDetected: false };
}

function readQueryParams(): {
  code: string | null;
  embed: boolean;
  mode: TimelineMode;
  lat: number | null;
  lng: number | null;
} {
  if (typeof window === "undefined") {
    return { code: null, embed: false, mode: "live", lat: null, lng: null };
  }
  const params = new URLSearchParams(window.location.search);
  const rawCode = params.get("code")?.trim().toUpperCase() || null;
  const embed = params.get("embed") === "1";
  const mode: TimelineMode =
    params.get("mode") === "replay" ? "replay" : "live";
  const rawLat = params.get("lat");
  const rawLng = params.get("lng");
  const parsedLat = rawLat !== null ? Number(rawLat) : Number.NaN;
  const parsedLng = rawLng !== null ? Number(rawLng) : Number.NaN;
  const validCoords = isInIndonesia(parsedLat, parsedLng);
  return {
    code: rawCode,
    embed,
    mode,
    lat: validCoords ? parsedLat : null,
    lng: validCoords ? parsedLng : null,
  };
}

export function Volcano3dPage() {
  const {
    code: initialCode,
    embed,
    mode: initialTimelineMode,
    lat: initialLat,
    lng: initialLng,
  } = useMemo(readQueryParams, []);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Map3dEngine | null>(null);
  const inspectAbortRef = useRef<AbortController | null>(null);
  const initialCoordsAppliedRef = useRef(false);
  const detailCacheRef = useRef(
    new Map<string, { data: Volcano3dDetail; meta: Volcano3dMeta }>(),
  );
  const onPickRef = useRef<(lngLat: [number, number]) => void>(() => {});

  const [volcanoes, setVolcanoes] = useState<Volcano3dItem[]>([]);
  const [selectedCode, setSelectedCode] = useState<string>(initialCode ?? "SMR");
  const [search, setSearch] = useState("");
  const [detail, setDetail] = useState<Volcano3dDetail | null>(null);
  const [meta, setMeta] = useState<Volcano3dMeta | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const initialLowGpu = useMemo(readInitialLowGpuState, []);
  const [basemap, setBasemap] = useState<BasemapId>("osm");
  const [exaggeration, setExaggeration] = useState<number>(1.5);
  const [lowGpuMode, setLowGpuMode] = useState(initialLowGpu.enabled);
  const [lowGpuAutoNotice, setLowGpuAutoNotice] = useState(
    initialLowGpu.autoDetected,
  );
  const [spinning, setSpinning] = useState(false);
  const [panelOpen, setPanelOpen] = useState(!embed);
  const [webglUnsupported, setWebglUnsupported] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [engineKey, setEngineKey] = useState(0);

  const [wmsEnabled, setWmsEnabled] = useState(false);
  const [wmsLayerInput, setWmsLayerInput] = useState(
    "stakeholder_pvmbg:Jabar_Zonasi",
  );
  const [wmsErrorCount, setWmsErrorCount] = useState(0);
  const [ashChip, setAshChip] = useState<AshChipInfo | null>(null);
  const [inspectedPoint, setInspectedPoint] =
    useState<InspectedPointState | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [detailReloadKey, setDetailReloadKey] = useState(0);
  const [engineReady, setEngineReady] = useState(false);
  const [terrainLoading, setTerrainLoading] = useState(true);
  const [basemapError, setBasemapError] = useState(false);
  const [basemapLoading, setBasemapLoading] = useState(false);

  const basemapRef = useRef<BasemapId>(basemap);
  basemapRef.current = basemap;
  const exaggerationRef = useRef<number>(exaggeration);
  exaggerationRef.current = exaggeration;
  const lowGpuModeRef = useRef<boolean>(lowGpuMode);
  lowGpuModeRef.current = lowGpuMode;
  const wmsEnabledRef = useRef<boolean>(wmsEnabled);
  wmsEnabledRef.current = wmsEnabled;
  const wmsLayerInputRef = useRef<string>(wmsLayerInput);
  wmsLayerInputRef.current = wmsLayerInput;
  const lastAshRef = useRef<AshPlumeData | null>(null);
  const lastInspectRef = useRef<{ lngLat: [number, number]; kind: InspectPinKind } | null>(null);

  const inspectPoint = useCallback(
    (lngLat: [number, number], kind: InspectPinKind) => {
      const [lng, lat] = lngLat;
      if (!isInIndonesia(lat, lng)) {
        setGpsError(
          "Koordinat berada di luar wilayah Indonesia (lat -11.5..6.5, lng 94.5..141.5).",
        );
        return;
      }
      setGpsError(null);
      setPanelOpen(true);
      lastInspectRef.current = { lngLat: [lng, lat], kind };

      const engine = engineRef.current;
      if (engine) {
        void engine.ready.then(() => {
          engine.setInspect([lng, lat], kind);
        });
      }

      inspectAbortRef.current?.abort();
      const ac = new AbortController();
      inspectAbortRef.current = ac;

      setInspectedPoint({
        lat,
        lng,
        kind,
        loading: true,
        data: null,
        meta: null,
        error: null,
      });

      fetchVolcano3dLocation(lat, lng, ac.signal)
        .then((res) => {
          if (ac.signal.aborted) return;
          setInspectedPoint({
            lat,
            lng,
            kind,
            loading: false,
            data: res.data,
            meta: res.meta,
            error: null,
          });
        })
        .catch((err) => {
          if (ac.signal.aborted) return;
          setInspectedPoint({
            lat,
            lng,
            kind,
            loading: false,
            data: null,
            meta: null,
            error:
              err instanceof Error
                ? err.message
                : "Gagal memeriksa profil kebencanaan titik ini.",
          });
        });
    },
    [],
  );

  onPickRef.current = (lngLat) => inspectPoint(lngLat, "click");

  const clearInspection = useCallback(() => {
    inspectAbortRef.current?.abort();
    lastInspectRef.current = null;
    setInspectedPoint(null);
    engineRef.current?.clearInspect();
  }, []);

  const handleUseGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("Perangkat atau browser tidak mendukung geolokasi GPS.");
      return;
    }
    setGpsError(null);
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        inspectPoint([pos.coords.longitude, pos.coords.latitude], "gps");
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError("Izin lokasi GPS ditolak oleh browser.");
        } else {
          setGpsError("Gagal memperoleh posisi GPS saat ini.");
        }
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  // Inisialisasi MapLibre 3D Engine secara dinamis (memisahkan chunk maplibre-gl dari render awal)
  useEffect(() => {
    if (!supportsWebGL2()) {
      setWebglUnsupported(true);
      setTerrainLoading(false);
      return;
    }

    const container = mapContainerRef.current;
    if (!container) return;
    let engine: Map3dEngine | null = null;
    let cancelled = false;
    setContextLost(false);

    void import("./map3d-engine")
      .then(({ createMap3dEngine }) => {
        if (cancelled) return;
        engine = createMap3dEngine(container, {
          onPick: (lngLat) => onPickRef.current(lngLat),
          onSpinChange: (active) => setSpinning(active),
          onLoadingChange: (loading) => setTerrainLoading(loading),
          onBasemapLoading: setBasemapLoading,
          onBasemapError: (previous) => {
            setBasemap(previous);
            setBasemapError(true);
          },
          onContextLost: () => {
            setContextLost(true);
            setTerrainLoading(false);
          },
        });
        engineRef.current = engine;
        setEngineReady(true);

        void engine.ready.then(() => {
          if (cancelled || !engine) return;
          if (basemapRef.current !== "osm") engine.setBasemap(basemapRef.current);
          if (exaggerationRef.current !== 1.5) engine.setExaggeration(exaggerationRef.current);
          if (lowGpuModeRef.current) engine.setLowGpuMode(true);
          if (wmsEnabledRef.current) {
            engine.setWms(wmsLayerInputRef.current, () => {
              setWmsErrorCount((c) => c + 1);
            });
          }
          if (lastAshRef.current) engine.setAsh(lastAshRef.current);
          if (lastInspectRef.current) {
            engine.setInspect(lastInspectRef.current.lngLat, lastInspectRef.current.kind);
          }
        });
      })
      .catch(() => {
        if (!cancelled) {
          setWebglUnsupported(true);
          setTerrainLoading(false);
        }
      });

    return () => {
      cancelled = true;
      inspectAbortRef.current?.abort();
      engine?.destroy();
      engineRef.current = null;
      setEngineReady(false);
    };
  }, [engineKey]);

  // Muat daftar 69 gunung api aktif
  useEffect(() => {
    const ac = new AbortController();
    setLoadingList(true);
    fetchVolcano3dList(ac.signal)
      .then((res) => {
        setVolcanoes(res.data);
        setMeta(res.meta);
        setErrorMsg(null);
        const preferred =
          res.data.find((v) => v.code === (initialCode ?? "SMR")) ??
          res.data[0];
        if (preferred) {
          setSelectedCode(preferred.code);
        }
      })
      .catch((err) => {
        if (ac.signal.aborted) return;
        setErrorMsg(
          err instanceof Error ? err.message : "Gagal memuat daftar gunung api",
        );
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoadingList(false);
      });
    return () => ac.abort();
  }, [initialCode]);

  const selectedVolcano = useMemo(
    () => volcanoes.find((v) => v.code === selectedCode) ?? null,
    [volcanoes, selectedCode],
  );

  // Muat detail gunung & lompatkan kamera ke kotak crop gunung terpilih
  useEffect(() => {
    if (!selectedVolcano) return;
    const ac = new AbortController();
    setLoadingDetail(true);
    setInspectedPoint(null);

    const engine = engineRef.current;

    // Sinkronkan ?code= pada URL
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("code", selectedVolcano.code);
      window.history.replaceState({}, "", url);
    }

    const applyInitialCoordsIfNeeded = () => {
      if (
        !initialCoordsAppliedRef.current &&
        initialLat !== null &&
        initialLng !== null
      ) {
        initialCoordsAppliedRef.current = true;
        inspectPoint([initialLng, initialLat], "click");
      }
    };

    // Gunakan cache klien bila gunung sudah pernah dimuat (0ms instan, tanpa bongkar tile ganda)
    const cached =
      detailReloadKey === 0
        ? detailCacheRef.current.get(selectedVolcano.code)
        : undefined;
    if (cached) {
      setDetail(cached.data);
      setMeta(cached.meta);
      setErrorMsg(null);
      setLoadingDetail(false);
      if (engine) {
        void engine.ready.then(() => {
          if (!ac.signal.aborted) {
            engine.showVolcano(
              cached.data.volcano,
              cached.data.rekomendasi.max_extent_km,
              cached.data.rekomendasi.zones,
            );
            applyInitialCoordsIfNeeded();
          }
        });
      }
      return () => ac.abort();
    }

    // Lompat sekali saja ke kotak crop seragam 23 km; saat detail tiba cukup update zona tanpa bongkar DEM
    if (engine) {
      void engine.ready.then(() => {
        if (!ac.signal.aborted) {
          engine.showVolcano(selectedVolcano, null);
        }
      });
    }

    fetchVolcano3dDetail(selectedVolcano.code, ac.signal)
      .then((res) => {
        detailCacheRef.current.set(selectedVolcano.code, res);
        setDetail(res.data);
        setMeta(res.meta);
        setErrorMsg(null);
        if (engine) {
          void engine.ready.then(() => {
            if (!ac.signal.aborted) {
              engine.updateVolcanoZones(
                res.data.rekomendasi.max_extent_km,
                res.data.rekomendasi.zones,
              );
              applyInitialCoordsIfNeeded();
            }
          });
        }
      })
      .catch((err) => {
        if (ac.signal.aborted) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Gagal memuat detail gunung api",
        );
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoadingDetail(false);
      });

    return () => ac.abort();
  }, [selectedVolcano, detailReloadKey, engineReady]);

  // Resize peta setelah panel samping dibuka/ditutup
  useEffect(() => {
    const id = window.setTimeout(() => {
      engineRef.current?.resize();
    }, 60);
    return () => window.clearTimeout(id);
  }, [panelOpen, engineReady]);

  const filteredVolcanoes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return volcanoes;
    return volcanoes.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.code.toLowerCase().includes(q) ||
        v.province.toLowerCase().includes(q) ||
        v.regency.toLowerCase().includes(q),
    );
  }, [volcanoes, search]);

  const groupedVolcanoes = useMemo(() => {
    return LEVEL_GROUPS.map((g) => ({
      ...g,
      items: filteredVolcanoes.filter((v) => v.level === g.level),
    })).filter((g) => g.items.length > 0);
  }, [filteredVolcanoes]);

  const handleBasemapChange = (id: BasemapId) => {
    setBasemapError(false);
    setBasemap(id);
    engineRef.current?.setBasemap(id);
  };

  const handleExaggerationChange = (value: number) => {
    setExaggeration(value);
    engineRef.current?.setExaggeration(value);
  };

  const handleLowGpuToggle = (checked: boolean) => {
    setLowGpuMode(checked);
    setLowGpuAutoNotice(false);
    try {
      window.localStorage.setItem(LOW_GPU_STORAGE_KEY, String(checked));
    } catch {
      // Abaikan jika localStorage diblokir
    }
    engineRef.current?.setLowGpuMode(checked);
  };

  const handleRetryDetail = useCallback(() => {
    setDetailReloadKey((k) => k + 1);
  }, []);

  const handleToggleSpin = () => {
    engineRef.current?.toggleSpin();
  };

  const handleResetCamera = () => {
    engineRef.current?.resetCamera(detail?.rekomendasi.max_extent_km);
  };

  const applyWms = (enabled: boolean, layerName: string) => {
    setWmsErrorCount(0);
    const engine = engineRef.current;
    if (!engine) return;
    void engine.ready.then(() => {
      if (!enabled) {
        engine.setWms(null);
      } else {
        engine.setWms(layerName, () => {
          setWmsErrorCount((c) => c + 1);
        });
      }
    });
  };

  const handleWmsToggle = (checked: boolean) => {
    setWmsEnabled(checked);
    applyWms(checked, wmsLayerInput);
  };

  const handleWmsApply = () => {
    setWmsEnabled(true);
    applyWms(true, wmsLayerInput);
  };

  const handleAshChange = useMemo(
    () => (ash: AshPlumeData | null, chip: AshChipInfo | null) => {
      setAshChip(chip);
      lastAshRef.current = ash;
      const engine = engineRef.current;
      if (!engine) return;
      void engine.ready.then(() => {
        engine.setAsh(ash);
      });
    },
    [],
  );

  const dataMode: DataSourceMode =
    meta?.mode === "LIVE API" ? "live" : "snapshot";
  const activeLevel = (selectedVolcano?.level ?? 1) as VolcanoLevel;
  const isBusy = loadingList || loadingDetail;

  return (
    <div className="theme-3d-navy grid h-dvh grid-rows-[auto_1fr_auto] overflow-hidden bg-[#0f0b2c] text-white">
      {/* Header Dark Midnight Navy */}
      <header className="z-20 border-b border-[#2a2456] bg-[#0f0b2c]">
        <div className="mx-auto flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <a
              href="/"
              className="flex items-center gap-2 text-white no-underline"
            >
              <span className="inline-flex size-8 items-center justify-center rounded-full bg-[#fed41e] text-[#0f0b2c]">
                <Mountain className="size-4" aria-hidden="true" />
              </span>
              <div className="leading-tight">
                <span className="block text-sm font-extrabold tracking-tight">
                  Gunung Api 3D
                </span>
                {!embed && (
                  <span className="hidden text-[11px] font-medium text-[#b6b3cc] sm:block">
                    Visualisasi Topografi MAGMA · VULKAS
                  </span>
                )}
              </div>
            </a>
          </div>

          {/* Pemilih & Pencarian 69 Gunung (Level IV -> I) */}
          <div className="flex flex-1 flex-wrap items-center justify-center gap-2 sm:max-w-xl">
            <div className="relative min-w-[140px] flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#b6b3cc]"
                aria-hidden="true"
              />
              <label htmlFor="volcano-search" className="sr-only">
                Cari gunung api
              </label>
              <input
                id="volcano-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, kode, atau provinsi…"
                autoComplete="off"
                className="h-9 w-full rounded-full border border-[#2a2456] bg-[#18133d] pl-8 pr-3 text-xs font-medium text-white placeholder:text-[#b6b3cc]/70 focus:border-[#303cec] focus:outline-none"
              />
            </div>

            <div className="min-w-[190px] flex-1">
              <label htmlFor="volcano-select" className="sr-only">
                Pilih gunung api
              </label>
              <select
                id="volcano-select"
                value={selectedCode}
                onChange={(e) => setSelectedCode(e.target.value)}
                className="h-9 w-full rounded-full border border-[#2a2456] bg-[#18133d] px-3 text-xs font-bold text-white focus:border-[#303cec] focus:outline-none"
              >
                {groupedVolcanoes.length === 0 ? (
                  <option value={selectedCode}>
                    {loadingList
                      ? "Memuat 69 gunung api…"
                      : "Tidak ada gunung cocok"}
                  </option>
                ) : (
                  groupedVolcanoes.map((group) => (
                    <optgroup key={group.level} label={group.label}>
                      {group.items.map((v) => (
                        <option key={v.code} value={v.code}>
                          {v.name} ({v.code}) — {v.province}
                        </option>
                      ))}
                    </optgroup>
                  ))
                )}
              </select>
            </div>
          </div>

          {/* Status, Mode Badge, & Toggle Panel */}
          <div className="flex items-center gap-2">
            {selectedVolcano && (
              <VolcanoLevelBadge
                level={activeLevel}
                label={selectedVolcano.level_label}
                compact
                className="hidden md:inline-flex"
              />
            )}

            {isBusy && (
              <Loader2
                className="size-4 animate-spin text-[#fed41e]"
                aria-label="Memuat data"
              />
            )}

            <Badge
              variant={dataMode === "live" ? "safe-soft" : "warning-soft"}
              className="px-2.5 py-1 text-[10px]"
            >
              {dataMode === "live" ? (
                <Radio className="size-3" aria-hidden="true" />
              ) : (
                <Database className="size-3" aria-hidden="true" />
              )}
              <span>{dataMode === "live" ? "LIVE API" : "SNAPSHOT LOKAL"}</span>
            </Badge>

            <button
              type="button"
              aria-controls="side-panel"
              aria-expanded={panelOpen}
              onClick={() => setPanelOpen((prev) => !prev)}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[#2a2456] bg-[#18133d] px-3 text-xs font-bold text-white transition-colors hover:bg-[#2a2456]"
            >
              {panelOpen ? (
                <PanelRightClose className="size-3.5" aria-hidden="true" />
              ) : (
                <PanelRightOpen className="size-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">Panel</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Split: Kanvas WebGL 3D + Panel Samping Lipat */}
      <main
        className={cn(
          "relative grid min-h-0 flex-1 overflow-hidden",
          !webglUnsupported && panelOpen
            ? "grid-cols-1 lg:grid-cols-[1fr_380px]"
            : "grid-cols-1",
        )}
      >
        {/* Area Kanvas Peta 3D (disembunyikan jika WebGL2 tidak didukung) */}
        {!webglUnsupported && (
        <section
          aria-label="Peta Topografi 3D"
          className="relative h-full min-h-[55dvh] w-full overflow-hidden bg-[#0f0b2c] lg:min-h-0"
        >
          <div
            ref={mapContainerRef}
            id="map"
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
          />

          {(!engineReady || terrainLoading || basemapLoading) && !contextLost && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none absolute inset-x-0 bottom-20 z-10 flex justify-center px-3"
            >
              <div className="rounded-full border border-[#2a2456] bg-[#0f0b2c]/95 px-4 py-1.5 text-xs font-bold text-[#fed41e] shadow-[0_8px_24px_rgba(15,11,44,0.45)]">
                {basemapLoading ? "Memuat peta dasar…" : "Memuat medan 3D…"}
              </div>
            </div>
          )}

          {contextLost && (
            <div
              role="alert"
              className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#0f0b2c]/95 p-4 text-center"
            >
              <p className="max-w-sm text-xs font-semibold text-white">
                Konteks WebGL 3D terputus karena keterbatasan memori GPU perangkat.
              </p>
              <Button
                type="button"
                size="sm"
                variant="accent"
                onClick={() => {
                  setContextLost(false);
                  setTerrainLoading(true);
                  setEngineKey((k) => k + 1);
                }}
              >
                Muat ulang peta 3D
              </Button>
            </div>
          )}

          {/* Panel Kontrol Peta 3D (solid dark tanpa backdrop-filter) */}
          <div
            role="group"
            aria-label="Kontrol peta 3D"
            className={cn(
              "absolute left-3 top-3 z-10 flex max-h-[calc(100%-24px)] flex-col gap-3 overflow-y-auto rounded-[20px] border border-[#2a2456] bg-[#0f0b2c]/95 p-3.5 text-xs shadow-[0_8px_24px_rgba(15,11,44,0.45)]",
              embed ? "w-[205px]" : "w-[236px]",
            )}
          >
            {/* Basemap Switcher */}
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#b6b3cc]">
                Basemap Terbuka
              </span>
              <select
                id="basemap"
                value={basemap}
                onChange={(e) => handleBasemapChange(e.target.value as BasemapId)}
                className="h-8 w-full rounded-full border border-[#2a2456] bg-[#18133d] px-2.5 text-xs font-semibold text-white focus:border-[#303cec] focus:outline-none"
              >
                {BASEMAPS.map((bm) => (
                  <option key={bm.id} value={bm.id}>
                    {bm.label}
                  </option>
                ))}
              </select>
              {basemapError && (
                <span role="status" className="text-xs text-[#fed41e]">
                  Peta gagal dimuat. Peta sebelumnya ditampilkan kembali.
                </span>
              )}
            </label>

            {/* Slider Skala Tinggi 3D (1.0x–2.5x) */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#b6b3cc]">
                  Skala Tinggi 3D
                </span>
                <output
                  id="exaggeration-value"
                  className="rounded-full bg-[#18133d] px-2 py-0.5 text-[11px] font-extrabold text-[#fed41e]"
                >
                  {exaggeration.toFixed(1)}x
                </output>
              </div>
              <input
                id="exaggeration"
                type="range"
                min={1}
                max={2.5}
                step={0.1}
                value={exaggeration}
                onChange={(e) =>
                  handleExaggerationChange(Number(e.target.value))
                }
                className="w-full cursor-pointer accent-[#fed41e]"
              />
            </label>

            {/* Tombol Putar 360° & Reset Kamera */}
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                id="btn-spin"
                type="button"
                size="sm"
                variant={spinning ? "accent" : "primary"}
                aria-pressed={spinning}
                onClick={handleToggleSpin}
                className="h-8 px-2.5 text-[11px]"
              >
                <RotateCw className="size-3.5" aria-hidden="true" />
                <span>{spinning ? "Hentikan" : "Putar 360°"}</span>
              </Button>

              <Button
                id="btn-reset"
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleResetCamera}
                className="h-8 px-2.5 text-[11px]"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                <span>Reset</span>
              </Button>
            </div>

            {/* Mode Hemat GPU (1x pixel ratio & profil ringan) */}
            <div className="flex flex-col gap-1 border-t border-[#2a2456] pt-2">
              <label className="inline-flex cursor-pointer items-center justify-between gap-2 text-[11px] font-semibold text-[#e7ecf2]">
                <span>Mode Hemat GPU (1x)</span>
                <input
                  id="low-gpu-toggle"
                  type="checkbox"
                  checked={lowGpuMode}
                  onChange={(e) => handleLowGpuToggle(e.target.checked)}
                  className="size-3.5 cursor-pointer accent-[#fed41e]"
                />
              </label>
              {lowGpuAutoNotice && (
                <p className="text-[10px] font-medium text-[#fed41e]">
                  Mode Hemat aktif untuk perangkat ini
                </p>
              )}
            </div>

            <p className="border-t border-[#2a2456] pt-2 text-[11px] leading-relaxed text-[#b6b3cc]">
              <span className="whitespace-nowrap">Seret: putar &amp; miringkan</span>
              {" · "}
              <span className="whitespace-nowrap">Klik kanan: geser</span>
              {" · "}
              <span className="whitespace-nowrap">Klik lereng: inspeksi titik</span>
            </p>

            {/* Tombol Lokasi GPS Saya */}
            <div className="flex flex-col gap-1">
              <Button
                id="btn-gps"
                type="button"
                size="sm"
                variant="accent"
                disabled={gpsLoading}
                onClick={handleUseGps}
                className="h-8 w-full px-2.5 text-[11px]"
              >
                {gpsLoading ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <MapPin className="size-3.5" aria-hidden="true" />
                )}
                <span>Lokasi GPS Saya</span>
              </Button>
              {gpsError && (
                <p className="text-[10px] font-semibold text-[#f65a4b]">
                  {gpsError}
                </p>
              )}
            </div>

            {/* Overlay WMS MAGMA (lipat) */}
            <details className="border-t border-[#2a2456] pt-2">
              <summary className="cursor-pointer select-none text-[11px] font-bold uppercase tracking-wider text-[#b6b3cc] hover:text-white">
                Overlay WMS MAGMA
              </summary>
              <div className="mt-2 flex flex-col gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-white">
                  <input
                    id="wms-toggle"
                    type="checkbox"
                    checked={wmsEnabled}
                    onChange={(e) => handleWmsToggle(e.target.checked)}
                    className="size-3.5 cursor-pointer accent-[#fed41e]"
                  />
                  <span>Tampilkan layer WMS</span>
                </label>

                <div className="flex items-center gap-1.5">
                  <label htmlFor="wms-layer" className="sr-only">
                    Nama layer WMS
                  </label>
                  <input
                    id="wms-layer"
                    type="text"
                    value={wmsLayerInput}
                    onChange={(e) => setWmsLayerInput(e.target.value)}
                    spellCheck={false}
                    placeholder="workspace:layer_name"
                    className="h-8 min-w-0 flex-1 rounded-full border border-[#2a2456] bg-[#18133d] px-2.5 text-[11px] font-medium text-white focus:border-[#303cec] focus:outline-none"
                  />
                  <Button
                    id="wms-apply"
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={handleWmsApply}
                    className="h-8 px-2.5 text-[11px]"
                  >
                    Terapkan
                  </Button>
                </div>

                <p className="text-[10px] leading-snug text-[#b6b3cc]">
                  Layer contoh mencakup Jawa Barat. Nama layer lain diberikan
                  PVMBG lewat kanal resmi.
                </p>

                {wmsErrorCount > 0 && (
                  <p
                    id="wms-note"
                    aria-live="polite"
                    className="rounded-xl border border-[#f2994a]/40 bg-[#f2994a]/15 px-2.5 py-1.5 text-[10px] font-semibold text-[#fed41e]"
                  >
                    {wmsErrorCount} tile WMS gagal dimuat. Periksa nama
                    workspace:layer atau koneksi layanan WMS MAGMA.
                  </p>
                )}
              </div>
            </details>

            {/* Legenda Zona Bahaya & Abu */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#2a2456] pt-2 text-[11px] text-[#b6b3cc]">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-full bg-[#f65a4b]" />
                <span>Radius larangan</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-full bg-[#f2994a]" />
                <span>Sektor bahaya</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-full bg-[#7a7169]" />
                <span>Abu</span>
              </span>
            </div>

            {/* Ash Chip + Disclaimer Wajib */}
            {ashChip && (
              <div
                id="ash-chip"
                aria-live="polite"
                className="rounded-2xl border border-[#fed41e]/40 bg-[#18133d] p-2.5 text-[11px]"
              >
                <p className="font-extrabold text-[#fed41e]">
                  Kolom Abu ±{" "}
                  {ashChip.ash.above_summit_m.toLocaleString("id-ID")} m
                </p>
                <p className="mt-0.5 text-[10px] text-[#e7ecf2]">
                  {ashChip.contextLabel}
                  {ashChip.ash.directions.length > 0
                    ? ` · arah ${ashChip.ash.directions.join(", ")}`
                    : ""}
                </p>
                <p className="mt-1 text-[10px] italic text-[#b6b3cc]">
                  Koridor = indikasi arah, bukan prakiraan sebaran.
                </p>
              </div>
            )}
          </div>

          {/* Panel Timeline Bawah (Terkini Live vs Replay Riwayat Asli) */}
          <Volcano3dTimeline
            volcanoCode={selectedCode}
            detail={detail}
            initialMode={initialTimelineMode}
            onAshChange={handleAshChange}
          />
        </section>
        )}

        {/* Panel Samping Informasi Gunung (bisa dilipat; selebar layar jika WebGL2 tidak didukung) */}
        {(panelOpen || webglUnsupported) && (
          <aside
            id="side-panel"
            tabIndex={-1}
            className="flex min-h-0 flex-col gap-3 overflow-y-auto border-t border-[#2a2456] bg-[#18133d] p-4 lg:border-l lg:border-t-0"
          >
            {webglUnsupported && (
              <div
                role="status"
                className="rounded-2xl border border-[#fed41e]/40 bg-[#0f0b2c] px-3.5 py-2.5 text-xs font-semibold text-[#fed41e]"
              >
                Perangkat atau browser ini belum mendukung tampilan 3D. Informasi gunung tetap tersedia di bawah.
              </div>
            )}
            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl border border-[#f65a4b]/50 bg-[#f65a4b]/15 px-3.5 py-2.5 text-xs font-semibold text-white"
              >
                {errorMsg}
              </div>
            )}

            {selectedVolcano && inspectedPoint && (
              <Volcano3dInspector
                volcano={selectedVolcano}
                detail={detail}
                point={inspectedPoint}
                onClose={clearInspection}
              />
            )}

            {selectedVolcano ? (
              <Volcano3dObservatoryTabs
                volcano={selectedVolcano}
                detail={detail}
                loadingDetail={loadingDetail}
                onRetryDetail={handleRetryDetail}
              />
            ) : (
              <p className="text-xs text-[#b6b3cc]">
                Memuat data 69 gunung api aktif…
              </p>
            )}
          </aside>
        )}
      </main>

      {/* Footer Atribusi Resmi (Dark Midnight Navy) */}
      <AttributionFooter
        updatedAt={meta?.fetched_at}
        dataMode={dataMode}
        variant="dark"
      />
    </div>
  );
}
