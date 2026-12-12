import {
  ClipboardCheck,
  ExternalLink,
  LogOut,
  Mountain,
  Radar,
  Sparkles,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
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
} from "@/components/ui";
import { cn } from "@/lib/utils";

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
  {
    id: "pantauan-3d",
    label: "Pantauan 3D",
    shortLabel: "Pantauan 3D",
    icon: Mountain,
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
}: OperatorDashboardShellProps) {
  const [internalTab, setInternalTab] = useState<OperatorTabId>(initialTab);
  const [internalDrill, setInternalDrill] = useState(false);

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

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      {/* Top Navigation Bar Solid #0F0B2C */}
      <header className="sticky top-0 z-40 bg-ink text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <a
              href="/operator"
              className="flex items-center gap-2.5 text-white no-underline"
            >
              <span className="inline-flex size-9 items-center justify-center rounded-full bg-accent text-ink">
                <Mountain className="size-4" aria-hidden="true" />
              </span>
              <div className="leading-tight">
                <span className="block text-sm font-extrabold tracking-tight">
                  VULKAS
                </span>
                <span className="block text-[11px] font-medium text-white/70">
                  Dashboard Pusdalops
                </span>
              </div>
            </a>
          </div>

          {/* 3 Tab Navigasi Operator (Desktop) */}
          <nav
            aria-label="Navigasi Dashboard Operator"
            role="tablist"
            className="order-3 flex w-full items-center gap-1 overflow-x-auto pb-0.5 lg:order-2 lg:w-auto lg:pb-0"
          >
            {OPERATOR_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = currentTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleSelect(tab.id)}
                  className={cn(
                    "inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-[13px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                    isActive
                      ? "bg-accent text-ink"
                      : "text-white/80 hover:bg-white/10 hover:text-white",
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Aksi kanan: Simulasi Drill (#303CEC), Operator, Portal Warga, & Keluar */}
          <div className="order-2 flex items-center gap-2 lg:order-3">
            {canManageDrill && (
              <Button
                type="button"
                variant={isDrillOn ? "accent" : "primary"}
                size="sm"
                onClick={handleToggleDrill}
                aria-pressed={isDrillOn}
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                <span>{isDrillOn ? "Drill Aktif" : "Simulasi Drill"}</span>
              </Button>
            )}

            <span className="hidden items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white/90 sm:inline-flex">
              <UserCheck className="size-3.5 text-accent" aria-hidden="true" />
              <span>{operatorLabel}</span>
            </span>

            <a
              href="/"
              className="inline-flex items-center rounded-full border border-white/20 px-3 py-1.5 text-xs font-bold text-white/85 transition-colors hover:bg-white/10 hover:text-white"
            >
              Portal Warga
            </a>

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-white/20"
              >
                <LogOut className="size-3.5" aria-hidden="true" />
                <span>Keluar</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Pita Peringatan Drill Kuning-Hitam (#FED41E / #0F0B2C) */}
      <DrillWarningRibbon
        active={isDrillOn}
        volcanoName={drillVolcanoName}
        meta={drillMeta}
        onStop={canManageDrill ? (onStopDrill ?? handleToggleDrill) : undefined}
      />

      {/* Konten Utama Dashboard */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
        {panels?.[currentTab] ?? <DefaultOperatorPanel tab={currentTab} />}
      </main>

      {/* Footer Atribusi Resmi + Disclaimer PIC */}
      <AttributionFooter
        updatedAt={updatedAt}
        dataMode={dataMode}
        showPicDisclaimer
      />
    </div>
  );
}
