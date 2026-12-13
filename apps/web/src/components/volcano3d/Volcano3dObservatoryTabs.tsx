import { compassName, OFFICIAL_ATTRIBUTION } from "@vulkas/shared";
import {
  Activity,
  AlertTriangle,
  Camera,
  CloudRain,
  Compass,
  Info,
  Loader2,
  Maximize2,
  RefreshCw,
  Thermometer,
  Wind,
  X,
} from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { VolcanoLevelBadge, type VolcanoLevel } from "@/components/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import {
  fetchVolcano3dHelicorder,
  fetchVolcano3dHelicorderDetail,
  fetchVolcano3dVisual,
  fetchVolcano3dWeather,
  type Volcano3dDetail,
  type Volcano3dHelicorderStation,
  type Volcano3dItem,
  type Volcano3dMeta,
  type Volcano3dVisualCamera,
  type Volcano3dWeatherData,
} from "@/lib/volcano3d-api";
import { cn } from "@/lib/utils";

type ObservatoryTabId = "info" | "cctv" | "seismik" | "cuaca";

const TABS: readonly {
  id: ObservatoryTabId;
  label: string;
  icon: typeof Info;
}[] = [
  { id: "info", label: "Info", icon: Info },
  { id: "cctv", label: "CCTV", icon: Camera },
  { id: "seismik", label: "Seismik", icon: Activity },
  { id: "cuaca", label: "Cuaca", icon: CloudRain },
] as const;

const REFRESH_DEBOUNCE_SEC = 5;

