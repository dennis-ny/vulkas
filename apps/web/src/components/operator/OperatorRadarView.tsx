import type { VulnerabilityCategory } from "@vulkas/shared";
import {
  AlertTriangle,
  ExternalLink,
  Filter,
  Home,
  Loader2,
  Radio,
  RefreshCw,
} from "lucide-react";
import { useMemo, useState } from "react";
import { VolcanoLevelBadge } from "@/components/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui";
import {
  DEFAULT_OPERATOR_FILTERS,
  filterOperatorPins,
  type OperatorOverviewVolcanoDto,
  type OperatorPinFilterState,
  type OperatorRadarOverviewResponse,
  type OperatorStatusFilter,
  type OperatorVolcanoRadarResponse,
  type VolcanoSelectorOption,
  VULNERABILITY_COLOR_MAP,
} from "@/lib/operator-radar";
import { getNearbyVillagesForVolcano } from "@/lib/operator-villages";
import { cn } from "@/lib/utils";
import { OperatorPinDetailPanel } from "./OperatorPinDetailPanel";
import { OperatorRadarMap } from "./OperatorRadarMap";

export interface OperatorRadarViewProps {
  overview: OperatorRadarOverviewResponse | null;
  volcanoOptions: readonly VolcanoSelectorOption[];
  selectedVolcanoCode: string;
  radarData: OperatorVolcanoRadarResponse | null;
  loading: boolean;
  errorMessage: string | null;
  sseConnected: boolean;
  onSelectVolcano: (code: string) => void;
  onOpen3dTab: (code: string) => void;
  onRefresh: () => void;
}

const VULNERABILITY_KEYS: readonly VulnerabilityCategory[] = [
  "elderly",
  "disability",
  "pregnant",
  "general",
];

function clampLevel(level: number): 1 | 2 | 3 | 4 {
  if (level <= 1) return 1;
  if (level === 2) return 2;
  if (level === 3) return 3;
  return 4;
}

/**
 * Tab Utama R-01: Radar Evakuasi di Dashboard Pusdalops.
 * - Banner peringatan gunung kritis (Level IV / VEN 24 jam / Drill)
 * - Pemilih 69 gunung api + pintasan Buka Kontur 3D
 * - 3 kartu statistik color-blocked (#303CEC, #0F0B2C, #F65A4B)
 * - Baris filter cepat (Kategori, Status/Mobilitas, Zona Larangan, Kesegaran GPS)
 * - Peta MapLibre + Panel Samping R-02
 */
