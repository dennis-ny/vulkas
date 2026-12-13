import type { SourcesMetadata } from "@vulkas/shared";
import {
  Activity,
  BarChart3,
  Building2,
  ClipboardList,
  Download,
  Info,
  Users,
  type LucideIcon,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { AttributionFooter, type DataSourceMode } from "@/components/shared";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui";
import { DEFAULT_PIC_FILTERS, type PicQueueFilters } from "@/lib/operator-pic";
import { cn } from "@/lib/utils";
import {
  OperatorMobileBottomSheet,
  type OperatorSheetSnap,
} from "./OperatorMobileBottomSheet";
import { OperatorPicAgenciesView } from "./OperatorPicAgenciesView";
import { OperatorPicDetailView } from "./OperatorPicDetailView";
import { OperatorPicExportModal } from "./OperatorPicExportModal";
import { OperatorPicQueueView } from "./OperatorPicQueueView";
import {
  OperatorPicReproposeModal,
  type ReproposeTargetItem,
} from "./OperatorPicReproposeModal";
import { OperatorPicSystemStatusView } from "./OperatorPicSystemStatusView";
import { OperatorPicUsersView } from "./OperatorPicUsersView";
import { OperatorPicWorkloadView } from "./OperatorPicWorkloadView";
import { useOperatorMobileViewport } from "./useOperatorMobileViewport";

export type PicSubViewId =
  | "queue"
  | "workload"
  | "agencies"
  | "system"
  | "operators";

interface PicSubNavItem {
  id: PicSubViewId;
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
}

const PIC_SUB_NAV_ITEMS: readonly PicSubNavItem[] = [
  { id: "queue", label: "Antrean Rekomendasi", icon: ClipboardList },
  { id: "workload", label: "Beban Kerja", icon: BarChart3 },
  { id: "agencies", label: "Instansi", icon: Building2 },
  { id: "system", label: "Status Sistem", icon: Activity },
  { id: "operators", label: "Kelola Akun", icon: Users, adminOnly: true },
];

const MOBILE_PIC_SEGMENT_ITEMS: readonly {
  id: "queue" | "workload" | "agencies";
  label: string;
}[] = [
  { id: "queue", label: "Antrean" },
  { id: "workload", label: "Beban Kerja" },
  { id: "agencies", label: "Instansi" },
];

export interface OperatorPicViewProps {
  isAdmin: boolean;
  currentOperatorId: string;
  onUnauthorized: () => void;
  onSourcesChange?: (sources: SourcesMetadata) => void;
  /** Callback opsional untuk menyembunyikan floating bottom menubar mobile saat masuk subhalaman penuh. */
  onMobileHideBottomNavChange?: (hidden: boolean) => void;
  /** Callback opsional untuk melaporkan jumlah antrean butuh perhatian ke badge menubar mobile. */
  onMobileBadgeCountChange?: (count: number) => void;
  updatedAt?: string | null;
  dataMode?: DataSourceMode;
  /** Slot peta latar belakang untuk viewport mobile di belakang bottom sheet Disposisi. */
  mobileBackgroundMap?: ReactNode;
}

/**
 * Kontainer modul Disposisi Rekomendasi & PIC di dalam tab `/operator?tab=disposisi`.
 * Menyediakan sub-navigasi modul PIC serta tampilan S-02..S-08, S-10, dan S-11.
 */
export function OperatorPicView({
  isAdmin,
  currentOperatorId,
  onUnauthorized,
  onSourcesChange,
  onMobileHideBottomNavChange,
  onMobileBadgeCountChange,
  updatedAt = null,
  dataMode = "snapshot",
  mobileBackgroundMap,
}: OperatorPicViewProps) {
  const [subView, setSubView] = useState<PicSubViewId>("queue");
  const [selectedRecId, setSelectedRecId] = useState<string | null>(null);
  const [queueRefreshKey, setQueueRefreshKey] = useState(0);
  const [agencyFilterPreset, setAgencyFilterPreset] = useState<string | null>(
    null,
  );
  const [sheetSnap, setSheetSnap] = useState<OperatorSheetSnap>("high");
  const [attributionDialogOpen, setAttributionDialogOpen] = useState(false);
  const isMobile = useOperatorMobileViewport();
  const [exportModalState, setExportModalState] = useState<{
    open: boolean;
    selectedIds: string[];
    filters: PicQueueFilters;
  }>({
    open: false,
    selectedIds: [],
    filters: DEFAULT_PIC_FILTERS,
  });
  const [reproposeModalState, setReproposeModalState] = useState<{
    open: boolean;
    items: ReproposeTargetItem[];
  }>({
    open: false,
    items: [],
  });

  useEffect(() => {
    if (!isMobile) return;
    onMobileHideBottomNavChange?.(Boolean(selectedRecId));
    return () => {
      onMobileHideBottomNavChange?.(false);
    };
  }, [isMobile, selectedRecId, onMobileHideBottomNavChange]);

  const visibleNavItems = PIC_SUB_NAV_ITEMS.filter(
    (item) => !item.adminOnly || isAdmin,
  );

  if (isMobile) {
    const mobileActiveSegment: "queue" | "workload" | "agencies" =
      subView === "workload" || subView === "agencies" ? subView : "queue";
    const formattedUpdatedTime = updatedAt
      ? new Date(updatedAt).toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : null;

    return (
      <div className="relative h-dvh w-full overflow-hidden bg-background">
        {mobileBackgroundMap && (
          <div className="fixed inset-0 z-0">{mobileBackgroundMap}</div>
        )}
        {selectedRecId ? (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-background px-4 py-4 pb-28">
            <OperatorPicDetailView
              recommendationId={selectedRecId}
              onBack={() => setSelectedRecId(null)}
              onUnauthorized={onUnauthorized}
              onSourcesChange={onSourcesChange}
            />
            <div className="mt-6">
              <AttributionFooter
                updatedAt={updatedAt}
                dataMode={dataMode}
                showPicDisclaimer
              />
            </div>
          </div>
        ) : (
          <OperatorMobileBottomSheet
            snap={sheetSnap}
            onSnapChange={setSheetSnap}
            floatingTopControls={
              <button
                type="button"
                onClick={() => setAttributionDialogOpen(true)}
                aria-label="Info sumber data MAGMA Indonesia dan disclaimer PIC"
                className="pointer-events-auto inline-flex min-h-9 max-w-[85vw] cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-card/95 px-3 py-1.5 text-[11px] font-bold text-foreground shadow-card"
              >
                <span className="truncate">
                  Sumber: MAGMA Indonesia, PVMBG
                  {formattedUpdatedTime ? ` · ${formattedUpdatedTime}` : ""}
                </span>
                <Info
                  className="size-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
              </button>
            }
            stickyHeader={
              <div
                role="tablist"
                aria-label="Sub-navigasi Disposisi PIC"
                className="grid grid-cols-3 gap-1 rounded-full border border-border bg-background p-1"
              >
                {MOBILE_PIC_SEGMENT_ITEMS.map((item) => {
                  const active = mobileActiveSegment === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setSelectedRecId(null);
                        setSubView(item.id);
                      }}
                      className={cn(
                        "min-h-11 cursor-pointer rounded-full px-2 text-xs font-extrabold transition-colors",
                        active
                          ? "bg-ink text-white"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            }
          >
            <div className="space-y-4 pt-1">
              {mobileActiveSegment === "queue" ? (
                <OperatorPicQueueView
                  key={queueRefreshKey}
                  initialAgencyFilter={agencyFilterPreset}
                  onUnauthorized={onUnauthorized}
                  onSourcesChange={onSourcesChange}
                  onBadgeCountChange={onMobileBadgeCountChange}
                  onSelectRecommendation={(id) => setSelectedRecId(id)}
                  onOpenWorkload={() => setSubView("workload")}
                  onOpenExport={(ids, filters) =>
                    setExportModalState({
                      open: true,
                      selectedIds: ids,
                      filters,
                    })
                  }
                  onOpenRepropose={(selectedItems) =>
                    setReproposeModalState({
                      open: true,
                      items: selectedItems.map((item) => ({
                        id: item.id,
                        title: item.title,
                        status: item.assignment?.status ?? null,
                      })),
                    })
                  }
                />
              ) : mobileActiveSegment === "workload" ? (
                <OperatorPicWorkloadView
                  onUnauthorized={onUnauthorized}
                  onSelectAgency={(agencyId) => {
                    setAgencyFilterPreset(agencyId);
                    setSelectedRecId(null);
                    setSubView("queue");
                  }}
                />
              ) : (
                <OperatorPicAgenciesView
                  isAdmin={isAdmin}
                  onUnauthorized={onUnauthorized}
                />
              )}

              <div className="pt-2">
                <AttributionFooter
                  updatedAt={updatedAt}
                  dataMode={dataMode}
                  showPicDisclaimer
                />
              </div>
            </div>
          </OperatorMobileBottomSheet>
        )}

        <OperatorPicExportModal
          open={exportModalState.open}
          onOpenChange={(open) =>
            setExportModalState((prev) => ({ ...prev, open }))
          }
          selectedIds={exportModalState.selectedIds}
          filters={exportModalState.filters}
          onUnauthorized={onUnauthorized}
        />

        <OperatorPicReproposeModal
          open={reproposeModalState.open}
          onOpenChange={(open) =>
            setReproposeModalState((prev) => ({ ...prev, open }))
          }
          items={reproposeModalState.items}
          onUnauthorized={onUnauthorized}
          onSuccess={(queued) => {
            if (queued > 0) {
              setQueueRefreshKey((k) => k + 1);
            }
          }}
        />

        <Dialog
          open={attributionDialogOpen}
          onOpenChange={setAttributionDialogOpen}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Sumber Data &amp; Disclaimer PIC</DialogTitle>
              <DialogDescription>
                Rekomendasi resmi bersumber dari MAGMA Indonesia, PVMBG.
                Usulan pembagian PIC bersifat internal Pusdalops.
              </DialogDescription>
            </DialogHeader>
            <AttributionFooter
              updatedAt={updatedAt}
              dataMode={dataMode}
              showPicDisclaimer
            />
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  const desktopActiveSubView: "queue" | "workload" | "agencies" =
    subView === "workload" || subView === "agencies" ? subView : "queue";

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background md:pl-[76px]">
      {/* Sub-navigasi Modul PIC (tinggi 44 px, Antrean · Beban Kerja · Instansi + tombol Bagikan / Ekspor) */}
      <nav
        aria-label="Sub-navigasi Disposisi Rekomendasi dan PIC"
        className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-4"
      >
        <div className="flex items-center gap-1">
          {(
            [
              { id: "queue", label: "Antrean", icon: ClipboardList },
              { id: "workload", label: "Beban Kerja", icon: BarChart3 },
              { id: "agencies", label: "Instansi", icon: Building2 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const isActive = desktopActiveSubView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSubView(item.id);
                }}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-extrabold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive
                    ? "bg-ink text-white"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-3 text-xs"
          onClick={() =>
            setExportModalState((prev) => ({
              ...prev,
              open: true,
            }))
          }
        >
          <Download className="size-3.5" aria-hidden="true" />
          <span>Bagikan / Ekspor</span>
        </Button>
      </nav>

      {/* Isi Sub-halaman Desktop */}
      {desktopActiveSubView === "queue" ? (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Kolom Master: Filter + Daftar Antrean (tetap terlihat di >= 1024 px saat Detail dibuka) */}
          <div
            className={cn(
              "min-h-0 overflow-y-auto border-r border-border bg-background p-4",
              selectedRecId
                ? "hidden lg:block lg:w-[440px] xl:w-[520px] 2xl:w-[580px] lg:shrink-0"
                : "w-full lg:w-[440px] xl:w-[520px] 2xl:w-[580px] lg:shrink-0",
            )}
          >
            <OperatorPicQueueView
              key={queueRefreshKey}
              initialAgencyFilter={agencyFilterPreset}
              selectedRecommendationId={selectedRecId}
              onUnauthorized={onUnauthorized}
              onSourcesChange={onSourcesChange}
              onBadgeCountChange={onMobileBadgeCountChange}
              onSelectRecommendation={(id) => setSelectedRecId(id)}
              onOpenWorkload={() => setSubView("workload")}
              onOpenExport={(ids, filters) =>
                setExportModalState({
                  open: true,
                  selectedIds: ids,
                  filters,
                })
              }
              onOpenRepropose={(selectedItems) =>
                setReproposeModalState({
                  open: true,
                  items: selectedItems.map((item) => ({
                    id: item.id,
                    title: item.title,
                    status: item.assignment?.status ?? null,
                  })),
                })
              }
            />
          </div>

          {/* Kolom Detail (S-03 & S-05 berdampingan tanpa pindah halaman) */}
          <div
            className={cn(
              "min-h-0 min-w-0 flex-1 overflow-y-auto bg-card p-5",
              selectedRecId ? "block" : "hidden lg:flex lg:flex-col",
            )}
          >
            {selectedRecId ? (
              <OperatorPicDetailView
                recommendationId={selectedRecId}
                onBack={() => setSelectedRecId(null)}
                onUnauthorized={onUnauthorized}
                onSourcesChange={onSourcesChange}
              />
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center rounded-[24px] border border-dashed border-border bg-background p-8 text-center">
                <ClipboardList
                  className="size-8 text-muted-foreground/60"
                  aria-hidden="true"
                />
                <p className="mt-3 text-sm font-extrabold text-foreground">
                  Pilih rekomendasi untuk melihat detail.
                </p>
                <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                  Klik salah satu kartu di daftar antrean sebelah kiri untuk
                  membaca rekomendasi resmi MAGMA secara utuh, menyetujui, atau
                  mengubah pembagian PIC tanpa meninggalkan daftar.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : desktopActiveSubView === "workload" ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          <OperatorPicWorkloadView
            onUnauthorized={onUnauthorized}
            onSelectAgency={(agencyId) => {
              setAgencyFilterPreset(agencyId);
              setSelectedRecId(null);
              setSubView("queue");
            }}
          />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          <OperatorPicAgenciesView
            isAdmin={isAdmin}
            onUnauthorized={onUnauthorized}
          />
        </div>
      )}

      <OperatorPicExportModal
        open={exportModalState.open}
        onOpenChange={(open) =>
          setExportModalState((prev) => ({ ...prev, open }))
        }
        selectedIds={exportModalState.selectedIds}
        filters={exportModalState.filters}
        onUnauthorized={onUnauthorized}
      />

      <OperatorPicReproposeModal
        open={reproposeModalState.open}
        onOpenChange={(open) =>
          setReproposeModalState((prev) => ({ ...prev, open }))
        }
        items={reproposeModalState.items}
        onUnauthorized={onUnauthorized}
        onSuccess={(queued) => {
          if (queued > 0) {
            setQueueRefreshKey((k) => k + 1);
          }
        }}
      />
    </div>
  );
}
