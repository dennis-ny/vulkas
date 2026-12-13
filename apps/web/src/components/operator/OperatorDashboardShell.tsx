import {
  AttributionFooter,
  type DataSourceMode,
  DrillWarningRibbon,
  VolcanoLevelBadge,
} from "@/components/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui";
import type { VolcanoSelectorOption } from "@/lib/operator-radar";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ClipboardCheck,
  ExternalLink,
  LogOut,
  type LucideIcon,
  Mountain,
  Radar,
  Search,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useOperatorMobileViewport } from "./useOperatorMobileViewport";

export type OperatorTabId = "radar" | "disposisi" | "pantauan-3d";

export interface OperatorTabItem {
  id: OperatorTabId;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
}

export const OPERATOR_TABS: readonly OperatorTabItem[] = [
  {
    id: "radar",
    label: "Radar Evakuasi",
    shortLabel: "Radar Evakuasi",
    icon: Radar,
  },
  {
    id: "disposisi",
    label: "Disposisi Rekomendasi & PIC",
    shortLabel: "Disposisi PIC",
    icon: ClipboardCheck,
  },
] as const;

const VALID_OPERATOR_TABS = new Set<OperatorTabId>(
  OPERATOR_TABS.map((t) => t.id),
);

function readOperatorTabFromUrl(): OperatorTabId | null {
  if (typeof window === "undefined") return null;
  const param = new URLSearchParams(window.location.search).get("tab");
  if (param && VALID_OPERATOR_TABS.has(param as OperatorTabId)) {
    return param as OperatorTabId;
  }
  return null;
}

export interface MobileCriticalVolcanoItem {
  code: string;
  name: string;
  officialStatusLabel: string;
  officialStatusLevel?: number;
  hasDrill: boolean;
}

export interface OperatorDashboardShellProps {
  /** Tab awal (fallback ke query `?tab=` atau `"radar"`). */
  initialTab?: OperatorTabId;
  /** Controlled active tab (opsional). */
  activeTab?: OperatorTabId;
  /** Callback saat tab berubah. */
  onTabChange?: (tab: OperatorTabId) => void;
  /** Konten kustom untuk masing-masing tab. */
  panels?: Partial<Record<OperatorTabId, ReactNode>>;
  /** Identitas operator yang sedang login (opsional). */
  operatorLabel?: string;
  /** Status aktif Mode Simulasi Latihan (Drill Level IV). */
  drillActive?: boolean;
  /** Nama gunung pada simulasi Drill aktif. */
  drillVolcanoName?: string;
  /** Keterangan sisa waktu atau info Drill aktif (mis. "Sisa 08:42"). */
  drillMeta?: string;
  /** Apakah operator memiliki wewenang Admin untuk kontrol Simulasi Drill. */
  canManageDrill?: boolean;
  /** Callback saat tombol Simulasi Drill ditekan. */
  onToggleDrill?: () => void;
  /** Callback khusus tombol Hentikan Drill di pita kuning (opsional; fallback ke onToggleDrill). */
  onStopDrill?: () => void;
  /** Callback tombol Keluar (opsional; tampil hanya jika diisi). */
  onLogout?: () => void;
  /** Mode sumber data untuk footer atribusi. */
  dataMode?: DataSourceMode;
  /** Waktu pembaruan data terakhir. */
  updatedAt?: string | Date | null;
  /** Prop opsional khusus shell mobile (< 768 px). */
  mobileVolcanoOptions?: readonly VolcanoSelectorOption[];
  mobileSelectedVolcanoCode?: string;
  onMobileSelectVolcano?: (code: string) => void;
  mobileCriticalVolcanoes?: readonly MobileCriticalVolcanoItem[];
  mobileRadarBadgeCount?: number;
  mobileDisposisiBadgeCount?: number;
  mobileSseConnected?: boolean;
  mobileHideBottomNav?: boolean;
  mobileActiveSubPage?: "operators" | null;
  onMobileOpenSubPage?: (page: "operators" | null) => void;
  mobileSubPageContent?: ReactNode;
  mobileOperatorName?: string;
  mobileOperatorRole?: string;
  mobileDrillVolcanoPlainName?: string;
  mobileDrillOfficialStatus?: string;
}

