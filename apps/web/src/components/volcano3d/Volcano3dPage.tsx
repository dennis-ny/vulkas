import { INDONESIA_BOUNDS } from "@vulkas/shared";
import {
  Check,
  ChevronDown,
  ChevronRight,
  GraduationCap,
  Info,
  Loader2,
  MapPin,
  RotateCcw,
  RotateCw,
  Search,
  Settings,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AttributionFooter,
  VolcanoLevelBadge,
  type DataSourceMode,
  type VolcanoLevel,
} from "@/components/shared";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
} from "@/components/ui";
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
import { Volcano3dEducationPlayer } from "./Volcano3dEducationPlayer";
import {
  Volcano3dInspector,
  type InspectedPointState,
} from "./Volcano3dInspector";
import {
  Volcano3dInspectorSheet,
  Volcano3dMobileSheet,
  type InspectorSheetSnap,
} from "./Volcano3dMobileSheet";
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
  const [volcanoPickerOpen, setVolcanoPickerOpen] = useState(false);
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
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [eduOpen, setEduOpen] = useState(false);
  const [inspectorSnap, setInspectorSnap] = useState<InspectorSheetSnap>("peek");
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
  const eduOpenRef = useRef<boolean>(eduOpen);
  eduOpenRef.current = eduOpen;

  const inspectPoint = useCallback(
    (lngLat: [number, number], kind: InspectPinKind) => {
      if (eduOpenRef.current && kind === "click") {
        return;
      }
      const [lng, lat] = lngLat;
      if (!isInIndonesia(lat, lng)) {
        setGpsError(
          "Koordinat berada di luar wilayah Indonesia (lat -11.5..6.5, lng 94.5..141.5).",
        );
        return;
      }
      setGpsError(null);
      setTimelineOpen(false);
      setSettingsOpen(false);
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        setPanelOpen(false);
      }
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
    setInspectorSnap("peek");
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
    lastAshRef.current = null;
    setAshChip(null);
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
            if (!ac.signal.aborted && !eduOpenRef.current) {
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

  const closeEduMode = useCallback(() => {
    setEduOpen(false);
    const eng = engineRef.current;
    if (eng) {
      eng.setZones(detail?.rekomendasi.zones ?? []);
      eng.setAsh(lastAshRef.current);
      eng.resetCamera(detail?.rekomendasi.max_extent_km);
    }
  }, [detail]);

  const openEduMode = useCallback(() => {
    clearInspection();
    setTimelineOpen(false);
    setSettingsOpen(false);
    setPanelOpen(false);
    setVolcanoPickerOpen(false);
    // Kunci studi kasus edukasi khusus di G. Semeru (SMR) agar geometri sektor 13 km tenggara akurat
    if (selectedCode !== "SMR") {
      setSelectedCode("SMR");
    }
    setEduOpen(true);
  }, [clearInspection, selectedCode]);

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
    <div
      className={cn(
        "theme-3d-navy relative flex h-dvh flex-col overflow-hidden bg-background text-white",
        embed && "is-embed",
        panelOpen && "panel-open",
      )}
    >
      {/* Header Mengambang di atas Peta 3D (tanpa background header) */}
      <header className="topbar pointer-events-none absolute inset-x-0 top-3 z-30 px-3 sm:px-4">
        <div className="relative mx-auto flex items-start justify-between gap-2">
          {/* Brand VULKAS di kiri atas (mobile & desktop) */}
          <div className="brand pointer-events-auto inline-flex h-10 shrink-0 select-none items-center justify-center rounded-full border border-white/15 bg-ink px-3.5 shadow-floating md:px-4">
            {embed ? (
              <img
                src="/Logo_Vulkas_putih_transparan.png"
                alt="VULKAS"
                draggable={false}
                className="h-5 w-auto select-none object-contain md:h-6"
              />
            ) : (
              <a
                href="/"
                className="inline-flex items-center no-underline"
                aria-label="Beranda VULKAS"
              >
                <img
                  src="/Logo_Vulkas_putih_transparan.png"
                  alt="VULKAS"
                  draggable={false}
                  className="h-5 w-auto select-none object-contain md:h-6"
                />
              </a>
            )}
          </div>

          {/* Kanan atas: Baris 1 = Select Gunung mepet tombol Info/Detail; Baris 2 = Badge Level Resmi di bawahnya */}
          <div className="pointer-events-auto flex min-w-0 flex-1 flex-col items-end gap-1.5">
            <div className="flex w-full items-center justify-end gap-1.5 md:justify-between">
              <button
                id="volcano-select"
                type="button"
                disabled={eduOpen}
                aria-haspopup="dialog"
                aria-expanded={volcanoPickerOpen}
                aria-label={
                  eduOpen
                    ? "Pemilih gunung dikunci pada G. Semeru selama simulasi edukasi"
                    : "Pilih gunung api"
                }
                title={
                  eduOpen
                    ? "Studi kasus edukasi dikunci pada G. Semeru (tutup Edukasi untuk memilih gunung lain)"
                    : undefined
                }
                onClick={() => {
                  if (!eduOpen) setVolcanoPickerOpen(true);
                }}
                className={cn(
                  "flex h-10 min-w-0 max-w-[150px] items-center justify-between gap-1.5 rounded-full border border-accent bg-accent px-3 text-left text-xs font-bold text-ink shadow-floating transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:max-w-[240px] sm:px-3.5 md:w-full md:max-w-md",
                  eduOpen
                    ? "cursor-not-allowed opacity-85"
                    : "cursor-pointer hover:brightness-95",
                )}
              >
                <span className="truncate">
                  {selectedVolcano ? (
                    <>
                      <span className="sm:hidden">
                        {selectedVolcano.name} ({selectedVolcano.code})
                      </span>
                      <span className="hidden sm:inline">
                        {selectedVolcano.name} ({selectedVolcano.code}) —{" "}
                        {selectedVolcano.province}
                      </span>
                    </>
                  ) : loadingList ? (
                    "Memuat 69 gunung…"
                  ) : (
                    "Pilih gunung"
                  )}
                </span>
                <ChevronDown
                  className="size-4 shrink-0 text-ink"
                  aria-hidden="true"
                />
              </button>

              <div className="flex shrink-0 items-center gap-1.5">
                {isBusy && (
                  <span className="inline-flex size-9 items-center justify-center rounded-full bg-ink/90 shadow-floating">
                    <Loader2
                      className="size-4 animate-spin text-white"
                      aria-label="Memuat data"
                    />
                  </span>
                )}

                <button
                  id="panel-toggle"
                  type="button"
                  aria-controls="side-panel"
                  aria-expanded={panelOpen}
                  aria-label="Detail gunung api"
                  title="Detail gunung api"
                  onClick={() =>
                    setPanelOpen((prev) => {
                      const next = !prev;
                      if (next) {
                        if (eduOpen) closeEduMode();
                        if (
                          typeof window !== "undefined" &&
                          window.innerWidth < 1024
                        ) {
                          setTimelineOpen(false);
                          setSettingsOpen(false);
                          clearInspection();
                        }
                      }
                      return next;
                    })
                  }
                  className={cn(
                    "inline-flex size-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border text-xs font-bold shadow-floating transition-colors sm:w-auto sm:px-3.5",
                    panelOpen
                      ? "border-accent bg-accent text-ink"
                      : "border-white/20 bg-ink text-accent hover:bg-card",
                  )}
                >
                  {panelOpen ? (
                    <X className="size-4" aria-hidden="true" />
                  ) : (
                    <Info className="size-4" aria-hidden="true" />
                  )}
                  <span className="sr-only sm:not-sr-only">Detail</span>
                </button>
              </div>
            </div>

            {selectedVolcano && (
              <VolcanoLevelBadge
                id="status-badge"
                level={activeLevel}
                label={selectedVolcano.level_label}
                className="shadow-floating"
              />
            )}
          </div>
        </div>
      </header>

      {/* Main: Kanvas WebGL 3D Layar Penuh + Drawer Detail Overlay */}
      <main className="map-area relative flex min-h-0 flex-1 overflow-hidden">
        {/* Area Kanvas Peta 3D (disembunyikan jika WebGL2 tidak didukung) */}
        {!webglUnsupported && (
        <section
          aria-label="Peta Topografi 3D"
          className="map-wrap relative h-full w-full overflow-hidden bg-background"
        >
          <div
            ref={mapContainerRef}
            id="map"
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
          />
          {ashChip && ashChip.ash.bearings.length > 0 && !contextLost && (
            <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex justify-center">
              <p className="rounded-full border border-white/20 bg-ink/95 px-3 py-1.5 text-center text-[11px] font-semibold text-white">
                Arsiran abu-abu menunjukkan arah abu, bukan prakiraan sebaran.
              </p>
            </div>
          )}
          {(!engineReady || terrainLoading || basemapLoading) && !contextLost && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none absolute inset-x-0 bottom-24 z-10 flex justify-center px-3 md:bottom-28"
            >
              <div className="rounded-full border border-white/20 bg-ink/95 px-4 py-1.5 text-xs font-bold text-accent shadow-floating">
                {basemapLoading ? "Memuat peta dasar…" : "Memuat medan 3D…"}
              </div>
            </div>
          )}

          {contextLost && (
            <div
              role="alert"
              className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-ink/95 p-4 text-center"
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

          {/* Panel Kontrol Peta 3D (disembunyikan sementara selama Mode Edukasi aktif) */}
          {!eduOpen && (
          <div
            className={cn(
              "pointer-events-none absolute inset-x-3 bottom-3 z-20 flex flex-col gap-2 md:bottom-24",
              panelOpen && "lg:right-[384px]",
            )}
          >
            {/* Desktop: Inspektor Titik ditaruh tepat di atas Timeline */}
            {selectedVolcano && inspectedPoint && (
              <div className="pointer-events-auto hidden max-h-[34dvh] w-[400px] max-w-full overflow-y-auto rounded-[24px] border border-white/20 bg-primary p-4 text-primary-foreground shadow-floating md:block lg:max-h-[38dvh]">
                <Volcano3dInspector
                  volcano={selectedVolcano}
                  detail={detail}
                  point={inspectedPoint}
                  onClose={clearInspection}
                />
              </div>
            )}

            {/* Baris 1: Timeline + Edukasi sejajar horizontal dengan tombol kontrol & Lokasi Saya */}
            <div className="flex items-end justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {/* Tombol Timeline — Biru Gelap Midnight Navy (#0F0B2C), menutup inspektor & pengaturan saat dibuka */}
                <button
                  type="button"
                  aria-expanded={timelineOpen}
                  aria-controls="timeline"
                  onClick={() => {
                    setTimelineOpen((prev) => {
                      const next = !prev;
                      if (next) {
                        clearInspection();
                        setSettingsOpen(false);
                        if (
                          typeof window !== "undefined" &&
                          window.innerWidth < 1024
                        ) {
                          setPanelOpen(false);
                        }
                      }
                      return next;
                    });
                  }}
                  className={cn(
                    "pointer-events-auto inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold shadow-floating transition-colors",
                    timelineOpen
                      ? "border-accent bg-accent text-ink"
                      : "border-white/15 bg-ink/95 text-white hover:bg-ink",
                  )}
                >
                  <ChevronRight
                    className={cn(
                      "size-3.5 transition-transform",
                      timelineOpen ? "rotate-90 text-ink" : "text-accent",
                    )}
                    aria-hidden="true"
                  />
                  <span>
                    Timeline
                    <span className="hidden sm:inline"> · Terkini / Replay</span>
                  </span>
                </button>

                {/* Tombol Mode Simulasi Edukasi 7 Babak */}
                {selectedVolcano && engineReady && (
                  <button
                    id="btn-edukasi"
                    type="button"
                    onClick={openEduMode}
                    className="pointer-events-auto inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-accent/60 bg-ink/95 px-3.5 py-2 text-xs font-extrabold text-accent shadow-floating transition-colors hover:border-accent hover:bg-ink"
                  >
                    <GraduationCap className="size-4 shrink-0" aria-hidden="true" />
                    <span>Edukasi</span>
                  </button>
                )}
              </div>

              {/* Kanan: ⚙ Pengaturan Peta + ↺ Reset + 📍 Lokasi Saya (sejajar dengan Timeline) */}
              <div className="map-fab pointer-events-auto flex shrink-0 items-center gap-1.5">
                {/* Tombol Pengaturan Peta (Biru Tua & Kuning) */}
                <button
                  type="button"
                  aria-expanded={settingsOpen}
                  aria-label="Pengaturan Peta"
                  title="Pengaturan Peta"
                  onClick={() => {
                    setSettingsOpen((prev) => {
                      const next = !prev;
                      if (next) {
                        clearInspection();
                        setTimelineOpen(false);
                        if (
                          typeof window !== "undefined" &&
                          window.innerWidth < 1024
                        ) {
                          setPanelOpen(false);
                        }
                      }
                      return next;
                    });
                  }}
                  className={cn(
                    "inline-flex size-11 cursor-pointer items-center justify-center rounded-full border shadow-floating transition-colors",
                    settingsOpen
                      ? "border-accent bg-accent text-ink"
                      : "border-white/20 bg-ink/95 text-accent hover:bg-ink",
                  )}
                >
                  <Settings className="size-4" aria-hidden="true" />
                  <span className="sr-only">Pengaturan Peta</span>
                </button>

                {/* Tombol Reset Kamera (ikon bulat biru tua & kuning) */}
                <button
                  id="btn-reset"
                  type="button"
                  onClick={handleResetCamera}
                  title="Reset Kamera"
                  aria-label="Reset Kamera"
                  className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-ink/95 text-accent shadow-floating transition-colors hover:bg-ink"
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  <span className="sr-only">Reset Kamera</span>
                </button>

                {/* Tombol Lokasi Saya (ikon saja di mobile, pil kuning dengan teks di desktop) */}
                <Button
                  id="btn-gps"
                  type="button"
                  size="sm"
                  variant="accent"
                  disabled={gpsLoading}
                  onClick={handleUseGps}
                  aria-label="Lokasi Saya"
                  title="Lokasi Saya"
                  className="size-11 p-0 text-xs shadow-floating md:h-11 md:w-auto md:px-3.5"
                >
                  {gpsLoading ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <MapPin className="size-4" aria-hidden="true" />
                  )}
                  <span className="sr-only md:not-sr-only">Lokasi Saya</span>
                </Button>
              </div>
            </div>

            {gpsError && (
              <p className="pointer-events-auto self-end rounded-full bg-ink/95 px-2.5 py-1 text-[10px] font-semibold text-destructive shadow-floating">
                {gpsError}
              </p>
            )}

            {/* Baris 2: Legenda (hanya 3 warna: Radius larangan, Sektor bahaya, Abu), beri ruang kanan untuk © OSM di mobile */}
            <div className="map-legend-row pointer-events-auto mr-14 flex w-fit max-w-[calc(100%-3.5rem)] flex-wrap items-center gap-x-3 gap-y-1 rounded-full border border-white/15 bg-ink/95 px-3.5 py-2 text-[11px] font-semibold text-white/95 shadow-floating md:mr-0 md:max-w-full">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-full bg-destructive" />
                <span>Radius larangan</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-full bg-alert" />
                <span>Sektor bahaya</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-full bg-white/70" />
                <span>Abu</span>
              </span>
            </div>

            {/* Desktop layar kecil (768px-1279px) mode embed: taruh footer tepat di atas navigasi bawah agar tidak bertabrakan */}
            {embed && (
              <div className="pointer-events-auto hidden w-fit max-w-md md:block xl:hidden">
                <AttributionFooter
                  updatedAt={meta?.fetched_at}
                  dataMode={dataMode}
                  variant="dark"
                  hideHackathonBrand
                  dense
                  compact
                  className="rounded-[20px] border border-white/15 bg-ink shadow-floating"
                />
              </div>
            )}
          </div>
          )}

          {/* Player Simulasi Edukasi Evakuasi 7 Babak (dikunci khusus G. Semeru / SMR) */}
          {eduOpen &&
            !loadingDetail &&
            selectedVolcano &&
            selectedVolcano.code === "SMR" && (
              <Volcano3dEducationPlayer
                volcano={selectedVolcano}
                engine={engineRef.current}
                embed={embed}
                onClose={closeEduMode}
              />
            )}

          {/* Desktop lebar (>=1280px embed, atau semua desktop standalone): footer card sejajar kiri bawah */}
          <div
            className={cn(
              "pointer-events-auto absolute left-3 z-20 hidden w-fit",
              embed
                ? "bottom-4 max-w-[330px] xl:block 2xl:max-w-sm"
                : "bottom-3 max-w-[240px] md:block lg:max-w-[300px] xl:max-w-sm",
            )}
          >
            <AttributionFooter
              updatedAt={meta?.fetched_at}
              dataMode={dataMode}
              variant="dark"
              hideHackathonBrand
              dense
              compact
              className="rounded-[20px] border border-white/15 bg-ink shadow-floating"
            />
          </div>
        </section>
        )}

        {/* Mobile Scrim Penangkap Tap: menutup sheet saat user tap area peta di atasnya (untuk Inspektor, hanya aktif saat bukaan penuh & menurunkan ke bukaan kecil tanpa menghapus pin) */}
        {(settingsOpen ||
          timelineOpen ||
          (Boolean(inspectedPoint) && inspectorSnap === "full") ||
          (panelOpen && !webglUnsupported)) && (
          <div
            role="presentation"
            aria-hidden="true"
            onClick={() => {
              setSettingsOpen(false);
              setTimelineOpen(false);
              setPanelOpen(false);
              if (inspectedPoint && inspectorSnap === "full") {
                setInspectorSnap("peek");
              }
            }}
            className={cn(
              "absolute inset-0 z-25 bg-black/30",
              panelOpen && !webglUnsupported ? "lg:hidden" : "md:hidden",
            )}
          />
        )}

        {/* Sheet Bawah Pengaturan Peta (swipe-down di mobile, kartu melayang di desktop) */}
        {settingsOpen && !timelineOpen && !inspectedPoint && (
          <Volcano3dMobileSheet
            desktopBreakpoint="md"
            role="group"
            ariaLabel="Kontrol peta 3D"
            onClose={() => setSettingsOpen(false)}
            className={cn(
              "map-controls absolute inset-x-0 bottom-0 z-30 flex max-h-[65dvh] flex-col gap-3 overflow-y-auto rounded-t-[28px] border-t border-white/20 bg-primary p-4 text-xs text-primary-foreground shadow-floating md:inset-x-auto md:right-3 md:w-[320px] md:rounded-[28px] md:border",
              embed ? "md:bottom-24" : "md:bottom-3",
              panelOpen && "lg:right-[384px]",
            )}
          >
            <div className="flex items-center justify-between border-b border-white/20 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex size-8 items-center justify-center rounded-full bg-ink text-accent">
                  <Settings className="size-4" aria-hidden="true" />
                </span>
                <span className="text-sm font-extrabold text-white">
                  Pengaturan Peta
                </span>
              </div>
              <button
                type="button"
                aria-label="Tutup pengaturan peta"
                onClick={() => setSettingsOpen(false)}
                className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            {/* Langsung terlihat: Basemap & Mode Hemat GPU */}
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-white/90">
                Basemap
              </span>
              <select
                id="basemap"
                value={basemap}
                onChange={(e) => handleBasemapChange(e.target.value as BasemapId)}
                className="h-9 w-full rounded-full border border-white/20 bg-ink px-3 text-xs font-semibold text-white [color-scheme:dark] focus:border-accent focus:outline-none"
              >
                {BASEMAPS.map((bm) => (
                  <option key={bm.id} value={bm.id}>
                    {bm.label}
                  </option>
                ))}
              </select>
              {basemapError && (
                <span role="status" className="text-xs font-semibold text-accent">
                  Peta gagal dimuat. Peta sebelumnya ditampilkan kembali.
                </span>
              )}
            </label>

            {/* Mode Hemat GPU (1x pixel ratio & profil ringan) */}
            <div className="flex flex-col gap-1.5 rounded-2xl bg-ink/85 px-3.5 py-2.5">
              <label className="inline-flex cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-white">
                <span>Mode Hemat GPU (1x)</span>
                <input
                  id="low-gpu-toggle"
                  type="checkbox"
                  checked={lowGpuMode}
                  onChange={(e) => handleLowGpuToggle(e.target.checked)}
                  className="size-4 cursor-pointer accent-accent"
                />
              </label>
              {lowGpuAutoNotice && (
                <p className="text-[10px] font-medium text-accent">
                  Mode Hemat aktif untuk perangkat ini
                </p>
              )}
            </div>

            {/* ⚙ Lanjutan (tertutup secara default — semua kontrol teknis di sini) */}
            <details className="map-advanced rounded-2xl bg-ink/85 p-3">
              <summary className="cursor-pointer select-none text-xs font-bold text-accent hover:text-accent/90">
                ⚙ Lanjutan
              </summary>
              <div className="mt-3 flex flex-col gap-3">
                {/* Slider Skala Tinggi 3D (1.0x–2.5x) */}
                <label className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-white/85">
                      Skala Tinggi 3D
                    </span>
                    <output
                      id="exaggeration-value"
                      className="rounded-full bg-card px-2 py-0.5 text-[11px] font-extrabold text-accent"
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
                    className="w-full cursor-pointer accent-accent"
                  />
                </label>

                {/* Tombol Putar 360° */}
                <Button
                  id="btn-spin"
                  type="button"
                  size="sm"
                  variant="accent"
                  aria-pressed={spinning}
                  onClick={handleToggleSpin}
                  className="h-9 w-full px-3 text-xs"
                >
                  <RotateCw className="size-3.5" aria-hidden="true" />
                  <span>{spinning ? "Hentikan Putaran" : "Putar 360°"}</span>
                </Button>

                {/* Overlay WMS MAGMA (lipat) */}
                <details className="border-t border-white/15 pt-2">
                  <summary className="cursor-pointer select-none text-[11px] font-bold uppercase tracking-wider text-accent hover:text-accent/90">
                    Overlay WMS MAGMA
                  </summary>
                  <div className="mt-2 flex flex-col gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-white">
                      <input
                        id="wms-toggle"
                        type="checkbox"
                        checked={wmsEnabled}
                        onChange={(e) => handleWmsToggle(e.target.checked)}
                        className="size-4 cursor-pointer accent-accent"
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
                        className="h-8 min-w-0 flex-1 rounded-full border border-white/20 bg-card px-2.5 text-[11px] font-medium text-white focus:border-accent focus:outline-none"
                      />
                      <Button
                        id="wms-apply"
                        type="button"
                        size="sm"
                        variant="accent"
                        onClick={handleWmsApply}
                        className="h-8 px-2.5 text-[11px]"
                      >
                        Terapkan
                      </Button>
                    </div>

                    <p className="text-[10px] leading-snug text-white/75">
                      Layer contoh mencakup Jawa Barat. Nama layer lain diberikan
                      PVMBG lewat kanal resmi.
                    </p>

                    {wmsErrorCount > 0 && (
                      <p
                        id="wms-note"
                        aria-live="polite"
                        className="rounded-xl border border-alert/40 bg-card px-2.5 py-1.5 text-[10px] font-semibold text-accent"
                      >
                        {wmsErrorCount} tile WMS gagal dimuat. Periksa nama
                        workspace:layer atau koneksi layanan WMS MAGMA.
                      </p>
                    )}
                  </div>
                </details>

                <p className="border-t border-white/15 pt-2 text-[11px] leading-relaxed text-white/75">
                  Seret: putar &amp; miringkan · Klik kanan: geser · Klik lereng:
                  inspeksi titik
                </p>
              </div>
            </details>
          </Volcano3dMobileSheet>
        )}

        {/* Sheet Bawah Timeline (swipe-down di mobile, kartu melayang di desktop) */}
        {timelineOpen && !inspectedPoint && (
          <Volcano3dMobileSheet
            desktopBreakpoint="md"
            ariaLabel="Timeline Kejadian Gunung Api"
            onClose={() => setTimelineOpen(false)}
            className={cn(
              "absolute inset-x-0 bottom-0 z-30 max-h-[65dvh] overflow-y-auto rounded-t-[28px] border-t border-white/20 bg-primary p-4 text-primary-foreground shadow-floating md:inset-x-auto md:left-3 md:w-[440px] md:rounded-[28px] md:border",
              embed ? "md:bottom-24" : "md:bottom-3",
            )}
          >
            <Volcano3dTimeline
              volcanoCode={selectedCode}
              detail={detail}
              initialMode={initialTimelineMode}
              onAshChange={handleAshChange}
              onClose={() => setTimelineOpen(false)}
            />
          </Volcano3dMobileSheet>
        )}

        {/* Mobile: Sheet 3-tahap Inspektor Titik (Bukaan Kecil bebas geser peta -> Bukaan Besar detail -> Tutup) */}
        {selectedVolcano && inspectedPoint && (
          <Volcano3dInspectorSheet
            snap={inspectorSnap}
            onSnapChange={setInspectorSnap}
            onClose={clearInspection}
          >
            <Volcano3dInspector
              volcano={selectedVolcano}
              detail={detail}
              point={inspectedPoint}
              onClose={clearInspection}
            />
          </Volcano3dInspectorSheet>
        )}

        {/* Panel Samping Informasi Gunung (swipe-down + tombol X di mobile, sidebar kanan di desktop) */}
        {(panelOpen || webglUnsupported) && (
          <Volcano3dMobileSheet
            as="aside"
            id="side-panel"
            tabIndex={-1}
            desktopBreakpoint="lg"
            handleTone="accent"
            ariaLabel="Detail Gunung Api"
            onClose={() => {
              if (!webglUnsupported) setPanelOpen(false);
            }}
            className={cn(
              "absolute inset-x-0 bottom-0 z-30 flex max-h-[68dvh] flex-col gap-3 overflow-y-auto rounded-t-[28px] border-t border-accent/35 bg-ink p-4 text-white shadow-floating lg:inset-x-auto lg:right-3 lg:top-[92px] lg:z-20 lg:max-h-none lg:w-[360px] lg:rounded-[24px] lg:border",
              embed ? "lg:bottom-24" : "lg:bottom-3",
              webglUnsupported &&
                "inset-3 bottom-20 max-h-none w-auto rounded-[24px] border border-accent/35 lg:inset-x-3 lg:bottom-24 lg:top-[92px] lg:w-auto",
            )}
          >
            {!webglUnsupported && (
              <div className="flex items-center justify-between border-b border-white/15 pb-2 lg:hidden">
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold text-white">
                    {selectedVolcano
                      ? `G. ${selectedVolcano.name} (${selectedVolcano.code})`
                      : "Detail Gunung Api"}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Tutup detail gunung api"
                  onClick={() => setPanelOpen(false)}
                  className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
            )}
            {webglUnsupported && (
              <div
                role="status"
                className="rounded-2xl border border-accent/40 bg-card px-3.5 py-2.5 text-xs font-semibold text-accent"
              >
                Perangkat atau browser ini belum mendukung tampilan 3D. Informasi gunung tetap tersedia di bawah.
              </div>
            )}
            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl border border-destructive/50 bg-destructive/15 px-3.5 py-2.5 text-xs font-semibold text-white"
              >
                {errorMsg}
              </div>
            )}

            {selectedVolcano ? (
              <Volcano3dObservatoryTabs
                volcano={selectedVolcano}
                detail={detail}
                loadingDetail={loadingDetail}
                onRetryDetail={handleRetryDetail}
              />
            ) : (
              <p className="text-xs text-muted-foreground">
                Memuat data 69 gunung api aktif…
              </p>
            )}
          </Volcano3dMobileSheet>
        )}
      </main>

      {/* Dialog Pemilih 69 Gunung Api (stabil terhadap keyboard virtual Android/iOS, tanpa blur) */}
      <Dialog
        open={volcanoPickerOpen}
        onOpenChange={(open) => {
          setVolcanoPickerOpen(open);
          if (!open) setSearch("");
        }}
      >
        <DialogContent className="theme-3d-navy flex max-h-[80dvh] w-[calc(100vw-24px)] max-w-md flex-col gap-3 overflow-hidden rounded-[24px] border border-white/20 bg-ink p-4 text-white shadow-floating">
          <DialogHeader className="gap-0.5 pr-8 text-left">
            <DialogTitle className="text-base font-extrabold text-white">
              Pilih Gunung Api (69 Aktif)
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Cari berdasarkan nama gunung, kode, atau provinsi.
            </DialogDescription>
          </DialogHeader>

          <div className="relative shrink-0">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <label htmlFor="volcano-search" className="sr-only">
              Cari gunung api
            </label>
            <Input
              id="volcano-search"
              type="text"
              inputMode="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Contoh: Semeru, MER, Jawa Timur…"
              autoComplete="off"
              className="h-11 rounded-full border-white/20 bg-card pl-10 pr-10 text-sm text-white placeholder:text-muted-foreground focus-visible:border-accent"
            />
            {search.length > 0 && (
              <button
                type="button"
                aria-label="Hapus pencarian"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 inline-flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-1">
            {groupedVolcanoes.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                {loadingList
                  ? "Memuat 69 gunung api…"
                  : "Tidak ada gunung yang cocok dengan pencarian."}
              </div>
            ) : (
              groupedVolcanoes.map((group) => (
                <div key={group.level} className="space-y-1">
                  <p className="sticky top-0 z-10 bg-ink/95 px-2 py-1 text-[11px] font-extrabold uppercase tracking-wider text-accent">
                    {group.label} ({group.items.length})
                  </p>
                  <div className="space-y-1">
                    {group.items.map((v) => {
                      const isSelected = v.code === selectedCode;
                      return (
                        <button
                          key={v.code}
                          type="button"
                          onClick={() => {
                            setEduOpen(false);
                            setSelectedCode(v.code);
                            setSearch("");
                            setVolcanoPickerOpen(false);
                          }}
                          className={cn(
                            "flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-2xl px-3 py-2 text-left transition-colors",
                            isSelected
                              ? "bg-primary text-white"
                              : "bg-card/80 text-white hover:bg-card",
                          )}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-white">
                              G. {v.name}{" "}
                              <span className="text-white/70">({v.code})</span>
                            </p>
                            <p className="truncate text-[11px] text-white/70">
                              {v.province}
                            </p>
                          </div>
                          {isSelected && (
                            <Check
                              className="size-4 shrink-0 text-accent"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Mobile: Footer Atribusi Resmi di bawah peta (di desktop tampil sebagai card di bawah legenda) */}
      <AttributionFooter
        updatedAt={meta?.fetched_at}
        dataMode={dataMode}
        variant="dark"
        hideHackathonBrand
        dense
        className={cn(
          "flex-none md:hidden",
          embed
            ? "pb-[calc(5.25rem+env(safe-area-inset-bottom))]"
            : "pb-[calc(0.5rem+env(safe-area-inset-bottom))]",
        )}
      />
    </div>
  );
}
