import type { VulnerabilityCategory } from "@vulkas/shared";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  Clock,
  Compass,
  Copy,
  Crosshair,
  ExternalLink,
  Filter,
  Home,
  Info,
  Loader2,
  Lock,
  MapPin,
  Mountain,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import {
  AttributionFooter,
  type DataSourceMode,
  VolcanoLevelBadge,
} from "@/components/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  toast,
} from "@/components/ui";
import {
  DEFAULT_OPERATOR_FILTERS,
  filterOperatorPins,
  formatPinBucketBadge,
  formatPinMobilitySummary,
  formatRelativeTimeId,
  type OperatorPinFilterState,
  type OperatorRadarOverviewResponse,
  type OperatorRadarPinDto,
  type OperatorStatusFilter,
  type OperatorVolcanoRadarResponse,
  type VolcanoSelectorOption,
  VULNERABILITY_COLOR_MAP,
} from "@/lib/operator-radar";
import { getNearbyVillagesForVolcano } from "@/lib/operator-villages";
import { cn } from "@/lib/utils";
import {
  OperatorMobileBottomSheet,
  type OperatorSheetSnap,
} from "./OperatorMobileBottomSheet";
import { OperatorPinDetailPanel } from "./OperatorPinDetailPanel";
import { OperatorRadarMap } from "./OperatorRadarMap";
import { useOperatorMobileViewport } from "./useOperatorMobileViewport";

