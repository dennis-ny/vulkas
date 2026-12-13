import {
  ApkDownloadButton,
  AttributionFooter,
  type DataSourceMode,
  DrillWarningRibbon,
  VolcanoLevelBadge,
} from "@/components/shared";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { cn } from "@/lib/utils";
import {
  Compass,
  ExternalLink,
  type LucideIcon,
  Mountain,
  Shield,
  Users,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

export type CitizenTabId = "risiko" | "keluarga" | "peta-3d";

export interface CitizenTabItem {
  id: CitizenTabId;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
}

export const CITIZEN_TABS: readonly CitizenTabItem[] = [
  { id: "risiko", label: "Risiko Saya", shortLabel: "Risiko", icon: Compass },
  {
    id: "keluarga",
    label: "Lingkar Keluarga",
    shortLabel: "Keluarga",
    icon: Users,
  },
  { id: "peta-3d", label: "Peta 3D", shortLabel: "Peta 3D", icon: Mountain },
] as const;

const VALID_TABS = new Set<CitizenTabId>(CITIZEN_TABS.map((t) => t.id));

function readTabFromUrl(): CitizenTabId | null {
  if (typeof window === "undefined") return null;
  const param = new URLSearchParams(window.location.search).get("tab");
  if (param && VALID_TABS.has(param as CitizenTabId)) {
    return param as CitizenTabId;
  }
  return null;
}

export interface CitizenPortalShellProps {
  /** Tab awal (opsional; fallback ke query `?tab=` atau `"risiko"`). */
  initialTab?: CitizenTabId;
  /** Controlled active tab (opsional). */
  activeTab?: CitizenTabId;
  /** Callback saat tab berubah. */
  onTabChange?: (tab: CitizenTabId) => void;
  /** Konten per tab (opsional; tab yang belum diisi menampilkan kerangka bawaan). */
  panels?: Partial<Record<CitizenTabId, ReactNode>>;
  /** Mode sumber data untuk footer atribusi. */
  dataMode?: DataSourceMode;
  /** Waktu pembaruan data terakhir. */
  updatedAt?: string | Date | null;
  /** Status aktif Mode Simulasi Latihan (Drill Level IV). */
  drillActive?: boolean;
  /** Nama gunung pada simulasi Drill aktif. */
  drillVolcanoName?: string;
  /** Daftar tab yang memakai layout peta layar penuh (full-bleed) dengan top bar & atribusi sendiri. */
  fullBleedTabs?: readonly CitizenTabId[];
}

function DefaultTabPanel({ tab }: { tab: CitizenTabId }) {
  const copy: Record<
    CitizenTabId,
    { badge: string; title: string; desc: string }
  > = {
    risiko: {
      badge: "Pilar 1 · Radar Evakuasi",
      title: "Risiko Saya & Status Gunung Terdekat",
      desc: "Menampilkan jarak terukur ke puncak gunung api, irisan radius rekomendasi resmi PVMBG, profil kerentanan pribadi, serta alarm darurat Level IV.",
    },
    keluarga: {
      badge: "Pilar 2 · Lingkar Aman Keluarga",
      title: "Lingkar Aman Keluarga Privat",
      desc: "Pantau posisi anggota keluarga dengan kode lingkar 6 karakter, titik tetap aset keluarga, dan status keselamatan yang dilaporkan manusia.",
    },
    "peta-3d": {
      badge: "Pilar 4 · Simulasi 3D",
      title: "Visualisasi Topografi 3D Gunung Api",
      desc: "Peta 3D MapLibre GL dengan overlay radius & sektor rekomendasi resmi, replay riwayat VAR/VEN/VONA, CCTV, seismik, dan cuaca puncak.",
    },
  };

  const item = copy[tab];

  return (
    <div className="space-y-4">
      <Card variant="hero">
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent">{item.badge}</Badge>
            <VolcanoLevelBadge level={3} compact />
          </div>
          <CardTitle className="mt-2 text-2xl sm:text-[26px]">
            {item.title}
          </CardTitle>
          <CardDescription className="text-white/85">
            {item.desc}
          </CardDescription>
          {tab === "peta-3d" && (
            <div className="pt-3">
              <a
                href="/3d"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-extrabold text-accent-foreground no-underline transition-colors hover:bg-[#eec40c]"
              >
                <Mountain className="size-4" aria-hidden="true" />
                <span>Buka Simulasi 3D Edukasi</span>
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            </div>
          )}
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Skala Status Resmi Gunung Api (PVMBG)
          </CardTitle>
          <CardDescription>
            Status resmi berasal 100% dari MAGMA Indonesia dan tidak pernah
            diubah oleh sistem.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <VolcanoLevelBadge level={1} />
          <VolcanoLevelBadge level={2} />
          <VolcanoLevelBadge level={3} />
          <VolcanoLevelBadge level={4} />
        </CardContent>
      </Card>
    </div>
  );
}

export function CitizenPortalShell({
  initialTab = "risiko",
  activeTab,
  onTabChange,
  panels,
  dataMode = "snapshot",
  updatedAt,
  drillActive = false,
  drillVolcanoName,
  fullBleedTabs = ["risiko", "keluarga", "peta-3d"],
}: CitizenPortalShellProps) {
  const [internalTab, setInternalTab] = useState<CitizenTabId>(initialTab);
  const currentTab = activeTab ?? internalTab;
  const isFullBleed = fullBleedTabs.includes(currentTab);
  const [visitedTabs, setVisitedTabs] = useState<CitizenTabId[]>([currentTab]);

  useEffect(() => {
    setVisitedTabs((prev) =>
      prev.includes(currentTab) ? prev : [...prev, currentTab],
    );
    if (typeof window !== "undefined") {
      requestAnimationFrame(() => {
        window.dispatchEvent(new Event("resize"));
      });
    }
  }, [currentTab]);

  useEffect(() => {
    if (activeTab !== undefined) return;
    const fromUrl = readTabFromUrl();
    if (fromUrl) setInternalTab(fromUrl);
  }, [activeTab]);

  const handleSelect = (tab: CitizenTabId) => {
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

  return (
    <div
      className={cn(
        "flex min-h-dvh flex-col bg-background text-foreground",
        isFullBleed && "h-dvh overflow-hidden",
      )}
    >
      <DrillWarningRibbon active={drillActive} volcanoName={drillVolcanoName} />
      {/* Header ringkas Portal Warga (disembunyikan pada tab peta layar penuh) */}
      {!isFullBleed && (
        <header className="sticky top-0 z-30 border-b border-border bg-card/95">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
            <a
              href="/"
              className="flex items-center gap-2.5 text-foreground no-underline"
            >
              <span className="inline-flex size-8 items-center justify-center rounded-full bg-ink text-accent">
                <Mountain className="size-4" aria-hidden="true" />
              </span>
              <div className="leading-tight">
                <span className="block text-sm font-extrabold tracking-tight">
                  VULKAS
                </span>
                <span className="block text-[11px] font-medium text-muted-foreground">
                  Portal Warga
                </span>
              </div>
            </a>

            <div className="flex items-center gap-2">
              <ApkDownloadButton />
              <a
                href="/operator"
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-muted"
              >
                <Shield className="size-3.5 text-primary" aria-hidden="true" />
                <span>Dashboard Pusdalops</span>
              </a>
            </div>
          </div>
        </header>
      )}

      {/* Konten utama tab aktif — tab risiko & keluarga dipertahankan agar state tidak hilang saat pindah tab */}
      <main
        className={cn(
          isFullBleed
            ? "map-area relative min-h-0 w-full flex-1 overflow-hidden"
            : "mx-auto w-full max-w-5xl flex-1 px-4 py-6",
        )}
      >
        {(["risiko", "keluarga"] as const).map((tabId) => {
          if (!visitedTabs.includes(tabId) && currentTab !== tabId) return null;
          const active = currentTab === tabId;
          return (
            <div
              key={tabId}
              className={active ? "h-full w-full" : "hidden"}
              aria-hidden={!active}
            >
              {panels?.[tabId] ?? <DefaultTabPanel tab={tabId} />}
            </div>
          );
        })}
        {currentTab === "peta-3d" &&
          (panels?.["peta-3d"] ?? <DefaultTabPanel tab="peta-3d" />)}
      </main>

      {/* Footer atribusi resmi — diberi padding bawah ekstra agar tidak tertutup Floating Pill Nav */}
      {!isFullBleed && (
        <AttributionFooter
          updatedAt={updatedAt}
          dataMode={dataMode}
          className="pb-24"
        />
      )}

      {/* Floating Pill Bottom Navigation Bar (posisi sama di semua tab) */}
      <nav
        aria-label="Navigasi Portal Warga"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-40 px-3"
      >
        <div
          role="tablist"
          aria-label="Menu Portal Warga"
          className="pointer-events-auto mx-auto grid w-full max-w-lg grid-cols-3 gap-1 rounded-full border border-border/80 bg-card/95 p-1.5 shadow-[0_8px_24px_rgba(15,11,44,0.12)] md:w-fit md:max-w-none"
        >
          {CITIZEN_TABS.map((tab) => {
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
                  "flex cursor-pointer flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-full px-2 py-2 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-[900px]:flex-row min-[900px]:gap-1.5 min-[900px]:px-3 min-[900px]:py-2 xl:px-4 xl:py-2.5 xl:text-xs",
                  isActive
                    ? "bg-ink text-white"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="lbl-short whitespace-nowrap min-[900px]:hidden">
                  {tab.shortLabel}
                </span>
                <span className="lbl-full hidden whitespace-nowrap min-[900px]:inline">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