function cacheBust3m(url: string): string {
  const bucket = Math.floor(Date.now() / 180_000);
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}_t=${bucket}`;
}

function fromDirLabel(deg: number | null | undefined): string {
  if (typeof deg !== "number" || !Number.isFinite(deg)) return "—";
  return `${Math.round(deg)}° (dari ${compassName(deg)})`;
}

function blowToLabel(deg: number | null | undefined): string {
  if (typeof deg !== "number" || !Number.isFinite(deg)) return "—";
  return `ke arah ${compassName(deg + 180)}`;
}

function formatAgeInfo(capturedAt: string | null): {
  label: string;
  isStale: boolean;
} {
  if (!capturedAt) return { label: "Waktu frame tidak tercatat", isStale: false };
  const ts = Date.parse(capturedAt);
  if (Number.isNaN(ts)) return { label: capturedAt, isStale: false };
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60_000));
  if (diffMin < 60) {
    return { label: `${diffMin} mnt lalu`, isStale: false };
  }
  const diffHr = Math.round(diffMin / 60);
  return {
    label: diffHr < 48 ? `${diffHr} jam lalu (lama)` : `${capturedAt.slice(0, 16)} (lama)`,
    isStale: true,
  };
}

function fmtZoneRadius(r: number): string {
  return Number.isInteger(r)
    ? `${r} km`
    : `${r.toFixed(1).replace(".", ",")} km`;
}

interface TabFetchState<T> {
  loading: boolean;
  data: T | null;
  meta: Volcano3dMeta | null;
  error: string | null;
}

export interface Volcano3dObservatoryTabsProps {
  volcano: Volcano3dItem;
  detail: Volcano3dDetail | null;
  loadingDetail: boolean;
  onRetryDetail: () => void;
}

export const Volcano3dObservatoryTabs = memo(function Volcano3dObservatoryTabs({
  volcano,
  detail,
  loadingDetail,
  onRetryDetail,
}: Volcano3dObservatoryTabsProps) {
  const [activeTab, setActiveTab] = useState<ObservatoryTabId>("info");

  // Client-side per-volcano caches
  const visualCacheRef = useRef(
    new Map<
      string,
      { data: { total: number; cameras: Volcano3dVisualCamera[] }; meta: Volcano3dMeta }
    >(),
  );
  const heliCacheRef = useRef(
    new Map<
      string,
      { data: { total: number; stations: Volcano3dHelicorderStation[] }; meta: Volcano3dMeta }
    >(),
  );
  const weatherCacheRef = useRef(
    new Map<string, { data: Volcano3dWeatherData; meta: Volcano3dMeta }>(),
  );

  const [visualState, setVisualState] = useState<
    TabFetchState<{ total: number; cameras: Volcano3dVisualCamera[] }>
  >({ loading: false, data: null, meta: null, error: null });

  const [heliState, setHeliState] = useState<
    TabFetchState<{ total: number; stations: Volcano3dHelicorderStation[] }>
  >({ loading: false, data: null, meta: null, error: null });

  const [weatherState, setWeatherState] = useState<
    TabFetchState<Volcano3dWeatherData>
  >({ loading: false, data: null, meta: null, error: null });

  const [cctvCooldown, setCctvCooldown] = useState(0);
  const [modalImage, setModalImage] = useState<{
    title: string;
    subtitle: string;
    url: string;
    source: string;
  } | null>(null);
  const [loadingFullScnl, setLoadingFullScnl] = useState<string | null>(null);

  // Cooldown timer 5 detik untuk tombol Refresh CCTV
  useEffect(() => {
    if (cctvCooldown <= 0) return;
    const id = window.setInterval(() => {
      setCctvCooldown((c) => (c <= 1 ? 0 : c - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cctvCooldown]);

  const loadVisual = useCallback(
    async (code: string, force = false) => {
      if (!force) {
        const cached = visualCacheRef.current.get(code);
        if (cached) {
          setVisualState({
            loading: false,
            data: cached.data,
            meta: cached.meta,
            error: null,
          });
          return;
        }
      }
      setVisualState((s) => ({ ...s, loading: true, error: null }));
      try {
        const res = await fetchVolcano3dVisual(code);
        visualCacheRef.current.set(code, res);
        setVisualState({
          loading: false,
          data: res.data,
          meta: res.meta,
          error: null,
        });
      } catch (err) {
        setVisualState({
          loading: false,
          data: null,
          meta: null,
          error:
            err instanceof Error
              ? err.message
              : "Gagal memuat daftar kamera CCTV / Thermal.",
        });
      }
    },
    [],
  );

  const loadHelicorder = useCallback(
    async (code: string, force = false) => {
      if (!force) {
        const cached = heliCacheRef.current.get(code);
        if (cached) {
          setHeliState({
            loading: false,
            data: cached.data,
            meta: cached.meta,
            error: null,
          });
          return;
        }
      }
      setHeliState((s) => ({ ...s, loading: true, error: null }));
      try {
        const res = await fetchVolcano3dHelicorder(code);
        heliCacheRef.current.set(code, res);
        setHeliState({
          loading: false,
          data: res.data,
          meta: res.meta,
          error: null,
        });
      } catch (err) {
        setHeliState({
          loading: false,
          data: null,
          meta: null,
          error:
            err instanceof Error
              ? err.message
              : "Gagal memuat daftar stasiun seismik helicorder.",
        });
      }
    },
    [],
  );

  const loadWeather = useCallback(
    async (code: string, force = false) => {
      if (!force) {
        const cached = weatherCacheRef.current.get(code);
        if (cached) {
          setWeatherState({
            loading: false,
            data: cached.data,
            meta: cached.meta,
            error: null,
          });
          return;
        }
      }
      setWeatherState((s) => ({ ...s, loading: true, error: null }));
      try {
        const res = await fetchVolcano3dWeather(code);
        weatherCacheRef.current.set(code, res);
        setWeatherState({
          loading: false,
          data: res.data,
          meta: res.meta,
          error: null,
        });
      } catch (err) {
        setWeatherState({
          loading: false,
          data: null,
          meta: null,
          error:
            err instanceof Error
              ? err.message
              : "Gagal memuat data cuaca puncak Open-Meteo.",
        });
      }
    },
    [],
  );

  // Lazy-load tab aktif saat tab atau gunung berubah
  useEffect(() => {
    if (activeTab === "cctv") {
      void loadVisual(volcano.code);
    } else if (activeTab === "seismik") {
      void loadHelicorder(volcano.code);
    } else if (activeTab === "cuaca") {
      void loadWeather(volcano.code);
    }
  }, [activeTab, volcano.code, loadVisual, loadHelicorder, loadWeather]);

  const handleRefreshCctv = () => {
    if (cctvCooldown > 0) return;
    setCctvCooldown(REFRESH_DEBOUNCE_SEC);
    void loadVisual(volcano.code, true);
  };

  const handleOpenHelicorderFull = async (st: Volcano3dHelicorderStation) => {
    setLoadingFullScnl(st.scnl);
    try {
      const res = await fetchVolcano3dHelicorderDetail(st.scnl);
      const url = res.data.image ?? st.image;
      if (url) {
        setModalImage({
          title: `Helicorder ${res.data.scnl || st.scnl}`,
          subtitle: `${res.data.station || st.station} · ${res.data.channel || st.channel}`,
          url: cacheBust3m(url),
          source: OFFICIAL_ATTRIBUTION.provider,
        });
      }
    } catch {
      if (st.image) {
        setModalImage({
          title: `Helicorder ${st.scnl}`,
          subtitle: `${st.station} · ${st.channel} (pratinjau)`,
          url: cacheBust3m(st.image),
          source: OFFICIAL_ATTRIBUTION.provider,
        });
      }
    } finally {
      setLoadingFullScnl(null);
    }
  };

  const hasLaharHazard = useMemo(
    () =>
      Boolean(
        detail?.rekomendasi.hazards.some((h) => /lahar/i.test(h)) ||
          (detail?.rekomendasi.text && /lahar/i.test(detail.rekomendasi.text)),
      ),
    [detail],
  );

  const weatherSummary = useMemo(() => {
    const hourly = weatherState.data?.hourly ?? [];
    const maxRain = Math.max(
      0.1,
      ...hourly.map((h) => h.precipitation ?? 0),
    );
    const totalRain12h = hourly.reduce(
      (sum, h) => sum + (h.precipitation ?? 0),
      0,
    );
    const maxProb = Math.max(
      0,
      ...hourly.map((h) => h.precipitation_probability ?? 0),
    );
    const first700 = hourly[0] ?? null;
    return { hourly, maxRain, totalRain12h, maxProb, first700 };
  }, [weatherState.data]);

  const activeLevel = volcano.level as VolcanoLevel;

  return (
    <div className="flex flex-col gap-3">
      {/* Bar 4 Tab Pos Pengamatan */}
      <div
        role="tablist"
        aria-label="Pantau pos pengamatan"
        className="grid grid-cols-4 gap-1 rounded-full border border-[#2a2456] bg-[#0f0b2c] p-1"
      >
        {TABS.map((t) => {
          const Icon = t.icon;
          const selected = activeTab === t.id;
          return (
            <button
              key={t.id}
              id={`t-${t.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`tab-${t.id}`}
              onClick={() => setActiveTab(t.id)}
              className={cn(
                "flex cursor-pointer items-center justify-center gap-1 rounded-full px-2 py-1.5 text-[11px] font-bold transition-colors",
                selected
                  ? "bg-[#fed41e] text-[#0f0b2c]"
                  : "text-[#b6b3cc] hover:text-white",
              )}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: INFO */}
      {activeTab === "info" && (
        <div id="tab-info" role="tabpanel" className="space-y-3">
          <Card className="border border-[#2a2456] bg-[#0f0b2c] text-white">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <VolcanoLevelBadge
                  level={activeLevel}
                  label={volcano.level_label}
                />
                <span className="rounded-full bg-[#18133d] px-2.5 py-1 text-[11px] font-bold text-[#b6b3cc]">
                  {volcano.code}
                </span>
              </div>
              <CardTitle className="mt-2 text-xl text-white">
                G. {volcano.name}
              </CardTitle>
              <p className="text-xs text-[#b6b3cc]">
                {volcano.regency}
                {volcano.province ? `, ${volcano.province}` : ""}
              </p>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2 pt-0 text-xs">
              <div className="rounded-2xl bg-[#18133d] p-2.5">
                <span className="block text-[10px] uppercase text-[#b6b3cc]">
                  Elevasi Puncak
                </span>
                <strong className="text-sm font-extrabold text-white">
                  {volcano.elevation.toLocaleString("id-ID")} mdpl
                </strong>
              </div>
              <div className="rounded-2xl bg-[#18133d] p-2.5">
                <span className="block text-[10px] uppercase text-[#b6b3cc]">
                  Berlaku Sejak
                </span>
                <strong className="text-sm font-extrabold text-white">
                  {volcano.since_date ?? "—"}
                </strong>
              </div>
              <div className="col-span-2 flex items-center gap-2 rounded-2xl bg-[#18133d] px-3 py-2 text-[11px] text-[#b6b3cc]">
                <Compass
                  className="size-3.5 text-[#fed41e]"
                  aria-hidden="true"
                />
                <span>
                  {volcano.lat.toFixed(4)}, {volcano.lng.toFixed(4)} (
                  {volcano.tz})
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Zona Terdeteksi + Rekomendasi Original MAGMA */}
          <Card className="border border-[#2a2456] bg-[#0f0b2c] text-white">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-sm text-white">
                  Rekomendasi Resmi PVMBG
                </CardTitle>
                {detail?.rekomendasi.engine && (
                  <span className="rounded-full bg-[#18133d] px-2 py-0.5 text-[10px] font-semibold text-[#b6b3cc]">
                    {detail.rekomendasi.engine}
                  </span>
                )}
              </div>
              {detail?.rekomendasi.report_date && (
                <p className="text-[11px] text-[#b6b3cc]">
                  Laporan tanggal {detail.rekomendasi.report_date}
                </p>
              )}
            </CardHeader>
            <CardContent className="space-y-3 pt-0 text-xs">
              {loadingDetail ? (
                <div className="flex items-center gap-2 py-2 text-[#b6b3cc]">
                  <Loader2 className="size-4 animate-spin text-[#fed41e]" />
                  <span>Memuat rekomendasi resmi…</span>
                </div>
              ) : !detail ? (
                <div className="space-y-2">
                  <p className="text-[#b6b3cc]">
                    Data detail gunung belum berhasil dimuat.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={onRetryDetail}
                    className="h-8 text-[11px]"
                  >
                    Coba lagi
                  </Button>
                </div>
              ) : (
                <>
                  {detail.rekomendasi.hazards.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {detail.rekomendasi.hazards.map((tag) => (
                        <Badge
                          key={tag}
                          variant="alert-soft"
                          className="bg-[#f2994a]/20 text-[#fed41e]"
                        >
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  )}

                  {detail.rekomendasi.zones.length > 0 && (
                    <div className="space-y-1.5 rounded-2xl bg-[#18133d] p-2.5 text-[11px]">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#b6b3cc]">
                        Zona Divisualisasikan di Peta 3D
                      </p>
                      <ul className="space-y-1.5">
                        {detail.rekomendasi.zones.map((z, idx) => (
                          <li key={idx} className="leading-snug">
                            <span
                              className={cn(
                                "mr-1.5 inline-block size-2 rounded-full",
                                z.type === "circle"
                                  ? "bg-[#f65a4b]"
                                  : "bg-[#f2994a]",
                              )}
                            />
                            <strong className="text-white">
                              {z.type === "circle"
                                ? `Radius ${fmtZoneRadius(z.radius_km)}`
                                : `Sektor ${(z.directions ?? []).join(", ")} ${fmtZoneRadius(z.radius_km)}`}
                            </strong>
                            {z.snippet && (
                              <span className="block pl-3.5 text-[10px] italic text-[#b6b3cc]">
                                &ldquo;{z.snippet}&rdquo;
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div>
                    <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#b6b3cc]">
                      Teks Original MAGMA (Utuh)
                    </p>
                    <p className="whitespace-pre-line leading-relaxed text-[#e7ecf2]">
                      {detail.rekomendasi.text ||
                        "Belum ada teks rekomendasi pada laporan terbaru."}
                    </p>
                  </div>
                </>
              )}

              <p className="border-t border-[#2a2456] pt-2 text-[10px] text-[#b6b3cc]">
                Sumber: {OFFICIAL_ATTRIBUTION.provider} ·{" "}
                {OFFICIAL_ATTRIBUTION.disclaimer}
              </p>
            </CardContent>
          </Card>

          {/* Ringkasan VAR Terbaru */}
          {detail?.var_latest && (
            <Card className="border border-[#2a2456] bg-[#0f0b2c] text-white">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-white">
                  Pengamatan VAR Terbaru
                </CardTitle>
                <p className="text-[11px] text-[#b6b3cc]">
                  {detail.var_latest.time_label}
                  {detail.var_latest.author
                    ? ` · ${detail.var_latest.author}`
                    : ""}
                </p>
              </CardHeader>
              <CardContent className="space-y-2 pt-0 text-[11px] text-[#e7ecf2]">
                {detail.var_latest.visual && (
                  <div>
                    <span className="font-bold text-[#fed41e]">Visual: </span>
                    <span>{detail.var_latest.visual}</span>
                  </div>
                )}
                {detail.var_latest.climatology && (
                  <div>
                    <span className="font-bold text-[#fed41e]">
                      Klimatologi:{" "}
                    </span>
                    <span>{detail.var_latest.climatology}</span>
                  </div>
                )}
                {detail.var_latest.seismic.length > 0 && (
                  <div>
                    <span className="font-bold text-[#fed41e]">Kegempaan:</span>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[#b6b3cc]">
                      {detail.var_latest.seismic.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* VONA Terakhir */}
          {detail?.vona_latest && (
            <Card className="border border-[#2a2456] bg-[#0f0b2c] text-white">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm text-white">
                    VONA Terakhir
                  </CardTitle>
                  {detail.vona_latest.aviation_color && (
                    <Badge variant="alert">
                      {detail.vona_latest.aviation_color}
                    </Badge>
                  )}
                </div>
                <p className="text-[11px] text-[#b6b3cc]">
                  {detail.vona_latest.time_label}
                </p>
              </CardHeader>
              <CardContent className="pt-0 text-[11px] leading-relaxed text-[#e7ecf2]">
                {detail.vona_latest.description || detail.vona_latest.summary}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* TAB 2: CCTV / THERMAL */}
      {activeTab === "cctv" && (
        <div id="tab-cctv" role="tabpanel" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-white">
              Kamera Pos Pengamatan ({visualState.data?.cameras.length ?? 0})
            </p>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={visualState.loading || cctvCooldown > 0}
              onClick={handleRefreshCctv}
              className="h-8 px-3 text-[11px]"
            >
              <RefreshCw
                className={cn(
                  "size-3.5",
                  visualState.loading && "animate-spin",
                )}
                aria-hidden="true"
              />
              <span>
                {cctvCooldown > 0 ? `Tunggu ${cctvCooldown}d` : "Refresh"}
              </span>
            </Button>
          </div>

          {visualState.loading ? (
            <div className="flex items-center gap-2 rounded-2xl bg-[#0f0b2c] p-4 text-xs text-[#b6b3cc]">
              <Loader2 className="size-4 animate-spin text-[#fed41e]" />
              <span>Memuat frame CCTV / Thermal…</span>
            </div>
          ) : visualState.error ? (
            <Card className="border border-[#f65a4b]/50 bg-[#0f0b2c] p-4 text-xs text-white">
              <p className="text-[#f65a4b]">{visualState.error}</p>
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => void loadVisual(volcano.code, true)}
                className="mt-2 h-8 text-[11px]"
              >
                Coba lagi
              </Button>
            </Card>
          ) : !visualState.data || visualState.data.cameras.length === 0 ? (
            <Card className="border border-[#2a2456] bg-[#0f0b2c] p-4 text-xs text-[#b6b3cc]">
              Tidak ada kamera CCTV / Thermal tercatat untuk G. {volcano.name}.
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
              {visualState.data.cameras.map((cam) => {
                const age = formatAgeInfo(cam.captured_at);
                return (
                  <Card
                    key={cam.id || cam.station}
                    className="overflow-hidden border border-[#2a2456] bg-[#0f0b2c] text-white"
                  >
                    {cam.image && (
                      <button
                        type="button"
                        onClick={() =>
                          setModalImage({
                            title: `${cam.station || "Kamera"} (${cam.sensor || "CCTV"})`,
                            subtitle: age.label,
                            url: cam.image!,
                            source: OFFICIAL_ATTRIBUTION.provider,
                          })
                        }
                        className="group relative block w-full cursor-pointer overflow-hidden bg-black"
                      >
                        <img
                          src={cam.image}
                          alt={`Kamera ${cam.station}`}
                          loading="lazy"
                          decoding="async"
                          className="h-40 w-full object-cover transition-transform group-hover:scale-[1.02]"
                        />
                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-[#0f0b2c]/90 px-2 py-0.5 text-[10px] font-bold text-white">
                          <Maximize2 className="size-3" aria-hidden="true" />
                          Perbesar
                        </span>
                      </button>
                    )}
                    <div className="flex items-center justify-between gap-2 p-2.5 text-[11px]">
                      <div>
                        <strong className="block text-white">
                          {cam.station || "Pos Pengamatan"}
                        </strong>
                        <span
                          className={cn(
                            "text-[10px]",
                            age.isStale ? "text-[#f2994a]" : "text-[#b6b3cc]",
                          )}
                        >
                          {age.label}
                        </span>
                      </div>
                      {cam.sensor && (
                        <Badge variant="primary" className="text-[10px]">
                          {cam.sensor}
                        </Badge>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          <p className="text-[10px] text-[#b6b3cc]">
            Sumber: {OFFICIAL_ATTRIBUTION.provider}
            {visualState.meta?.mode ? ` · ${visualState.meta.mode}` : ""} ·{" "}
            {OFFICIAL_ATTRIBUTION.disclaimer}
          </p>
        </div>
      )}

      {/* TAB 3: SEISMIK (HELICORDER) */}
      {activeTab === "seismik" && (
        <div id="tab-seismik" role="tabpanel" className="space-y-3">
          {heliState.loading ? (
            <div className="flex items-center gap-2 rounded-2xl bg-[#0f0b2c] p-4 text-xs text-[#b6b3cc]">
              <Loader2 className="size-4 animate-spin text-[#fed41e]" />
              <span>Memuat stasiun seismik helicorder…</span>
            </div>
          ) : heliState.error ? (
            <Card className="border border-[#f65a4b]/50 bg-[#0f0b2c] p-4 text-xs text-white">
              <p className="text-[#f65a4b]">{heliState.error}</p>
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => void loadHelicorder(volcano.code, true)}
                className="mt-2 h-8 text-[11px]"
              >
                Coba lagi
              </Button>
            </Card>
          ) : !heliState.data || heliState.data.stations.length === 0 ? (
            <Card className="border border-[#2a2456] bg-[#0f0b2c] p-4 text-xs text-[#b6b3cc]">
              Tidak ada stasiun seismik helicorder tercatat untuk G.{" "}
              {volcano.name}.
            </Card>
          ) : (
            <div className="space-y-2.5">
              {heliState.data.stations.map((st) => (
                <Card
                  key={st.scnl}
                  className="overflow-hidden border border-[#2a2456] bg-[#0f0b2c] text-white"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[#2a2456] px-3 py-2 text-[11px]">
                    <div>
                      <strong className="font-mono text-white">
                        {st.scnl}
                      </strong>
                      <span className="block text-[10px] text-[#b6b3cc]">
                        {st.station} · {st.channel} ({st.network})
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={loadingFullScnl === st.scnl}
                      onClick={() => void handleOpenHelicorderFull(st)}
                      className="h-7 px-2.5 text-[10px]"
                    >
                      {loadingFullScnl === st.scnl ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Maximize2 className="size-3" aria-hidden="true" />
                      )}
                      <span>Full Size</span>
                    </Button>
                  </div>
                  {st.image && (
                    <img
                      src={cacheBust3m(st.image)}
                      alt={`Helicorder ${st.scnl}`}
                      loading="lazy"
                      decoding="async"
                      className="max-h-44 w-full bg-white object-contain"
                    />
                  )}
                </Card>
              ))}
            </div>
          )}

          <p className="text-[10px] text-[#b6b3cc]">
            Sumber: {OFFICIAL_ATTRIBUTION.provider}
            {heliState.meta?.mode ? ` · ${heliState.meta.mode}` : ""} ·{" "}
            {OFFICIAL_ATTRIBUTION.disclaimer}
          </p>
        </div>
      )}

      {/* TAB 4: CUACA PUNCAK (OPEN-METEO) */}
      {activeTab === "cuaca" && (
        <div id="tab-cuaca" role="tabpanel" className="space-y-3">
          {weatherState.loading ? (
            <div className="flex items-center gap-2 rounded-2xl bg-[#0f0b2c] p-4 text-xs text-[#b6b3cc]">
              <Loader2 className="size-4 animate-spin text-[#fed41e]" />
              <span>Memuat cuaca puncak Open-Meteo…</span>
            </div>
          ) : weatherState.error ? (
            <Card className="border border-[#f65a4b]/50 bg-[#0f0b2c] p-4 text-xs text-white">
              <p className="text-[#f65a4b]">{weatherState.error}</p>
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => void loadWeather(volcano.code, true)}
                className="mt-2 h-8 text-[11px]"
              >
                Coba lagi
              </Button>
            </Card>
          ) : weatherState.data ? (
            <>
              {/* 4 Kotak Metrik Cuaca Puncak */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-2xl border border-[#2a2456] bg-[#0f0b2c] p-3">
                  <span className="flex items-center gap-1 text-[10px] uppercase text-[#b6b3cc]">
                    <Thermometer className="size-3 text-[#fed41e]" />
                    Suhu Puncak
                  </span>
                  <strong className="mt-1 block text-lg font-extrabold text-white">
                    {weatherState.data.current.temperature_2m ?? "—"} °C
                  </strong>
                  <span className="text-[10px] text-[#b6b3cc]">
                    RH {weatherState.data.current.relative_humidity_2m ?? "—"}%
                    · {weatherState.data.elevation ?? volcano.elevation} m
                  </span>
                </div>

                <div className="rounded-2xl border border-[#2a2456] bg-[#0f0b2c] p-3">
                  <span className="flex items-center gap-1 text-[10px] uppercase text-[#b6b3cc]">
                    <CloudRain className="size-3 text-[#303cec]" />
                    Curah Hujan
                  </span>
                  <strong className="mt-1 block text-lg font-extrabold text-white">
                    {weatherState.data.current.precipitation ?? 0} mm/jam
                  </strong>
                  <span className="text-[10px] text-[#b6b3cc]">
                    Total 12 jam: {weatherSummary.totalRain12h.toFixed(1)} mm
                  </span>
                </div>

                <div className="rounded-2xl border border-[#2a2456] bg-[#0f0b2c] p-3">
                  <span className="flex items-center gap-1 text-[10px] uppercase text-[#b6b3cc]">
                    <Wind className="size-3 text-[#fed41e]" />
                    Angin 10 m
                  </span>
                  <strong className="mt-1 block text-base font-extrabold text-white">
                    {weatherState.data.current.wind_speed_10m ?? "—"} km/j
                  </strong>
                  <span className="text-[10px] text-[#b6b3cc]">
                    {fromDirLabel(weatherState.data.current.wind_direction_10m)}
                  </span>
                </div>

                <div className="rounded-2xl border border-[#2a2456] bg-[#0f0b2c] p-3">
                  <span className="flex items-center gap-1 text-[10px] uppercase text-[#b6b3cc]">
                    <Wind className="size-3 text-[#f2994a]" />
                    Angin 700 hPa (~3 km)
                  </span>
                  <strong className="mt-1 block text-base font-extrabold text-white">
                    {weatherSummary.first700?.wind_speed_700hPa ?? "—"} km/j
                  </strong>
                  <span className="text-[10px] text-[#b6b3cc]">
                    {blowToLabel(weatherSummary.first700?.wind_direction_700hPa)}
                  </span>
                </div>
              </div>

              {/* Grafik Batang Hujan 12 Jam */}
              <Card className="border border-[#2a2456] bg-[#0f0b2c] p-3 text-white">
                <p className="mb-2 text-[11px] font-bold">
                  Prakiraan Curah Hujan 12 Jam Ke Depan (mm/jam)
                </p>
                <div className="grid h-24 grid-cols-12 items-end gap-1 pt-2">
                  {weatherSummary.hourly.slice(0, 12).map((h, i) => {
                    const precip = h.precipitation ?? 0;
                    const pct = Math.max(
                      4,
                      Math.round((precip / weatherSummary.maxRain) * 100),
                    );
                    const isPeak =
                      precip > 0 && precip >= weatherSummary.maxRain * 0.85;
                    const hh = h.time.slice(11, 13) || String(i);
                    return (
                      <div
                        key={h.time}
                        title={`${h.time.slice(11, 16)}: ${precip} mm (${h.precipitation_probability ?? 0}%)`}
                        className="flex h-full flex-col items-center justify-end gap-1"
                      >
                        <div className="flex w-full flex-1 items-end">
                          <div
                            style={{ height: `${pct}%` }}
                            className={cn(
                              "w-full rounded-t-md",
                              isPeak
                                ? "bg-[#fed41e]"
                                : precip > 0
                                  ? "bg-[#303cec]"
                                  : "bg-[#2a2456]",
                            )}
                          />
                        </div>
                        <span className="text-[9px] text-[#b6b3cc]">{hh}</span>
                      </div>
                    );
                  })}
                </div>
              </Card>

              {/* Konteks Kesiapsiagaan Lahar Hujan */}
              {hasLaharHazard && (
                <div className="rounded-2xl border border-[#f2994a]/50 bg-[#f2994a]/15 p-3 text-[11px] text-white">
                  <p className="flex items-center gap-1.5 font-extrabold text-[#fed41e]">
                    <AlertTriangle className="size-3.5" aria-hidden="true" />
                    Konteks Kesiapsiagaan Lahar Hujan
                  </p>
                  <p className="mt-1 leading-relaxed text-[#e7ecf2]">
                    Rekomendasi resmi G. {volcano.name} menyebut potensi lahar.
                    Prakiraan hujan 12 jam puncak:{" "}
                    <strong>{weatherSummary.totalRain12h.toFixed(1)} mm</strong>{" "}
                    (peluang maks. {weatherSummary.maxProb}%). Waspadai aliran
                    sungai yang berhulu di puncak saat hujan deras.
                  </p>
                </div>
              )}

              <p className="text-[10px] text-[#b6b3cc]">
                Sumber: {weatherState.meta?.source ?? "Open-Meteo.com (CC BY 4.0)"} ·{" "}
                {OFFICIAL_ATTRIBUTION.disclaimer}
              </p>
            </>
          ) : null}
        </div>
      )}

      {/* Modal Gambar CCTV / Helicorder Ber-atribusi */}
      {modalImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="obs-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f0b2c]/90 p-4"
          onClick={() => setModalImage(null)}
        >
          <div
            className="w-full max-w-3xl overflow-hidden rounded-[24px] border border-[#2a2456] bg-[#18133d] text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#2a2456] px-4 py-3">
              <div>
                <h2 id="obs-modal-title" className="text-sm font-extrabold">
                  {modalImage.title}
                </h2>
                <p className="text-[11px] text-[#b6b3cc]">
                  {modalImage.subtitle}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setModalImage(null)}
                className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-[#0f0b2c] text-white hover:bg-[#2a2456]"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="bg-[#0f0b2c] p-3">
              <img
                src={modalImage.url}
                alt={modalImage.title}
                decoding="async"
                className="max-h-[70dvh] w-full rounded-2xl object-contain"
              />
            </div>
            <p className="border-t border-[#2a2456] px-4 py-2.5 text-[11px] text-[#b6b3cc]">
              Sumber: {modalImage.source} · {OFFICIAL_ATTRIBUTION.disclaimer}
            </p>
          </div>
        </div>
      )}
    </div>
  );
});