export interface OperatorRadarViewProps {
  overview: OperatorRadarOverviewResponse | null;
  volcanoOptions: readonly VolcanoSelectorOption[];
  selectedVolcanoCode: string;
  radarData: OperatorVolcanoRadarResponse | null;
  loading: boolean;
  errorMessage: string | null;
  sseConnected: boolean;
  radarReceivedAt: number | null;
  onSelectVolcano: (code: string) => void;
  onOpen3dTab?: (code: string) => void;
  onRefresh: () => void;
  /** Prop opsional untuk aksi mobile MR-1 & chip atribusi G-5. */
  canManageDrill?: boolean;
  onOpenDrillModal?: () => void;
  updatedAt?: string | null;
  dataMode?: DataSourceMode;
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
  radarReceivedAt,
  onSelectVolcano,
  onOpen3dTab,
  onRefresh,
  canManageDrill = false,
  onOpenDrillModal,
  updatedAt = null,
  dataMode = "snapshot",
}: OperatorRadarViewProps) {
  const [filters, setFilters] = useState<OperatorPinFilterState>(
    DEFAULT_OPERATOR_FILTERS,
  );
  const [selectedPinTag, setSelectedPinTag] = useState<string | null>(null);
  const [sheetSnap, setSheetSnap] = useState<OperatorSheetSnap>("mid");
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [legendDialogOpen, setLegendDialogOpen] = useState(false);
  const [attributionDialogOpen, setAttributionDialogOpen] = useState(false);
  const [recenterTrigger, setRecenterTrigger] = useState(0);
  const [copiedTag, setCopiedTag] = useState<string | null>(null);
  const [hoveredPinTag, setHoveredPinTag] = useState<string | null>(null);
  const [desktopVolcanoMenuOpen, setDesktopVolcanoMenuOpen] = useState(false);
  const [desktopVolcanoSearch, setDesktopVolcanoSearch] = useState("");
  const [desktopZonePopoverOpen, setDesktopZonePopoverOpen] = useState(false);
  const [desktopWarningsOpen, setDesktopWarningsOpen] = useState(false);
  const [tabletDrawerOpen, setTabletDrawerOpen] = useState(true);
  const [focusedPinIndex, setFocusedPinIndex] = useState(-1);
  const desktopWarningsId = useId();
  const isMobile = useOperatorMobileViewport();

  // Keyboard Esc untuk menutup detail titik, popover, atau pemilih gunung di desktop
  useEffect(() => {
    if (isMobile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        if (desktopVolcanoMenuOpen) {
          setDesktopVolcanoMenuOpen(false);
        } else if (desktopZonePopoverOpen) {
          setDesktopZonePopoverOpen(false);
        } else if (selectedPinTag !== null) {
          setSelectedPinTag(null);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isMobile,
    desktopVolcanoMenuOpen,
    desktopZonePopoverOpen,
    selectedPinTag,
  ]);

  const criticalVolcanoes = overview?.critical_volcanoes ?? [];
  const hasActiveWarnings = criticalVolcanoes.length > 0;
  const hasActiveDrill = Boolean(
    radarData?.active_drill ||
      criticalVolcanoes.some((volcano) => volcano.active_drill),
  );

  useEffect(() => {
    if (!hasActiveWarnings) setDesktopWarningsOpen(false);
  }, [hasActiveWarnings]);

  const warningList = (
    <ul
      aria-live="polite"
      className="min-h-0 divide-y divide-border overflow-y-auto overscroll-contain"
    >
      {criticalVolcanoes.map((volcano) => (
        <li
          key={volcano.code}
          className="flex items-center justify-between gap-3 px-4 py-2.5"
        >
          <div className="min-w-0 space-y-1.5">
            <p className="text-sm font-extrabold">G. {volcano.name}</p>
            <div className="flex flex-wrap items-center gap-1.5">
              <VolcanoLevelBadge
                level={clampLevel(volcano.official_status_level)}
                label={volcano.official_status_label}
                compact
              />
              {volcano.active_drill && (
                <Badge variant="warning">Simulasi Latihan</Badge>
              )}
            </div>
            {volcano.has_ven_24h && (
              <p className="text-xs text-muted-foreground">
                Letusan tercatat dalam 24 jam (VEN)
              </p>
            )}
          </div>
          {volcano.code !== selectedVolcanoCode && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              aria-label={`Fokus ke G. ${volcano.name}`}
              onClick={() => onSelectVolcano(volcano.code)}
            >
              Fokus
            </Button>
          )}
        </li>
      ))}
    </ul>
  );

  const mobileWarningsDialog = hasActiveWarnings && (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="primary"
          size="icon"
          aria-label="Buka peringatan aktif gunung"
          className={cn(
            "fixed left-3 z-[35] size-12 shadow-floating",
            hasActiveDrill ? "top-[138px]" : "top-[76px]",
          )}
        >
          <AlertTriangle aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        showCloseButton={false}
        className="flex max-h-[70dvh] flex-col gap-0 overflow-hidden p-0"
      >
        <DialogHeader className="shrink-0 border-b border-border px-4 py-4">
          <DialogTitle className="text-base">Peringatan Aktif Gunung</DialogTitle>
        </DialogHeader>
        {warningList}
        <AttributionFooter
          updatedAt={updatedAt}
          dataMode={dataMode}
          dense
          hideHackathonBrand
          className="shrink-0"
        />
      </DialogContent>
    </Dialog>
  );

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

  const connectionStatus = (
    <p role="status" className="bg-card px-3 py-2 text-xs font-semibold text-foreground">
      <span className={sseConnected ? "text-safe" : "text-destructive"}>
        {sseConnected ? "Koneksi live aktif" : "Koneksi live terputus atau menyambung"}
      </span>
      {" · "}
      {radarReceivedAt
        ? `Radar menerima data ${new Intl.DateTimeFormat("id-ID", {
            timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", second: "2-digit",
          }).format(radarReceivedAt)} WIB`
        : "Menunggu data Radar untuk gunung ini"}
    </p>
  );

  const totalDevices24h =
radarData?.summary.total_devices_24h ?? "—";
  const vulnerableCount24h =
radarData?.summary.vulnerable_count_24h ?? "—";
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

  const byBucket = radarData?.stats?.by_bucket ?? {
    need_help_active: 0,
    moving_or_evacuating: 0,
    unresponsive: 0,
    safe_or_exited: 0,
  };

  const activeAdvancedFilterCount =
    (filters.vulnerability !== "all" ? 1 : 0) +
    (filters.insideDangerOnly ? 1 : 0) +
    (filters.freshness !== "all" ? 1 : 0);

  const selectedMobilePin: OperatorRadarPinDto | null =
    selectedPinTag !== null
      ? (filteredPins.find((p) => p.public_tag === selectedPinTag) ??
        allPins.find((p) => p.public_tag === selectedPinTag) ??
        null)
      : null;

  async function handleCopyMobileCoords(pin: OperatorRadarPinDto) {
    const coordText = `${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}`;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(coordText);
      }
      setCopiedTag(pin.public_tag);
      toast.success(`Koordinat ${coordText} disalin ke papan klip.`);
      setTimeout(() => {
        setCopiedTag((prev) => (prev === pin.public_tag ? null : prev));
      }, 2_000);
    } catch {
      toast.info(`Koordinat Warga #${pin.public_tag}: ${coordText}`);
    }
  }

  if (isMobile) {
    const nowMs = Date.now();
    const isPrivacyLocked = radarData?.privacy_locked ?? false;
    const primaryRadiusKm = radarData?.volcano.primary_radius_km ?? null;
    const formattedUpdatedTime = updatedAt
      ? new Date(updatedAt).toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : null;

    const statusChips: readonly {
      id: OperatorStatusFilter;
      label: string;
      count: number;
    }[] = [
      { id: "all", label: "Semua", count: allPins.length },
      {
        id: "need_help_diam",
        label: "Butuh Bantuan",
        count: byBucket.need_help_active,
      },
      {
        id: "moving_or_evacuating",
        label: "Bergerak",
        count: byBucket.moving_or_evacuating,
      },
      {
        id: "unresponsive",
        label: "Belum Respons",
        count: byBucket.unresponsive,
      },
      {
        id: "safe_or_exited",
        label: "Aman",
        count: byBucket.safe_or_exited,
      },
    ];

    const visibleMobilePins =
      sheetSnap === "high" ? filteredPins : filteredPins.slice(0, 3);

    return (
      <div data-screen="R-01" className="relative h-dvh w-full overflow-hidden">
        {/* Peta MapLibre Full-Screen di belakang Top Bar & Bottom Sheet */}
        <div className="fixed inset-0 z-0">
          {loading && !radarData && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-card/70">
              <span className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-xs font-bold text-white">
                <Loader2 className="size-4 animate-spin text-accent" />
                Memuat peta radar...
              </span>
            </div>
          )}
          {radarData && (
            <OperatorRadarMap
              radarData={radarData}
              volcanoOptions={volcanoOptions}
              onSelectVolcano={onSelectVolcano}
              pins={filteredPins}
              selectedPinTag={selectedPinTag}
              onSelectPin={(tag) => {
                setSelectedPinTag(tag);
                setSheetSnap("mid");
              }}
              fullScreen
              hideInlineOverlays
              recenterTrigger={recenterTrigger}
            />
          )}
        </div>

        <div className="pointer-events-none absolute inset-x-3 top-20 z-20 flex justify-center">
          <div className="overflow-hidden rounded-full border border-border shadow-sm">{connectionStatus}</div>
        </div>
        {mobileWarningsDialog}

        {/* Draggable Bottom Sheet 3-Snap (Low 34% / Mid 56% / High 82%) */}
        <OperatorMobileBottomSheet
          snap={sheetSnap}
          onSnapChange={setSheetSnap}
          floatingTopControls={
            <>
              {/* G-5 Chip Atribusi Peta + MAGMA */}
              <button
                type="button"
                onClick={() => setAttributionDialogOpen(true)}
                aria-label="Info sumber data MAGMA Indonesia dan OpenStreetMap"
                className="pointer-events-auto inline-flex min-h-9 max-w-[66vw] cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-card/95 px-3 py-1.5 text-[11px] font-bold text-foreground shadow-card"
              >
                <span className="truncate">
                  MAGMA, PVMBG
                  {formattedUpdatedTime ? ` · ${formattedUpdatedTime}` : ""} · ©
                  OSM
                </span>
                <Info
                  className="size-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
              </button>

              {/* Tombol Legenda (MR-5) & Recenter (◎) >= 48x48px */}
              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLegendDialogOpen(true)}
                  aria-label="Buka legenda peta radar"
                  className="inline-flex size-12 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-card/95 text-foreground shadow-floating hover:bg-muted"
                >
                  <Info className="size-5 text-primary" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setRecenterTrigger((n) => n + 1)}
                  aria-label="Pusatkan peta ke gunung terpilih"
                  className="inline-flex size-12 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-card/95 text-foreground shadow-floating hover:bg-muted"
                >
                  <Crosshair className="size-5 text-ink" aria-hidden="true" />
                </button>
              </div>
            </>
          }
        >
          {errorMessage && (
            <div
              role="alert"
              className="mb-3 rounded-2xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-bold text-destructive"
            >
              {errorMessage}
            </div>
          )}

          {/* MR-3: Detail Warga saat pin dipilih */}
          {selectedMobilePin && !isPrivacyLocked ? (
            <div data-screen="R-02" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-12 px-3.5 text-xs"
                  onClick={() => setSelectedPinTag(null)}
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>Daftar Prioritas</span>
                </Button>
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-extrabold text-white"
                  style={{
                    backgroundColor:
                      VULNERABILITY_COLOR_MAP[selectedMobilePin.vulnerability]
                        .color,
                  }}
                >
                  {
                    VULNERABILITY_COLOR_MAP[selectedMobilePin.vulnerability]
                      .label
                  }
                </span>
              </div>

              <div>
                <h2 className="text-lg font-extrabold text-foreground">
                  Warga #{selectedMobilePin.public_tag}
                </h2>
                <div className="mt-1.5">
                  <Badge
                    variant={
                      formatPinBucketBadge(
                        selectedMobilePin.emergency.effective_bucket,
                      ).variant
                    }
                  >
                    {
                      formatPinBucketBadge(
                        selectedMobilePin.emergency.effective_bucket,
                      ).label
                    }
                  </Badge>
                </div>
              </div>

              <div className="rounded-2xl bg-background p-3.5 text-sm font-semibold leading-relaxed text-foreground">
                {formatPinMobilitySummary(
                  selectedMobilePin,
                  primaryRadiusKm,
                  nowMs,
                )}
              </div>

              <div className="space-y-2 text-sm text-foreground">
                <div className="flex items-start gap-2">
                  <Compass
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span>
                    {selectedMobilePin.distance_km !== null
                      ? `${selectedMobilePin.distance_km.toFixed(1).replace(".", ",")} km arah ${selectedMobilePin.sector_name ?? "-"} dari puncak`
                      : "Jarak ke puncak belum dihitung"}{" "}
                    •{" "}
                    {selectedMobilePin.inside_primary_zone &&
                    primaryRadiusKm !== null
                      ? `Di dalam radius larangan ${primaryRadiusKm} km`
                      : selectedMobilePin.in_sector_warning
                        ? "Di dalam sektor bahaya rekomendasi"
                        : primaryRadiusKm !== null
                          ? `Di luar radius larangan utama ${primaryRadiusKm} km`
                          : "Kawasan sekitar gunung"}
                  </span>
                </div>

                {(selectedMobilePin.krb_level ||
                  selectedMobilePin.landslide_class) && (
                  <div className="flex items-start gap-2">
                    <ShieldAlert
                      className="mt-0.5 size-4 shrink-0 text-alert"
                      aria-hidden="true"
                    />
                    <span>
                      {[
                        selectedMobilePin.krb_level,
                        selectedMobilePin.landslide_class
                          ? `Gerakan Tanah: ${selectedMobilePin.landslide_class}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                )}

                <div className="flex items-start gap-2 text-xs text-muted-foreground">
                  <Clock
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {selectedMobilePin.accuracy_m !== null
                      ? `Akurasi ±${Math.round(selectedMobilePin.accuracy_m)} m · `
                      : ""}
                    Sinyal{" "}
                    {formatRelativeTimeId(
                      selectedMobilePin.location_updated_at,
                      nowMs,
                    )}
                    {selectedMobilePin.freshness === "stale"
                      ? " (Sinyal Lama)"
                      : ""}
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-background px-3.5 py-2.5 font-mono text-xs font-bold text-foreground">
                <span className="inline-flex items-center gap-2">
                  <MapPin
                    className="size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  {selectedMobilePin.lat.toFixed(5)},{" "}
                  {selectedMobilePin.lng.toFixed(5)}
                </span>
              </div>

              <Button
                type="button"
                variant="primary"
                className="min-h-12 w-full text-sm font-extrabold"
                onClick={() => void handleCopyMobileCoords(selectedMobilePin)}
              >
                {copiedTag === selectedMobilePin.public_tag ? (
                  <>
                    <Check className="size-4" aria-hidden="true" />
                    <span>Koordinat Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="size-4" aria-hidden="true" />
                    <span>Salin Koordinat</span>
                  </>
                )}
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* MR-1: Ringkasan Gunung & 4 Angka Kunci (selalu terlihat sejak Low 34%) */}
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <h1 className="truncate text-2xl font-extrabold tracking-tight text-foreground">
                      G. {volcanoName}
                    </h1>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <VolcanoLevelBadge level={volcanoLevel} compact />
                      {volcanoSince && (
                        <span className="text-xs font-medium text-muted-foreground">
                          sejak {volcanoSince}
                        </span>
                      )}
                      {radarData?.active_drill && (
                        <Badge variant="accent" className="text-[10px]">
                          DRILL
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* Aksi cepat: [⟳] */}
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onRefresh}
                      aria-label="Muat ulang data radar"
                      className="inline-flex size-12 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-foreground hover:bg-muted"
                    >
                      <RefreshCw
                        className={cn("size-4", loading && "animate-spin")}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>

                {canManageDrill && onOpenDrillModal && (
                  <Button
                    type="button"
                    variant={radarData?.active_drill ? "accent" : "primary"}
                    size="sm"
                    className="min-h-12 w-full px-3 text-xs"
                    onClick={onOpenDrillModal}
                    aria-label="Kelola Simulasi Gunung Meletus"
                  >
                    <Sparkles className="size-4" aria-hidden="true" />
                    <span>Simulasi Gunung Meletus</span>
                  </Button>
                )}

                {/* 4 Angka Besar (>= 28px) */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-[20px] bg-primary px-3.5 py-3 text-primary-foreground">
                    <span className="block text-xs font-bold text-white/85">
                      Total Warga (24j)
                    </span>
                    <span className="mt-1 block text-3xl font-extrabold leading-none tracking-tight">
                      {totalDevices24h}
                    </span>
                  </div>

                  <div className="rounded-[20px] border border-alert/40 bg-alert-soft px-3.5 py-3 text-foreground">
                    <span className="block text-xs font-bold text-muted-foreground">
                      Dalam Radius
                    </span>
                    <span className="mt-1 block text-3xl font-extrabold leading-none tracking-tight text-foreground">
                      {!radarData || isPrivacyLocked ? "—" : insidePrimaryCount}
                    </span>
                    {isPrivacyLocked && (
                      <span className="mt-0.5 block text-[11px] font-semibold text-muted-foreground">
                        terkunci
                      </span>
                    )}
                  </div>

                  <div className="rounded-[20px] bg-ink px-3.5 py-3 text-white">
                    <span className="block text-xs font-bold text-white/80">
                      Kelompok Rentan
                    </span>
                    <span className="mt-1 block text-3xl font-extrabold leading-none tracking-tight text-accent">
                      {vulnerableCount24h}
                    </span>
                  </div>

                  <div className="rounded-[20px] bg-destructive px-3.5 py-3 text-destructive-foreground">
                    <span className="block text-xs font-bold text-white/90">
                      Butuh Bantuan
                    </span>
                    <span className="mt-1 block text-3xl font-extrabold leading-none tracking-tight">
                      {!radarData || isPrivacyLocked ? "—" : needHelpActiveCount}
                    </span>
                    {isPrivacyLocked && (
                      <span className="mt-0.5 block text-[11px] font-semibold text-white/85">
                        terkunci
                      </span>
                    )}
                  </div>
                </div>

                {volcanoRegion && (
                  <p className="text-xs font-medium text-muted-foreground">
                    {volcanoRegion}
                  </p>
                )}
              </div>

              {/* MR-2: Daftar Prioritas Penjangkauan atau Kartu Privasi */}
              {isPrivacyLocked ? (
                <div
                  data-slot="privacy-lock-card"
                  className="rounded-[24px] border-2 border-ink bg-background p-4 text-center"
                >
                  <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Lock className="size-4" aria-hidden="true" />
                  </div>
                  <h2 className="mt-2.5 text-sm font-extrabold text-foreground">
                    Mode Privasi Lokasi Aktif
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    G. {volcanoName} berstatus{" "}
                    <strong className="text-foreground">
                      {radarData?.volcano.official_status_label ??
                        selectedOption?.official_status_label}
                    </strong>
                    . Titik koordinat warga hanya dibuka saat Level III/IV,
                    letusan baru (VEN), atau Simulasi Latihan aktif.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Baris Filter Status (Dropdown) + Tombol Filter Lanjutan */}
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <Select
                        value={filters.status}
                        onValueChange={(value) =>
                          setFilters((prev) => ({
                            ...prev,
                            status: value as OperatorStatusFilter,
                          }))
                        }
                      >
                        <SelectTrigger
                          aria-label="Filter status penanganan warga"
                          className="min-h-11 w-full rounded-full border-border bg-background px-4 text-xs font-bold text-foreground"
                        >
                          <SelectValue placeholder="Pilih status penanganan" />
                        </SelectTrigger>
                        <SelectContent>
                          {statusChips.map((chip) => (
                            <SelectItem key={chip.id} value={chip.id}>
                              {chip.label} ({chip.count})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <button
                      type="button"
                      onClick={() => setFilterSheetOpen(true)}
                      className={cn(
                        "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-xs font-extrabold transition-colors",
                        activeAdvancedFilterCount > 0
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-foreground",
                      )}
                    >
                      <Filter className="size-3.5" aria-hidden="true" />
                      <span>
                        Filter
                        {activeAdvancedFilterCount > 0
                          ? ` (${activeAdvancedFilterCount})`
                          : ""}
                      </span>
                    </button>
                  </div>

                  {/* Daftar Prioritas (2 baris, tinggi >= 64px) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-extrabold text-foreground">
                        Daftar Prioritas ({filteredPins.length})
                      </h2>
                    </div>

                    {filteredPins.length === 0 ? (
                      <p className="rounded-2xl bg-background p-4 text-xs font-medium text-muted-foreground">
                        Tidak ada perangkat warga yang cocok dengan filter aktif.
                      </p>
                    ) : (
                      <>
                        {visibleMobilePins.map((pin) => {
                          const vulnMeta =
                            VULNERABILITY_COLOR_MAP[pin.vulnerability];
                          const bucketMeta = formatPinBucketBadge(
                            pin.emergency.effective_bucket,
                          );
                          const isStale = pin.freshness === "stale";
                          return (
                            <button
                              key={pin.public_tag}
                              type="button"
                              onClick={() => {
                                setSelectedPinTag(pin.public_tag);
                                setSheetSnap("mid");
                              }}
                              className={cn(
                                "flex min-h-[68px] w-full cursor-pointer flex-col justify-center gap-1 rounded-2xl border border-border bg-background px-3.5 py-2.5 text-left transition-colors hover:bg-muted/70",
                                isStale && "opacity-65",
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span
                                    aria-hidden="true"
                                    className="size-3 shrink-0 rounded-full"
                                    style={{ backgroundColor: vulnMeta.color }}
                                  />
                                  <span className="truncate text-sm font-extrabold text-foreground">
                                    Warga #{pin.public_tag} · {vulnMeta.label}
                                  </span>
                                </div>
                                <span className="shrink-0 text-xs font-bold text-foreground">
                                  {pin.distance_km !== null
                                    ? `${pin.distance_km.toFixed(1).replace(".", ",")} km`
                                    : "-"}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                                <span className="truncate">
                                  {bucketMeta.label}
                                </span>
                                {isStale && (
                                  <span className="inline-flex shrink-0 items-center gap-1 font-bold text-alert">
                                    <AlertTriangle
                                      className="size-3"
                                      aria-hidden="true"
                                    />
                                    sinyal lama
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}

                        {sheetSnap !== "high" && filteredPins.length > 3 && (
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-12 w-full text-sm font-extrabold"
                            onClick={() => setSheetSnap("high")}
                          >
                            Lihat semua ({filteredPins.length})
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Desa Terdekat & Footer Atribusi (terlihat saat sheet digulir di High) */}
              {nearbyVillages.length > 0 && (
                <div className="space-y-2 border-t border-border pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-foreground">
                      Desa Terdekat ({nearbyVillages.length})
                    </h3>
                  </div>
                  <div className="space-y-1.5">
                    {nearbyVillages.slice(0, 8).map((v) => (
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
                          <Badge
                            variant="danger"
                            className="shrink-0 text-[10px]"
                          >
                            Radius Utama
                          </Badge>
                        ) : v.inSector ? (
                          <Badge
                            variant="alert"
                            className="shrink-0 text-[10px]"
                          >
                            Sektor Bahaya
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="shrink-0 text-[10px]"
                          >
                            Di Luar Radius
                          </Badge>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2">
                <AttributionFooter
                  updatedAt={updatedAt}
                  dataMode={dataMode}
                  showPicDisclaimer={false}
                />
              </div>
            </div>
          )}
        </OperatorMobileBottomSheet>

        {/* Sheet Filter Lanjutan Radar (MR-2) */}
        <Sheet open={filterSheetOpen} onOpenChange={setFilterSheetOpen}>
          <SheetContent side="bottom">
            <SheetHeader>
              <SheetTitle>Filter Radar Evakuasi</SheetTitle>
              <SheetDescription>
                Saring titik warga berdasarkan kerentanan, zona larangan, dan
                kesegaran sinyal GPS.
              </SheetDescription>
            </SheetHeader>

            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                  Kategori Kerentanan
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setFilters((prev) => ({ ...prev, vulnerability: "all" }))
                    }
                    className={cn(
                      "min-h-11 cursor-pointer rounded-full border px-3.5 text-xs font-bold",
                      filters.vulnerability === "all"
                        ? "border-ink bg-ink text-white"
                        : "border-border bg-card text-foreground",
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
                          setFilters((prev) => ({
                            ...prev,
                            vulnerability: key,
                          }))
                        }
                        className={cn(
                          "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold",
                          active
                            ? "border-ink bg-ink text-white"
                            : "border-border bg-card text-foreground",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className="size-2.5 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span>
                          {meta.label} ({byVuln[key]})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                  Zona Rekomendasi
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      insideDangerOnly: !prev.insideDangerOnly,
                    }))
                  }
                  className={cn(
                    "min-h-12 w-full cursor-pointer rounded-2xl border px-4 text-left text-sm font-bold",
                    filters.insideDangerOnly
                      ? "border-destructive bg-destructive text-destructive-foreground"
                      : "border-border bg-background text-foreground",
                  )}
                >
                  Hanya Dalam Radius / Sektor Bahaya ({insidePrimaryCount})
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                  Kesegaran Sinyal GPS
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "all", label: "Semua" },
                      { id: "live", label: "Live < 15m" },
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
                        "min-h-11 cursor-pointer rounded-full border px-3 text-xs font-bold",
                        filters.freshness === item.id
                          ? "border-ink bg-ink text-white"
                          : "border-border bg-card text-foreground",
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-12 flex-1"
                  onClick={() => setFilters(DEFAULT_OPERATOR_FILTERS)}
                >
                  Reset
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  className="min-h-12 flex-1"
                  onClick={() => setFilterSheetOpen(false)}
                >
                  Terapkan
                </Button>
              </div>
            </div>
          </SheetContent>
        </Sheet>

        {/* MR-5: Dialog Legenda Peta */}
        <Dialog open={legendDialogOpen} onOpenChange={setLegendDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Legenda Peta Radar Evakuasi</DialogTitle>
              <DialogDescription>
                Arti warna kategori kerentanan, simbol pergerakan, dan zona
                rekomendasi PVMBG.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-xs text-foreground">
              <div className="grid grid-cols-2 gap-2">
                {VULNERABILITY_KEYS.map((key) => {
                  const meta = VULNERABILITY_COLOR_MAP[key];
                  return (
                    <div
                      key={key}
                      className="flex items-center gap-2 rounded-xl bg-background px-3 py-2 font-bold"
                    >
                      <span
                        className="size-3 shrink-0 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span>{meta.label}</span>
                    </div>
                  );
                })}
              </div>
              <div className="space-y-1.5 rounded-2xl bg-background p-3 font-medium">
                <p>● Lingkaran berdenyut: Butuh bantuan (diam di lokasi)</p>
                <p>↗ Panah naik: Bergerak menjauh / mengungsi</p>
                <p>◌ Pin meredup: Sinyal GPS &gt; 15 menit</p>
                <p>✓ Centang hijau: Sudah aman / keluar radius</p>
                <p>◯ Lingkaran merah: Radius larangan utama resmi PVMBG</p>
                <p>◷ Area oranye putus-putus: Sektor bahaya rekomendasi</p>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Peta dasar © OpenStreetMap contributors.
              </p>
            </div>
          </DialogContent>
        </Dialog>

        {/* G-5: Dialog Info Atribusi Resmi */}
        <Dialog
          open={attributionDialogOpen}
          onOpenChange={setAttributionDialogOpen}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Sumber Data &amp; Atribusi Resmi</DialogTitle>
              <DialogDescription>
                Informasi kebencanaan pada VULKAS bersumber dari MAGMA
                Indonesia, PVMBG — Kementerian ESDM.
              </DialogDescription>
            </DialogHeader>
            <AttributionFooter
              updatedAt={updatedAt}
              dataMode={dataMode}
              showPicDisclaimer={false}
            />
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  const desktopIsPrivacyLocked = radarData?.privacy_locked ?? false;
  const desktopPrimaryRadiusKm = radarData?.volcano.primary_radius_km ?? null;
  const desktopNowMs = Date.now();
  const desktopStatusChips: readonly {
    id: OperatorStatusFilter;
    label: string;
    count: number;
  }[] = [
    { id: "all", label: "Semua", count: allPins.length },
    {
      id: "need_help_diam",
      label: "Butuh Bantuan",
      count: byBucket.need_help_active,
    },
    {
      id: "moving_or_evacuating",
      label: "Bergerak",
      count: byBucket.moving_or_evacuating,
    },
    {
      id: "unresponsive",
      label: "Belum Merespons",
      count: byBucket.unresponsive,
    },
    {
      id: "safe_or_exited",
      label: "Aman / Keluar",
      count: byBucket.safe_or_exited,
    },
  ];

  const desktopSortedVolcanoOptions = [...volcanoOptions].sort((a, b) => {
    if (Boolean(a.active_drill) !== Boolean(b.active_drill)) {
      return a.active_drill ? -1 : 1;
    }
    if (b.official_status_level !== a.official_status_level) {
      return b.official_status_level - a.official_status_level;
    }
    return a.name.localeCompare(b.name, "id");
  });

  const desktopFilteredVolcanoes = desktopVolcanoSearch.trim()
    ? desktopSortedVolcanoOptions.filter((v) => {
        const q = desktopVolcanoSearch.trim().toLowerCase();
        return (
          v.name.toLowerCase().includes(q) ||
          v.code.toLowerCase().includes(q) ||
          (v.province ?? "").toLowerCase().includes(q) ||
          (v.regency ?? "").toLowerCase().includes(q)
        );
      })
    : desktopSortedVolcanoOptions;

  const desktopSelectedPin: OperatorRadarPinDto | null =
    selectedPinTag !== null
      ? (filteredPins.find((p) => p.public_tag === selectedPinTag) ??
        allPins.find((p) => p.public_tag === selectedPinTag) ??
        null)
      : null;

  const desktopZoneFreshnessActiveCount =
    (filters.insideDangerOnly ? 1 : 0) + (filters.freshness !== "all" ? 1 : 0);

  return (
    <div
      data-screen="R-01"
      className="relative flex min-h-0 flex-1 overflow-hidden bg-background"
    >
      {/* KOLOM KIRI: Bilah Kawasan (atas) + Peta 2D (mengisi sisa tinggi) */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {connectionStatus}
        {errorMessage && (
          <div
            role="alert"
            className="shrink-0 border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-xs font-bold text-destructive"
          >
            {errorMessage}
          </div>
        )}

        {/* Bilah Kawasan (~120 px) */}
        <section
          aria-label="Ringkasan kawasan gunung api"
          className="shrink-0 space-y-2 border-b border-border bg-card px-4 py-2.5"
        >
          {/* Baris 1: Pemilih gunung (cari) + badge level + tanggal + lokasi + segarkan */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <div className="relative">
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={desktopVolcanoMenuOpen}
                  aria-label="Pilih gunung api pantauan"
                  onClick={() => setDesktopVolcanoMenuOpen((prev) => !prev)}
                  className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-3.5 text-xs font-extrabold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Mountain
                    className="size-3.5 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span className="max-w-[200px] truncate">
                    {radarData?.active_drill ? "[DRILL] " : ""}G. {volcanoName}{" "}
                    ({selectedVolcanoCode})
                  </span>
                  <ChevronDown
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </button>

                {desktopVolcanoMenuOpen && (
                  <>
                    <div
                      aria-hidden="true"
                      className="fixed inset-0 z-40"
                      onClick={() => setDesktopVolcanoMenuOpen(false)}
                    />
                    <div
                      role="listbox"
                      aria-label="Daftar gunung api"
                      className="absolute left-0 top-10 z-50 w-80 rounded-[20px] border border-border bg-card p-2.5 shadow-floating"
                    >
                      <div className="relative mb-2">
                        <Search
                          className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <Input
                          type="search"
                          value={desktopVolcanoSearch}
                          onChange={(e) =>
                            setDesktopVolcanoSearch(e.target.value)
                          }
                          placeholder="Cari gunung, kode, provinsi..."
                          className="h-9 pl-8 text-xs"
                          autoFocus
                        />
                      </div>
                      <div className="max-h-72 space-y-1 overflow-y-auto pr-0.5">
                        {desktopFilteredVolcanoes.map((v) => {
                          const isSelected = v.code === selectedVolcanoCode;
                          return (
                            <button
                              key={v.code}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                onSelectVolcano(v.code);
                                setDesktopVolcanoMenuOpen(false);
                                setDesktopVolcanoSearch("");
                              }}
                              className={cn(
                                "flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors",
                                isSelected
                                  ? "bg-primary/10 font-extrabold text-primary"
                                  : "hover:bg-muted",
                              )}
                            >
                              <div className="min-w-0 flex-1">
                                <span className="block truncate font-bold text-foreground">
                                  {v.active_drill ? "[DRILL] " : ""}G. {v.name}{" "}
                                  ({v.code})
                                </span>
                                <span className="block truncate text-[11px] text-muted-foreground">
                                  {[v.regency, v.province]
                                    .filter(Boolean)
                                    .join(", ")}
                                  {v.total_devices_24h > 0
                                    ? ` · ${v.total_devices_24h} perangkat`
                                    : ""}
                                </span>
                              </div>
                              <VolcanoLevelBadge
                                level={clampLevel(v.official_status_level)}
                                compact
                              />
                            </button>
                          );
                        })}
                        {desktopFilteredVolcanoes.length === 0 && (
                          <p className="py-4 text-center text-xs text-muted-foreground">
                            Gunung api tidak ditemukan.
                          </p>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>

              <VolcanoLevelBadge level={volcanoLevel} compact />

              {volcanoSince && (
                <span className="text-xs font-medium text-muted-foreground">
                  sejak {volcanoSince}
                </span>
              )}

              {radarData?.active_drill && (
                <Badge variant="accent" className="text-[10px]">
                  DRILL LEVEL IV
                </Badge>
              )}

              {volcanoRegion && (
                <span className="hidden truncate text-xs font-medium text-muted-foreground xl:inline">
                  · {volcanoRegion}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {/* Tombol buka laci Daftar Prioritas di tablet (768-1023 px) */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 px-3 text-xs lg:hidden"
                onClick={() => setTabletDrawerOpen((prev) => !prev)}
              >
                <span>Daftar Prioritas ({filteredPins.length})</span>
              </Button>

              <button
                type="button"
                onClick={onRefresh}
                title="Segarkan data radar"
                aria-label="Segarkan data radar"
                className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RefreshCw
                  className={cn("size-3.5", loading && "animate-spin")}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          {/* Baris 2: Empat angka ringkas dalam satu baris (tinggi 64 px, angka 28-32 px di kiri) */}
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <div className="flex h-16 items-center gap-3 rounded-[18px] bg-primary px-3.5 text-primary-foreground">
              <span className="text-[30px] font-extrabold leading-none tracking-tight">
                {totalDevices24h}
              </span>
              <div className="min-w-0 leading-tight">
                <span className="block truncate text-xs font-bold text-white">
                  Total Warga
                </span>
                <span className="block truncate text-[11px] font-medium text-white/80">
                  ≤ 30 km · 24 jam
                </span>
              </div>
            </div>

            <div className="flex h-16 items-center gap-3 rounded-[18px] border border-alert/40 bg-alert-soft px-3.5 text-foreground">
              <span className="text-[30px] font-extrabold leading-none tracking-tight text-foreground">
                {!radarData || desktopIsPrivacyLocked ? "—" : insidePrimaryCount}
              </span>
              <div className="min-w-0 leading-tight">
                <span className="block truncate text-xs font-bold text-foreground">
                  Dalam Radius
                </span>
                <span className="block truncate text-[11px] font-medium text-muted-foreground">
                  {desktopIsPrivacyLocked ? "terkunci" : "Zona larangan"}
                </span>
              </div>
            </div>

            <div className="flex h-16 items-center gap-3 rounded-[18px] bg-ink px-3.5 text-white">
              <span className="text-[30px] font-extrabold leading-none tracking-tight text-accent">
                {vulnerableCount24h}
              </span>
              <div className="min-w-0 leading-tight">
                <span className="block truncate text-xs font-bold text-white">
                  Rentan
                </span>
                <span className="block truncate text-[11px] font-medium text-white/75">
                  Prioritas evakuasi
                </span>
              </div>
            </div>

            <div className="flex h-16 items-center gap-3 rounded-[18px] bg-destructive px-3.5 text-destructive-foreground shadow-sm">
              <span className="text-[30px] font-extrabold leading-none tracking-tight">
                {!radarData || desktopIsPrivacyLocked ? "—" : needHelpActiveCount}
              </span>
              <div className="min-w-0 leading-tight">
                <span className="block truncate text-xs font-extrabold text-white">
                  Butuh Bantuan
                </span>
                <span className="block truncate text-[11px] font-semibold text-white/85">
                  {desktopIsPrivacyLocked ? "terkunci" : "Aktif · diam"}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Peta 2D mengisi seluruh sisa tinggi kolom kiri */}
        <div className="relative min-h-[400px] flex-1">
          {hasActiveWarnings && (
            <section
              aria-label="Peringatan aktif gunung"
              className={cn(
                "fixed bottom-[calc(50%_+_4rem)] left-[17px] z-40 flex max-h-[calc(50dvh_-_8rem)] max-w-[calc(100%_-_2rem)] flex-col-reverse",
                desktopWarningsOpen && "w-[28rem] overflow-hidden rounded-[24px] bg-card text-card-foreground shadow-floating ring-1 ring-border",
              )}
              onKeyDown={(event) => {
                if (event.key === "Escape" && desktopWarningsOpen) {
                  event.preventDefault();
                  setDesktopWarningsOpen(false);
                  event.currentTarget
                    .querySelector<HTMLButtonElement>("button[aria-expanded]")
                    ?.focus();
                }
              }}
            >
              <div
                className={cn(
                  "flex shrink-0 items-center gap-2",
                  desktopWarningsOpen && "border-t border-border pr-4",
                )}
              >
                <Button
                  type="button"
                  variant={desktopWarningsOpen ? "ghost" : "primary"}
                  size="icon"
                  className={cn("size-12", !desktopWarningsOpen && "shadow-floating")}
                  aria-label={
                    desktopWarningsOpen
                      ? "Tutup peringatan aktif gunung"
                      : "Buka peringatan aktif gunung"
                  }
                  aria-expanded={desktopWarningsOpen}
                  aria-controls={desktopWarningsOpen ? desktopWarningsId : undefined}
                  onClick={() => setDesktopWarningsOpen((open) => !open)}
                >
                  {desktopWarningsOpen ? (
                    <X aria-hidden="true" />
                  ) : (
                    <AlertTriangle aria-hidden="true" />
                  )}
                </Button>
                {desktopWarningsOpen && (
                  <h2 className="text-sm font-extrabold text-ink">
                    Peringatan Aktif Gunung
                  </h2>
                )}
              </div>
              {desktopWarningsOpen && (
                <div id={desktopWarningsId} className="flex min-h-0 flex-col">
                  {warningList}
                </div>
              )}
            </section>
          )}

          {loading && !radarData && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-card/75">
              <span className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-xs font-bold text-white">
                <Loader2 className="size-4 animate-spin text-accent" />
                Memuat peta radar...
              </span>
            </div>
          )}
          {radarData && (
            <OperatorRadarMap
              radarData={radarData}
              volcanoOptions={volcanoOptions}
              onSelectVolcano={onSelectVolcano}
              pins={filteredPins}
              selectedPinTag={selectedPinTag}
              hoveredPinTag={hoveredPinTag}
              onSelectPin={(tag) => {
                setSelectedPinTag(tag);
                setTabletDrawerOpen(true);
              }}
              fillParent
            />
          )}
        </div>
      </div>

      {/* PANEL KANAN: Daftar Prioritas Penjangkauan & Detail Titik (R-02) */}
      <aside
        aria-label="Panel prioritas dan detail titik warga"
        className={cn(
          "flex min-h-0 flex-col border-l border-border bg-card transition-transform duration-200",
          // Tablet (768-1023 px): laci overlay kanan 360 px
          "fixed bottom-8 right-0 top-14 z-30 w-[360px] shadow-floating",
          tabletDrawerOpen ? "translate-x-0" : "translate-x-full",
          // Desktop >= 1024 px: kolom tetap di kanan (340 / 400 / 440 px)
          "lg:static lg:z-auto lg:w-[340px] lg:translate-x-0 lg:shadow-none xl:w-[400px] 2xl:w-[440px]",
        )}
      >
        {desktopIsPrivacyLocked ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <div
              data-slot="privacy-lock-card"
              className="w-full rounded-[24px] border-2 border-ink bg-background p-5"
            >
              <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <Lock className="size-5" aria-hidden="true" />
              </div>
              <h2 className="mt-3 text-base font-extrabold text-foreground">
                Mode Privasi Lokasi Aktif
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                G. {volcanoName} saat ini berstatus{" "}
                <strong className="text-foreground">
                  {radarData?.volcano.official_status_label ??
                    selectedOption?.official_status_label ??
                    "Level I (Normal)"}
                </strong>
                . Tercatat{" "}
                <strong className="text-foreground">
                  {totalDevices24h} perangkat warga
                </strong>{" "}
                aktif dalam 24 jam terakhir. Demi pelindungan data pribadi,
                titik koordinat presisi warga hanya dibuka saat gunung berstatus
                Level III (Siaga), Level IV (Awas), terjadi letusan baru, atau
                selama Simulasi Latihan.
              </p>
            </div>
          </div>
        ) : desktopSelectedPin ? (
          /* Detail Titik Warga (R-02) menggantikan isi panel kanan */
          <div
            data-screen="R-02"
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 px-3 text-xs"
                onClick={() => setSelectedPinTag(null)}
              >
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                <span>Daftar Prioritas</span>
              </Button>
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold text-white"
                style={{
                  backgroundColor:
                    VULNERABILITY_COLOR_MAP[desktopSelectedPin.vulnerability]
                      .color,
                }}
              >
                {
                  VULNERABILITY_COLOR_MAP[desktopSelectedPin.vulnerability]
                    .label
                }
              </span>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
              <div>
                <h2 className="text-lg font-extrabold text-foreground">
                  Detail Titik Warga #{desktopSelectedPin.public_tag}
                </h2>
                <div className="mt-1.5">
                  <Badge
                    variant={
                      formatPinBucketBadge(
                        desktopSelectedPin.emergency.effective_bucket,
                      ).variant
                    }
                  >
                    {
                      formatPinBucketBadge(
                        desktopSelectedPin.emergency.effective_bucket,
                      ).label
                    }
                  </Badge>
                </div>
              </div>

              <div className="rounded-2xl bg-background p-3.5 text-xs font-semibold leading-relaxed text-foreground">
                {formatPinMobilitySummary(
                  desktopSelectedPin,
                  desktopPrimaryRadiusKm,
                  desktopNowMs,
                )}
              </div>

              <div className="space-y-2.5 text-xs text-foreground">
                <div className="flex items-start gap-2">
                  <Compass
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span>
                    {desktopSelectedPin.distance_km !== null
                      ? `${desktopSelectedPin.distance_km.toFixed(1).replace(".", ",")} km arah ${desktopSelectedPin.sector_name ?? "-"} dari puncak`
                      : "Jarak ke puncak belum dihitung"}{" "}
                    •{" "}
                    {desktopSelectedPin.inside_primary_zone &&
                    desktopPrimaryRadiusKm !== null
                      ? `Di dalam radius larangan ${desktopPrimaryRadiusKm} km`
                      : desktopSelectedPin.in_sector_warning
                        ? "Di dalam sektor bahaya rekomendasi"
                        : desktopPrimaryRadiusKm !== null
                          ? `Di luar radius larangan utama ${desktopPrimaryRadiusKm} km`
                          : "Kawasan sekitar gunung"}
                  </span>
                </div>

                {(desktopSelectedPin.krb_level ||
                  desktopSelectedPin.landslide_class) && (
                  <div className="flex items-start gap-2">
                    <ShieldAlert
                      className="mt-0.5 size-4 shrink-0 text-alert"
                      aria-hidden="true"
                    />
                    <span>
                      {[
                        desktopSelectedPin.krb_level,
                        desktopSelectedPin.landslide_class
                          ? `Gerakan Tanah: ${desktopSelectedPin.landslide_class}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                )}

                <div className="flex items-start gap-2 text-muted-foreground">
                  <Clock
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {desktopSelectedPin.accuracy_m !== null
                      ? `Akurasi ±${Math.round(desktopSelectedPin.accuracy_m)} m · `
                      : ""}
                    Sinyal{" "}
                    {formatRelativeTimeId(
                      desktopSelectedPin.location_updated_at,
                      desktopNowMs,
                    )}
                    {desktopSelectedPin.freshness === "stale"
                      ? " (Sinyal Lama)"
                      : ""}
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-background px-3.5 py-2.5 font-mono text-xs font-bold text-foreground">
                <span className="inline-flex items-center gap-2">
                  <MapPin
                    className="size-3.5 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  {desktopSelectedPin.lat.toFixed(5)},{" "}
                  {desktopSelectedPin.lng.toFixed(5)}
                </span>
              </div>
            </div>

            <div className="shrink-0 border-t border-border p-3.5">
              <Button
                type="button"
                variant="primary"
                className="h-10 w-full text-xs font-extrabold"
                onClick={() => void handleCopyMobileCoords(desktopSelectedPin)}
              >
                {copiedTag === desktopSelectedPin.public_tag ? (
                  <>
                    <Check className="size-4" aria-hidden="true" />
                    <span>Koordinat Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="size-4" aria-hidden="true" />
                    <span>Salin Koordinat</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        ) : (
          /* Daftar Prioritas Penjangkauan (default isi panel kanan) */
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {/* Header + Filter di bagian atas panel kanan */}
            <div className="shrink-0 space-y-2.5 border-b border-border p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-foreground">
                  Daftar Prioritas Penjangkauan ({filteredPins.length})
                </h2>
                <button
                  type="button"
                  aria-label="Tutup panel daftar prioritas"
                  onClick={() => setTabletDrawerOpen(false)}
                  className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-muted lg:hidden"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </div>

              {/* Filter ringkas: Dropdown Status & Dropdown Kategori */}
              <div className="grid grid-cols-2 gap-2">
                <Select
                  value={filters.status}
                  onValueChange={(value) =>
                    setFilters((prev) => ({
                      ...prev,
                      status: value as OperatorStatusFilter,
                    }))
                  }
                >
                  <SelectTrigger
                    aria-label="Filter status penanganan"
                    className="h-9 rounded-full border-border bg-background px-3 text-xs font-bold text-foreground"
                  >
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    {desktopStatusChips.map((chip) => (
                      <SelectItem key={chip.id} value={chip.id}>
                        {chip.label} ({chip.count})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={filters.vulnerability}
                  onValueChange={(value) =>
                    setFilters((prev) => ({
                      ...prev,
                      vulnerability: value as OperatorPinFilterState["vulnerability"],
                    }))
                  }
                >
                  <SelectTrigger
                    aria-label="Filter kategori kerentanan"
                    className="h-9 rounded-full border-border bg-background px-3 text-xs font-bold text-foreground"
                  >
                    <SelectValue placeholder="Kategori" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      Semua Kategori ({allPins.length})
                    </SelectItem>
                    {VULNERABILITY_KEYS.map((key) => {
                      const meta = VULNERABILITY_COLOR_MAP[key];
                      return (
                        <SelectItem key={key} value={key}>
                          {meta.label} ({byVuln[key]})
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>

              {/* Popover Zona & Kesegaran */}
              <div className="relative">
                <button
                  type="button"
                  aria-expanded={desktopZonePopoverOpen}
                  onClick={() => setDesktopZonePopoverOpen((prev) => !prev)}
                  className={cn(
                    "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    desktopZoneFreshnessActiveCount > 0
                      ? "border-destructive bg-destructive/10 text-destructive"
                      : "border-border bg-background text-foreground hover:bg-muted",
                  )}
                >
                  <Filter className="size-3" aria-hidden="true" />
                  <span>
                    Zona &amp; kesegaran
                    {desktopZoneFreshnessActiveCount > 0
                      ? ` (${desktopZoneFreshnessActiveCount})`
                      : ""}
                  </span>
                  <ChevronDown className="size-3" aria-hidden="true" />
                </button>

                {desktopZonePopoverOpen && (
                  <>
                    <div
                      aria-hidden="true"
                      className="fixed inset-0 z-30"
                      onClick={() => setDesktopZonePopoverOpen(false)}
                    />
                    <div className="absolute left-0 top-9 z-40 w-72 space-y-3 rounded-[20px] border border-border bg-card p-3.5 shadow-floating">
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                          Zona Rekomendasi
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setFilters((prev) => ({
                                ...prev,
                                insideDangerOnly: false,
                              }))
                            }
                            className={cn(
                              "cursor-pointer rounded-full border px-2.5 py-1.5 text-[11px] font-bold",
                              !filters.insideDangerOnly
                                ? "border-ink bg-ink text-white"
                                : "border-border bg-background text-foreground",
                            )}
                          >
                            Semua Zona
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setFilters((prev) => ({
                                ...prev,
                                insideDangerOnly: true,
                              }))
                            }
                            className={cn(
                              "cursor-pointer rounded-full border px-2.5 py-1.5 text-[11px] font-bold",
                              filters.insideDangerOnly
                                ? "border-destructive bg-destructive text-destructive-foreground"
                                : "border-border bg-background text-foreground",
                            )}
                          >
                            Dalam Radius ({insidePrimaryCount})
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                          Kesegaran GPS
                        </p>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              { id: "all", label: "Semua" },
                              { id: "live", label: "Live < 15m" },
                              { id: "stale", label: "Lama" },
                            ] as const
                          ).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() =>
                                setFilters((prev) => ({
                                  ...prev,
                                  freshness: item.id,
                                }))
                              }
                              className={cn(
                                "cursor-pointer rounded-full border px-2 py-1.5 text-[11px] font-bold",
                                filters.freshness === item.id
                                  ? "border-ink bg-ink text-white"
                                  : "border-border bg-background text-foreground",
                              )}
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Daftar scrollable dengan dukungan keyboard ↑ / ↓ / Enter */}
            <div
              role="listbox"
              tabIndex={0}
              aria-label="Daftar prioritas penjangkauan warga"
              onKeyDown={(e) => {
                if (filteredPins.length === 0) return;
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setFocusedPinIndex((prev) =>
                    prev < filteredPins.length - 1 ? prev + 1 : 0,
                  );
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setFocusedPinIndex((prev) =>
                    prev > 0 ? prev - 1 : filteredPins.length - 1,
                  );
                } else if (e.key === "Enter" && focusedPinIndex >= 0) {
                  e.preventDefault();
                  const target = filteredPins[focusedPinIndex];
                  if (target) setSelectedPinTag(target.public_tag);
                }
              }}
              className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3.5 focus-visible:outline-none"
            >
              {filteredPins.length === 0 ? (
                <p className="rounded-2xl bg-background p-4 text-xs font-medium text-muted-foreground">
                  Tidak ada perangkat warga yang cocok dengan filter aktif.
                </p>
              ) : (
                filteredPins.map((pin, idx) => {
                  const vulnMeta = VULNERABILITY_COLOR_MAP[pin.vulnerability];
                  const bucketMeta = formatPinBucketBadge(
                    pin.emergency.effective_bucket,
                  );
                  const isStale = pin.freshness === "stale";
                  const isFocused = idx === focusedPinIndex;
                  return (
                    <button
                      key={pin.public_tag}
                      type="button"
                      role="option"
                      aria-selected={isFocused}
                      onMouseEnter={() => setHoveredPinTag(pin.public_tag)}
                      onMouseLeave={() =>
                        setHoveredPinTag((prev) =>
                          prev === pin.public_tag ? null : prev,
                        )
                      }
                      onFocus={() => setFocusedPinIndex(idx)}
                      onClick={() => setSelectedPinTag(pin.public_tag)}
                      className={cn(
                        "flex min-h-[60px] w-full cursor-pointer flex-col justify-center gap-1 rounded-2xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isFocused
                          ? "border-primary bg-primary/5"
                          : "border-border bg-background hover:bg-muted/70",
                        isStale && "opacity-65",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: vulnMeta.color }}
                          />
                          <span className="truncate text-xs font-extrabold text-foreground">
                            Warga #{pin.public_tag} · {vulnMeta.label}
                          </span>
                        </div>
                        <span className="shrink-0 text-xs font-bold text-foreground">
                          {pin.distance_km !== null
                            ? `${pin.distance_km.toFixed(1).replace(".", ",")} km`
                            : "-"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground">
                        <span className="truncate">{bucketMeta.label}</span>
                        <span className="shrink-0">
                          {isStale ? (
                            <span className="inline-flex items-center gap-1 font-bold text-alert">
                              <AlertTriangle
                                className="size-3"
                                aria-hidden="true"
                              />
                              sinyal lama
                            </span>
                          ) : (
                            formatRelativeTimeId(
                              pin.location_updated_at,
                              desktopNowMs,
                            )
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