export function OperatorRadarView({
  overview,
  volcanoOptions,
  selectedVolcanoCode,
  radarData,
  loading,
  errorMessage,
  sseConnected,
  onSelectVolcano,
  onOpen3dTab,
  onRefresh,
}: OperatorRadarViewProps) {
  const [filters, setFilters] = useState<OperatorPinFilterState>(
    DEFAULT_OPERATOR_FILTERS,
  );
  const [selectedPinTag, setSelectedPinTag] = useState<string | null>(null);

  const criticalBannerTarget: OperatorOverviewVolcanoDto | null = useMemo(() => {
    const list = overview?.critical_volcanoes ?? [];
    return (
      list.find((v) => v.active_drill !== null) ??
      list.find((v) => v.official_status_level >= 4) ??
      list[0] ??
      null
    );
  }, [overview]);

  const allPins = radarData?.pins ?? [];
  const filteredPins = useMemo(
    () => filterOperatorPins(allPins, filters),
    [allPins, filters],
  );
  const nearbyVillages = useMemo(
    () => getNearbyVillagesForVolcano(radarData?.volcano ?? null),
    [radarData?.volcano],
  );

  const selectedOption =
    volcanoOptions.find((v) => v.code === selectedVolcanoCode) ?? null;

  const totalDevices24h =
    radarData?.summary.total_devices_24h ??
    selectedOption?.total_devices_24h ??
    0;
  const vulnerableCount24h =
    radarData?.summary.vulnerable_count_24h ??
    selectedOption?.vulnerable_count_24h ??
    0;
  const needHelpActiveCount =
    radarData?.stats?.by_bucket.need_help_active ?? 0;
  const insidePrimaryCount = radarData?.stats?.inside_primary_zone ?? 0;

  const volcanoLevel = clampLevel(
    radarData?.volcano.official_status_level ??
      selectedOption?.official_status_level ??
      1,
  );
  const volcanoName =
    radarData?.volcano.name ?? selectedOption?.name ?? selectedVolcanoCode;
  const volcanoRegion = [
    radarData?.volcano.regency ?? selectedOption?.regency,
    radarData?.volcano.province ?? selectedOption?.province,
  ]
    .filter(Boolean)
    .join(", ");
  const volcanoSince =
    radarData?.volcano.status_since ?? selectedOption?.status_since ?? null;

  const byVuln = radarData?.stats?.by_vulnerability ?? {
    general: 0,
    elderly: 0,
    disability: 0,
    pregnant: 0,
  };

  return (
    <div data-screen="R-01" className="space-y-4">
      {/* 1. Banner Peringatan Gunung Kritis */}
      {criticalBannerTarget && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[#F65A4B]/30 bg-[#F65A4B]/10 px-4 py-3 text-xs text-foreground"
        >
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[#F65A4B] text-white">
              <AlertTriangle className="size-4" aria-hidden="true" />
            </span>
            <p className="font-bold leading-snug">
              <span className="text-[#F65A4B]">PERINGATAN AKTIF:</span> G.{" "}
              {criticalBannerTarget.name} —{" "}
              {criticalBannerTarget.official_status_label}
              {criticalBannerTarget.active_drill ? " · [SIMULASI DRILL]" : ""} ·{" "}
              {criticalBannerTarget.total_devices_24h} perangkat warga
              terdeteksi ({criticalBannerTarget.vulnerable_count_24h} kelompok
              rentan)
            </p>
          </div>
          {criticalBannerTarget.code !== selectedVolcanoCode && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="h-8 px-3.5 text-xs"
              onClick={() => onSelectVolcano(criticalBannerTarget.code)}
            >
              Fokus ke Gunung Ini
            </Button>
          )}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs font-bold text-destructive"
        >
          {errorMessage}
        </div>
      )}

      {/* 2. Baris Pemilih Gunung + 3 Kartu Statistik Color-Blocked */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Pemilih Gunung Api (4 kolom) */}
        <Card className="border-border/80 lg:col-span-5">
          <CardContent className="flex h-full flex-col justify-between gap-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Gunung Api Pantauan ({volcanoOptions.length})
              </span>
              <div className="flex items-center gap-1.5">
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                    sseConnected
                      ? "bg-safe-soft text-safe"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  <Radio className="size-3" aria-hidden="true" />
                  {sseConnected ? "Live SSE" : "Menghubungkan"}
                </span>
                <button
                  type="button"
                  onClick={onRefresh}
                  title="Muat ulang data radar"
                  className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <RefreshCw
                    className={cn("size-3.5", loading && "animate-spin")}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>

            <Select
              value={selectedVolcanoCode}
              onValueChange={onSelectVolcano}
            >
              <SelectTrigger aria-label="Pilih gunung api">
                <SelectValue placeholder="Pilih gunung api" />
              </SelectTrigger>
              <SelectContent>
                {volcanoOptions.map((v) => (
                  <SelectItem key={v.code} value={v.code}>
                    {v.active_drill ? "[DRILL] " : ""}G. {v.name} ({v.code}) —{" "}
                    {v.official_status_label}
                    {v.total_devices_24h > 0
                      ? ` · ${v.total_devices_24h} perangkat`
                      : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <VolcanoLevelBadge level={volcanoLevel} compact />
                {volcanoSince && (
                  <span className="text-xs font-medium text-muted-foreground">
                    sejak {volcanoSince}
                  </span>
                )}
                {radarData?.active_drill && (
                  <Badge variant="accent">DRILL LEVEL IV</Badge>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 px-3 text-[11px]"
                  onClick={() => onOpen3dTab(selectedVolcanoCode)}
                >
                  <span>Buka Kontur 3D</span>
                  <ExternalLink className="size-3" aria-hidden="true" />
                </Button>
              </div>
            </div>

            {volcanoRegion && (
              <p className="text-xs font-medium text-muted-foreground">
                G. {volcanoName} — {volcanoRegion}
                {radarData && !radarData.privacy_locked
                  ? ` · ${insidePrimaryCount} di dalam radius larangan`
                  : ""}
              </p>
            )}
          </CardContent>
        </Card>

        {/* 3 Kartu Statistik Color-Blocked (7 kolom) */}
        <div className="grid gap-3 sm:grid-cols-3 lg:col-span-7">
          <Card className="bg-primary text-primary-foreground">
            <CardContent className="flex h-full flex-col justify-between p-4">
              <span className="text-xs font-bold text-white/85">
                Total Warga Terdeteksi (≤ 30 km)
              </span>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-4xl font-extrabold tracking-tight">
                  {totalDevices24h}
                </span>
                <span className="text-[11px] font-semibold text-white/80">
                  24 jam terakhir
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-ink text-white">
            <CardContent className="flex h-full flex-col justify-between p-4">
              <span className="text-xs font-bold text-white/80">
                Kelompok Rentan (Lansia · Disabilitas · Hamil)
              </span>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-4xl font-extrabold tracking-tight text-accent">
                  {vulnerableCount24h}
                </span>
                <span className="text-[11px] font-semibold text-white/75">
                  Prioritas evakuasi
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-destructive text-destructive-foreground">
            <CardContent className="flex h-full flex-col justify-between p-4">
              <span className="text-xs font-bold text-white/90">
                Butuh Bantuan Aktif (Diam di Lokasi)
              </span>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-4xl font-extrabold tracking-tight">
                  {radarData?.privacy_locked ? "—" : needHelpActiveCount}
                </span>
                <span className="text-[11px] font-semibold text-white/85">
                  {radarData?.privacy_locked
                    ? "Mode Privasi"
                    : "Sinyal < 15 mnt"}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* 3. Baris Filter Cepat (Kategori, Status/Mobilitas, Zona, Kesegaran GPS) */}
      <Card className="border-border/80">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3.5">
          {/* Filter Kategori */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-xs font-bold text-muted-foreground">
              <Filter className="size-3.5" aria-hidden="true" />
              Kategori:
            </span>
            <button
              type="button"
              onClick={() =>
                setFilters((prev) => ({ ...prev, vulnerability: "all" }))
              }
              className={cn(
                "cursor-pointer rounded-full border px-3 py-1 text-xs font-bold transition-colors",
                filters.vulnerability === "all"
                  ? "border-ink bg-ink text-white"
                  : "border-border bg-card text-foreground hover:bg-muted",
              )}
            >
              Semua ({allPins.length})
            </button>
            {VULNERABILITY_KEYS.map((key) => {
              const meta = VULNERABILITY_COLOR_MAP[key];
              const active = filters.vulnerability === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, vulnerability: key }))
                  }
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition-colors",
                    active
                      ? "border-ink bg-ink text-white"
                      : "border-border bg-card text-foreground hover:bg-muted",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-full"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span>
                    {meta.label} ({byVuln[key]})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Filter Status, Zona, & Kesegaran */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter status darurat warga"
              value={filters.status}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  status: e.target.value as OperatorStatusFilter,
                }))
              }
              className="h-8 cursor-pointer rounded-full border border-border bg-card px-3 text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="all">Status: Semua</option>
              <option value="need_help_diam">Butuh Bantuan (Diam)</option>
              <option value="moving_or_evacuating">Bergerak / Mengungsi</option>
              <option value="unresponsive">Belum Merespons</option>
              <option value="safe_or_exited">Sudah Aman / Keluar Radius</option>
            </select>

            <button
              type="button"
              onClick={() =>
                setFilters((prev) => ({
                  ...prev,
                  insideDangerOnly: !prev.insideDangerOnly,
                }))
              }
              className={cn(
                "cursor-pointer rounded-full border px-3 py-1.5 text-xs font-bold transition-colors",
                filters.insideDangerOnly
                  ? "border-destructive bg-destructive text-white"
                  : "border-border bg-card text-foreground hover:bg-muted",
              )}
            >
              Dalam Radius/Sektor ({insidePrimaryCount})
            </button>

            <div className="inline-flex rounded-full border border-border bg-background p-0.5">
              {(
                [
                  { id: "all", label: "Semua Sinyal" },
                  { id: "live", label: "Live < 15 mnt" },
                  { id: "stale", label: "Sinyal Lama" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, freshness: item.id }))
                  }
                  className={cn(
                    "cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors",
                    filters.freshness === item.id
                      ? "bg-ink text-white"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 4. Peta Utama (70%) + Panel Samping Detail Titik Warga (30%) */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="relative lg:col-span-8">
          {loading && !radarData && (
            <div className="absolute inset-0 z-30 flex items-center justify-center rounded-[24px] bg-card/80">
              <span className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-xs font-bold text-white">
                <Loader2 className="size-4 animate-spin text-accent" />
                Memuat peta radar...
              </span>
            </div>
          )}
          <OperatorRadarMap
            radarData={radarData}
            pins={filteredPins}
            selectedPinTag={selectedPinTag}
            onSelectPin={setSelectedPinTag}
          />
        </div>

        <div className="lg:col-span-4">
          <OperatorPinDetailPanel
            privacyLocked={radarData?.privacy_locked ?? false}
            volcanoName={volcanoName}
            officialStatusLabel={
              radarData?.volcano.official_status_label ??
              selectedOption?.official_status_label ??
              "Level I (Normal)"
            }
            primaryRadiusKm={radarData?.volcano.primary_radius_km ?? null}
            pins={filteredPins}
            selectedPinTag={selectedPinTag}
            onSelectPin={setSelectedPinTag}
          />
        </div>
      </div>

      {/* 5. Ringkasan Desa-Desa Terdekat di Sekitar Lereng (PLUS-01) */}
      {nearbyVillages.length > 0 && (
        <Card>
          <CardContent className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex size-7 items-center justify-center rounded-full bg-ink text-accent">
                  <Home className="size-3.5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-sm font-extrabold text-foreground">
                    Desa Terdekat di Sekitar G. {volcanoName}
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Jarak lurus dari kawah &amp; irisan terhadap radius/sektor
                    rekomendasi resmi · Referensi OpenStreetMap (ODbL)
                  </p>
                </div>
              </div>
              <Badge variant="secondary">
                {nearbyVillages.length} desa tercatat
              </Badge>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {nearbyVillages.map((v) => (
                <div
                  key={`${v.name}-${v.district}`}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-background px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <strong className="block truncate text-foreground">
                      {v.name}
                    </strong>
                    <span className="block text-[11px] text-muted-foreground">
                      Kec. {v.district} ·{" "}
                      {v.distanceKm.toFixed(1).replace(".", ",")} km arah{" "}
                      {v.direction}
                    </span>
                  </div>
                  {v.insidePrimary ? (
                    <Badge variant="danger" className="shrink-0 text-[10px]">
                      Radius Utama
                    </Badge>
                  ) : v.inSector ? (
                    <Badge variant="alert" className="shrink-0 text-[10px]">
                      Sektor Bahaya
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="shrink-0 text-[10px]">
                      Di Luar Radius
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