function DefaultOperatorPanel({ tab }: { tab: OperatorTabId }) {
  const copy: Record<
    OperatorTabId,
    { badge: string; title: string; desc: string }
  > = {
    radar: {
      badge: "Tab 1 · Radar Evakuasi",
      title: "Radar Evakuasi Warga & Kelompok Rentan",
      desc: "Peta sebaran warga pada gunung Level III/IV, VEN baru, atau saat Simulasi Drill aktif, lengkap dengan filter kerentanan dan statistik jiwa.",
    },
    disposisi: {
      badge: "Tab 2 · Disposisi Rekomendasi & PIC",
      title: "Disposisi Rekomendasi MAGMA & Pembagian PIC",
      desc: "Tinjau poin rekomendasi resmi MAGMA, edit atau setujui usulan PIC Utama & Pendukung, serta pantau beban kerja 9 instansi.",
    },
    "pantauan-3d": {
      badge: "Tab 3 · Simulasi 3D Edukasi",
      title: "Simulasi Topografi 3D Gunung Api (Standalone)",
      desc: "Halaman edukasi topografi 3D terpisah (/3d) dengan kontur elevasi nyata 69 gunung, zona bahaya rekomendasi, replay riwayat, CCTV, seismik helicorder, dan cuaca puncak — dibuka terpisah agar dashboard tetap ringan.",
    },
  };

  const item = copy[tab];

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="bg-primary text-primary-foreground">
          <CardHeader>
            <CardDescription className="text-white/80">
              Gunung Level III / IV
            </CardDescription>
            <CardTitle className="text-3xl">—</CardTitle>
          </CardHeader>
        </Card>
        <Card className="bg-ink text-white">
          <CardHeader>
            <CardDescription className="text-white/75">
              Rekomendasi Menunggu Persetujuan
            </CardDescription>
            <CardTitle className="text-3xl">—</CardTitle>
          </CardHeader>
        </Card>
        <Card className="bg-destructive text-destructive-foreground">
          <CardHeader>
            <CardDescription className="text-white/85">
              Laporan Butuh Bantuan
            </CardDescription>
            <CardTitle className="text-3xl">—</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="primary">{item.badge}</Badge>
            <VolcanoLevelBadge level={4} compact />
            <VolcanoLevelBadge level={3} compact />
          </div>
          <CardTitle className="mt-1 text-xl">{item.title}</CardTitle>
          <CardDescription>{item.desc}</CardDescription>
        </CardHeader>
        <CardContent>
          {tab === "pantauan-3d" ? (
            <a
              href="/3d"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-extrabold text-primary-foreground no-underline transition-colors hover:bg-[#2430d4]"
            >
              <Mountain className="size-4" aria-hidden="true" />
              <span>Buka Halaman Simulasi 3D</span>
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          ) : (
            <p className="text-sm text-muted-foreground">
              Kerangka tab siap diisi komponen fitur pada tahap implementasi
              pilar masing-masing.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function clampLevelNum(level: number): 1 | 2 | 3 | 4 {
  if (level <= 1) return 1;
  if (level === 2) return 2;
  if (level === 3) return 3;
  return 4;
}

function getMobileTabLabel(tabId: OperatorTabId): string {
  if (tabId === "radar") return "Radar";
  if (tabId === "disposisi") return "Disposisi";
  return "3D";
}

export function OperatorDashboardShell({
  initialTab = "radar",
  activeTab,
  onTabChange,
  panels,
  operatorLabel = "Pusdalops",
  drillActive,
  drillVolcanoName = "G. Semeru (SMR)",
  drillMeta,
  canManageDrill = true,
  onToggleDrill,
  onStopDrill,
  onLogout,
  dataMode = "snapshot",
  updatedAt,
  mobileVolcanoOptions = [],
  mobileSelectedVolcanoCode,
  onMobileSelectVolcano,
  mobileCriticalVolcanoes = [],
  mobileRadarBadgeCount = 0,
  mobileDisposisiBadgeCount = 0,
  mobileSseConnected = false,
  mobileHideBottomNav = false,
  mobileActiveSubPage = null,
  onMobileOpenSubPage,
  mobileSubPageContent,
  mobileOperatorName,
  mobileOperatorRole,
  mobileDrillVolcanoPlainName,
  mobileDrillOfficialStatus,
}: OperatorDashboardShellProps) {
  const [internalTab, setInternalTab] = useState<OperatorTabId>(initialTab);
  const [internalDrill, setInternalDrill] = useState(false);
  const [volcanoPickerOpen, setVolcanoPickerOpen] = useState(false);
  const [volcanoSearch, setVolcanoSearch] = useState("");
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [desktopUserMenuOpen, setDesktopUserMenuOpen] = useState(false);
  const [stopDrillConfirmOpen, setStopDrillConfirmOpen] = useState(false);
  const isMobile = useOperatorMobileViewport();

  useEffect(() => {
    if (!desktopUserMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDesktopUserMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [desktopUserMenuOpen]);

  const currentTab = activeTab ?? internalTab;
  const isDrillOn = drillActive ?? internalDrill;

  useEffect(() => {
    if (activeTab !== undefined) return;
    const fromUrl = readOperatorTabFromUrl();
    if (fromUrl) setInternalTab(fromUrl);
  }, [activeTab]);

  const handleSelect = (tab: OperatorTabId) => {
    if (activeTab === undefined) {
      setInternalTab(tab);
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", tab);
        window.history.replaceState({}, "", url);
      }
    }
    onTabChange?.(tab);
  };

  const handleToggleDrill = () => {
    if (onToggleDrill) {
      onToggleDrill();
    } else {
      setInternalDrill((prev) => !prev);
    }
  };

  const selectedVolcanoOpt = useMemo(
    () =>
      mobileVolcanoOptions.find((v) => v.code === mobileSelectedVolcanoCode) ??
      mobileVolcanoOptions[0] ??
      null,
    [mobileVolcanoOptions, mobileSelectedVolcanoCode],
  );

  const filteredVolcanoOptions = useMemo(() => {
    const q = volcanoSearch.trim().toLowerCase();
    const sorted = [...mobileVolcanoOptions].sort((a, b) => {
      if (Boolean(a.active_drill) !== Boolean(b.active_drill)) {
        return a.active_drill ? -1 : 1;
      }
      if (b.official_status_level !== a.official_status_level) {
        return b.official_status_level - a.official_status_level;
      }
      return a.name.localeCompare(b.name, "id");
    });
    if (!q) return sorted;
    return sorted.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.code.toLowerCase().includes(q) ||
        (v.province ?? "").toLowerCase().includes(q) ||
        (v.regency ?? "").toLowerCase().includes(q),
    );
  }, [mobileVolcanoOptions, volcanoSearch]);

  // G-3: Pil peringatan gunung kritis — jangan dobel bila satu-satunya pemicu adalah drill aktif di gunung yg sama dg G-1
  const mobileCriticalFiltered = useMemo(() => {
    return mobileCriticalVolcanoes.filter((v) => {
      if (
        isDrillOn &&
        v.hasDrill &&
        mobileDrillVolcanoPlainName &&
        v.name === mobileDrillVolcanoPlainName
      ) {
        return false;
      }
      return true;
    });
  }, [mobileCriticalVolcanoes, isDrillOn, mobileDrillVolcanoPlainName]);

  const topCriticalPill = mobileCriticalFiltered[0] ?? null;
  const extraCriticalCount = Math.max(0, mobileCriticalFiltered.length - 1);

  const operatorInitials = useMemo(() => {
    const base = (mobileOperatorName ?? operatorLabel).trim();
    const [first, second] = base.split(/\s+/);
    if (first && second) {
      return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
    }
    return base.slice(0, 2).toUpperCase() || "OP";
  }, [mobileOperatorName, operatorLabel]);

  if (isMobile) {
    const showVolcanoPicker =
      currentTab === "radar" || currentTab === "pantauan-3d";

    return (
      <div
        data-operator-shell="mobile"
        className="relative flex min-h-dvh flex-col overflow-hidden bg-background text-foreground"
      >
        {/* G-1 Pita Simulasi Latihan — selalu di paling atas bila aktif */}
        {isDrillOn && (
          <div
            role="status"
            aria-live="polite"
            data-slot="drill-warning-ribbon"
            className="fixed inset-x-0 top-0 z-50 border-b-2 border-ink bg-accent px-3 py-2 text-ink shadow-md"
          >
            <button
              type="button"
              disabled={!canManageDrill}
              onClick={() => {
                if (canManageDrill) setStopDrillConfirmOpen(true);
              }}
              className={cn(
                "flex w-full items-start gap-2 text-left text-xs leading-snug",
                canManageDrill ? "cursor-pointer" : "cursor-default",
              )}
            >
              <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-ink text-accent">
                <AlertTriangle className="size-3" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 font-extrabold">
                SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA.{" "}
                <span className="font-bold">
                  Status resmi MAGMA untuk G.{" "}
                  {mobileDrillVolcanoPlainName ?? drillVolcanoName} saat ini
                  adalah {mobileDrillOfficialStatus ?? "status resmi MAGMA"}.
                </span>
                {drillMeta && (
                  <span className="ml-1 inline-block rounded-full bg-ink px-2 py-0.5 text-[11px] font-bold text-accent">
                    {drillMeta}
                  </span>
                )}
              </span>
            </button>
          </div>
        )}

        {/* G-2 Floating Top Bar + G-3 Pil Peringatan Gunung Kritis */}
        {!mobileActiveSubPage && (
          <header
            className={cn(
              "pointer-events-none fixed inset-x-3 z-40 flex flex-col gap-2",
              isDrillOn ? "top-[74px]" : "top-3",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              {/* Kiri: Pemilih gunung (Radar & 3D) atau Judul (Disposisi) */}
              {showVolcanoPicker ? (
                <button
                  type="button"
                  onClick={() => setVolcanoPickerOpen(true)}
                  aria-label="Pilih gunung api"
                  className="pointer-events-auto inline-flex min-h-12 max-w-[60vw] cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-card/95 px-3.5 py-2 text-left text-xs font-extrabold text-foreground shadow-floating transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Mountain
                    className="size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    G.{" "}
                    {selectedVolcanoOpt?.name ??
                      mobileSelectedVolcanoCode ??
                      "Semeru"}
                    {selectedVolcanoOpt
                      ? ` · Lv ${selectedVolcanoOpt.official_status_level}`
                      : ""}
                  </span>
                  <ChevronDown
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </button>
              ) : (
                <div className="pointer-events-auto inline-flex min-h-12 items-center gap-2 rounded-full border border-border/80 bg-card/95 px-4 py-2 shadow-floating">
                  <ClipboardCheck
                    className="size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span className="text-sm font-extrabold text-foreground">
                    Disposisi PIC
                  </span>
                </div>
              )}

              {/* Kanan: G-7 Tombol Avatar */}
              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAvatarMenuOpen(true)}
                  aria-label="Menu operator Pusdalops"
                  className="inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full bg-ink text-xs font-extrabold text-accent shadow-floating transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {operatorInitials}
                </button>
              </div>
            </div>
          </header>
        )}

        {/* Konten Tab Aktif */}
        <main className="relative flex-1">
          {panels?.[currentTab] ?? <DefaultOperatorPanel tab={currentTab} />}
        </main>

        {/* G-6 Floating Bottom Menubar (3 tab: Radar · Disposisi · 3D) */}
        {!mobileHideBottomNav && !mobileActiveSubPage && (
          <nav
            aria-label="Navigasi Dashboard Pusdalops"
            role="tablist"
            className="fixed inset-x-3 bottom-3 z-40 flex items-center gap-1 rounded-full bg-ink p-1.5 text-white shadow-floating"
          >
            {OPERATOR_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = currentTab === tab.id;
              const badgeCount =
                tab.id === "radar"
                  ? mobileRadarBadgeCount
                  : tab.id === "disposisi"
                    ? mobileDisposisiBadgeCount
                    : 0;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleSelect(tab.id)}
                  className={cn(
                    "relative inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-xs font-extrabold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                    isActive
                      ? "bg-accent text-ink"
                      : "text-white/80 hover:bg-white/10 hover:text-white",
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span>{getMobileTabLabel(tab.id)}</span>
                  {badgeCount > 0 && (
                    <span
                      className={cn(
                        "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-extrabold",
                        isActive
                          ? "bg-destructive text-destructive-foreground"
                          : "bg-destructive text-destructive-foreground",
                      )}
                    >
                      {badgeCount > 99 ? "99+" : badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Subhalaman Penuh Mobile (S-10 Status Sistem / S-11 Kelola Operator) */}
        {mobileActiveSubPage && (
          <div className="fixed inset-0 z-50 flex flex-col bg-background text-foreground">
            <div className="flex min-h-14 shrink-0 items-center gap-3 border-b border-border bg-card px-4 py-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-12 px-3.5"
                onClick={() => onMobileOpenSubPage?.(null)}
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Kembali</span>
              </Button>
              <h1 className="truncate text-base font-extrabold text-foreground">
                Kelola Operator
              </h1>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
              {mobileSubPageContent}
              <div className="mt-6">
                <AttributionFooter
                  updatedAt={updatedAt}
                  dataMode={dataMode}
                  showPicDisclaimer
                />
              </div>
            </div>
          </div>
        )}

        {/* Sheet Pemilih 69 Gunung Api (Dipakai bersama oleh Radar & 3D) */}
        <Sheet open={volcanoPickerOpen} onOpenChange={setVolcanoPickerOpen}>
          <SheetContent side="bottom" className="max-h-[85dvh]">
            <SheetHeader>
              <SheetTitle>Pilih Gunung Api</SheetTitle>
            </SheetHeader>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={volcanoSearch}
                onChange={(e) => setVolcanoSearch(e.target.value)}
                placeholder="Cari nama gunung, kode, atau provinsi..."
                className="h-12 pl-10 text-sm"
                aria-label="Cari gunung api"
              />
            </div>
            <div className="max-h-[52dvh] space-y-2 overflow-y-auto pr-1">
              {filteredVolcanoOptions.map((v) => {
                const isSelected = v.code === mobileSelectedVolcanoCode;
                return (
                  <button
                    key={v.code}
                    type="button"
                    onClick={() => {
                      onMobileSelectVolcano?.(v.code);
                      setVolcanoPickerOpen(false);
                      setVolcanoSearch("");
                    }}
                    className={cn(
                      "flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-colors",
                      isSelected
                        ? "border-primary bg-primary/5"
                        : "border-border bg-card hover:bg-muted",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {v.active_drill && (
                          <Badge variant="accent" className="text-[10px]">
                            DRILL
                          </Badge>
                        )}
                        <span className="truncate text-sm font-extrabold text-foreground">
                          G. {v.name} ({v.code})
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {[v.regency, v.province].filter(Boolean).join(", ") ||
                          "Indonesia"}
                        {v.total_devices_24h > 0
                          ? ` · ${v.total_devices_24h} perangkat`
                          : ""}
                      </p>
                    </div>
                    <VolcanoLevelBadge
                      level={clampLevelNum(v.official_status_level)}
                      compact
                    />
                  </button>
                );
              })}
              {filteredVolcanoOptions.length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Tidak ada gunung api yang cocok dengan pencarian.
                </p>
              )}
            </div>
          </SheetContent>
        </Sheet>

        {/* G-7 Avatar Menu Sheet */}
        <Sheet open={avatarMenuOpen} onOpenChange={setAvatarMenuOpen}>
          <SheetContent side="bottom">
            <SheetHeader>
              <div className="flex items-center gap-3">
                <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-extrabold text-accent">
                  {operatorInitials}
                </span>
                <div className="min-w-0">
                  <SheetTitle className="text-lg">
                    VULKAS · Pusdalops
                  </SheetTitle>
                  <SheetDescription className="truncate">
                    {mobileOperatorName ?? operatorLabel}
                    {mobileOperatorRole ? ` · ${mobileOperatorRole}` : ""}
                  </SheetDescription>
                </div>
              </div>
            </SheetHeader>

            <div className="space-y-2 pt-1">
              {canManageDrill && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarMenuOpen(false);
                    onMobileOpenSubPage?.("operators");
                  }}
                  className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left text-sm font-bold text-foreground hover:bg-muted"
                >
                  <span className="flex items-center gap-3">
                    <Users className="size-4 text-primary" aria-hidden="true" />
                    <span>Kelola Operator</span>
                  </span>
                  <Badge variant="accent" className="text-[10px]">
                    Admin
                  </Badge>
                </button>
              )}

              <a
                href="/"
                className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm font-bold text-foreground no-underline hover:bg-muted"
              >
                <span className="flex items-center gap-3">
                  <ExternalLink
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span>Portal Warga</span>
                </span>
              </a>

              {onLogout && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarMenuOpen(false);
                    onLogout();
                  }}
                  className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-left text-sm font-bold text-destructive hover:bg-destructive/15"
                >
                  <LogOut className="size-4" aria-hidden="true" />
                  <span>Keluar</span>
                </button>
              )}
            </div>
          </SheetContent>
        </Sheet>

        {/* Dialog Konfirmasi Hentikan Simulasi dari Pita G-1 (Admin) */}
        <Dialog
          open={stopDrillConfirmOpen}
          onOpenChange={setStopDrillConfirmOpen}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Hentikan Simulasi Sekarang?</DialogTitle>
              <DialogDescription>
                Simulasi Latihan Evakuasi untuk G.{" "}
                {mobileDrillVolcanoPlainName ?? drillVolcanoName} akan diakhiri
                dan alarm latihan pada perangkat warga akan kembali ke status
                resmi MAGMA.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                className="min-h-12 w-full sm:w-auto"
                onClick={() => setStopDrillConfirmOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="min-h-12 w-full sm:w-auto"
                onClick={() => {
                  setStopDrillConfirmOpen(false);
                  (onStopDrill ?? handleToggleDrill)();
                }}
              >
                Hentikan Simulasi Sekarang
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  const formattedFooterTime = updatedAt
    ? new Date(updatedAt).toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

  return (
    <div
      data-operator-shell="desktop"
      className="flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground"
    >
      {/* Header Solid #0F0B2C — tinggi 56 px, lebar penuh */}
      <header className="relative z-40 flex h-14 shrink-0 items-center justify-between gap-3 bg-ink px-4 text-white">
        {/* Kiri: Brand + Tab Navigasi */}
        <div className="flex min-w-0 items-center gap-4">
          <a
            href="/operator"
            className="flex shrink-0 items-center gap-2 text-white no-underline"
          >
            <span className="inline-flex size-8 items-center justify-center rounded-full bg-accent text-ink">
              <Mountain className="size-4" aria-hidden="true" />
            </span>
            <div className="leading-tight">
              <span className="block text-sm font-extrabold tracking-tight">
                VULKAS
              </span>
              <span className="hidden text-[10px] font-semibold text-white/70 lg:block">
                Pusdalops
              </span>
            </div>
          </a>
        </div>

        {/* Kanan: ★ Simulasi Drill (Admin) · Menu Pengguna */}
        <div className="flex shrink-0 items-center gap-2">
          {canManageDrill && (
            <Button
              type="button"
              variant={isDrillOn ? "accent" : "primary"}
              size="sm"
              className="h-9 px-3.5 text-xs"
              onClick={handleToggleDrill}
              aria-pressed={isDrillOn}
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              <span>
                {isDrillOn
                  ? `Drill aktif${drillMeta ? ` · ${drillMeta}` : ""}`
                  : "Simulasi Drill"}
              </span>
            </Button>
          )}

          {/* Menu Pengguna (Nama · Peran ▾) */}
          <div className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={desktopUserMenuOpen}
              onClick={() => setDesktopUserMenuOpen((prev) => !prev)}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 text-xs font-bold text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <UserCheck className="size-3.5 text-accent" aria-hidden="true" />
              <span className="max-w-[160px] truncate">{operatorLabel}</span>
              <ChevronDown className="size-3.5 opacity-80" aria-hidden="true" />
            </button>

            {desktopUserMenuOpen && (
              <>
                <div
                  aria-hidden="true"
                  className="fixed inset-0 z-40"
                  onClick={() => setDesktopUserMenuOpen(false)}
                />
                <div
                  role="menu"
                  aria-label="Menu pengguna Pusdalops"
                  className="absolute right-0 top-11 z-50 w-56 rounded-[20px] border border-border bg-card p-1.5 text-card-foreground shadow-floating"
                >
                  {canManageDrill && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setDesktopUserMenuOpen(false);
                        onMobileOpenSubPage?.("operators");
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-bold text-foreground hover:bg-muted"
                    >
                      <span className="flex items-center gap-2.5">
                        <Users
                          className="size-4 text-primary"
                          aria-hidden="true"
                        />
                        <span>Kelola Operator</span>
                      </span>
                      <Badge variant="accent" className="text-[10px]">
                        Admin
                      </Badge>
                    </button>
                  )}

                  <a
                    href="/"
                    role="menuitem"
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-foreground no-underline hover:bg-muted"
                  >
                    <ExternalLink
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span>Portal Warga</span>
                  </a>

                  {onLogout && (
                    <div className="mt-1 border-t border-border pt-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setDesktopUserMenuOpen(false);
                          onLogout();
                        }}
                        className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-bold text-destructive hover:bg-destructive/10"
                      >
                        <LogOut className="size-4" aria-hidden="true" />
                        <span>Keluar</span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Pita Peringatan Drill Kuning-Hitam (36 px, tampil di semua tab saat drill aktif) */}
      <DrillWarningRibbon
        active={isDrillOn}
        volcanoName={drillVolcanoName}
        meta={drillMeta}
        onStop={canManageDrill ? (onStopDrill ?? handleToggleDrill) : undefined}
        className="shrink-0"
      />

      {/* Konten Utama Dashboard (Lebar penuh, tanpa scroll halaman) */}
      <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Menu Navigasi Mengambang di Sisi Kiri Tengah (Icon-only + Tooltip saat hover) */}
        <nav
          aria-label="Navigasi Dashboard Operator"
          role="tablist"
          className="fixed left-3 top-1/2 z-40 flex -translate-y-1/2 flex-col gap-2 rounded-full border border-white/15 bg-ink/95 p-1.5 text-white shadow-floating"
        >
          {OPERATOR_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive =
              currentTab === tab.id && mobileActiveSubPage !== "operators";
            const badgeCount =
              tab.id === "radar"
                ? mobileRadarBadgeCount
                : tab.id === "disposisi"
                  ? mobileDisposisiBadgeCount
                  : 0;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={tab.label}
                onClick={() => {
                  onMobileOpenSubPage?.(null);
                  handleSelect(tab.id);
                }}
                className={cn(
                  "group relative inline-flex size-11 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  isActive
                    ? "bg-accent text-ink"
                    : "text-white/85 hover:bg-white/10 hover:text-white",
                )}
              >
                <Icon className="size-5 shrink-0" aria-hidden="true" />
                {badgeCount > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex min-w-5 items-center justify-center rounded-full border-2 border-ink bg-destructive px-1 py-0.5 text-[10px] font-extrabold leading-none text-destructive-foreground">
                    {badgeCount > 99 ? "99+" : badgeCount}
                  </span>
                )}
                <span
                  role="tooltip"
                  className="pointer-events-none absolute left-14 top-1/2 -translate-x-1 -translate-y-1/2 whitespace-nowrap rounded-full border border-white/15 bg-ink px-3 py-1.5 text-xs font-extrabold text-white opacity-0 shadow-floating transition-all duration-150 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </nav>
        {mobileActiveSubPage === "operators" ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 md:pl-[88px]">
            <div className="mb-4 flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onMobileOpenSubPage?.(null)}
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Kembali ke Dashboard</span>
              </Button>
            </div>
            {mobileSubPageContent}
          </div>
        ) : (
          (panels?.[currentTab] ?? <DefaultOperatorPanel tab={currentTab} />)
        )}
      </main>

      {/* Bilah Atribusi Tetap di Bawah (32 px, teks baku persis) */}
      <footer
        data-slot="attribution-bar"
        className="shrink-0 border-t border-border bg-card px-4 py-1.5 text-[11px] font-medium text-muted-foreground"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5">
          <span>
            <strong className="font-bold text-foreground">
              Sumber: MAGMA Indonesia, PVMBG
            </strong>{" "}
            · Diperbarui {formattedFooterTime} WIB · Aplikasi ini bukan
            merupakan kanal peringatan resmi PVMBG.
          </span>
          {currentTab === "disposisi" && (
            <span className="text-foreground/80">
              Pembagian penanggung jawab ini adalah alat bantu koordinasi, bukan
              perintah resmi dari instansi yang disebut.
            </span>
          )}
        </div>
      </footer>
    </div>
  );
}
