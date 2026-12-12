import type { SourcesMetadata } from "@vulkas/shared";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Building2,
  ClipboardList,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { DEFAULT_PIC_FILTERS, type PicQueueFilters } from "@/lib/operator-pic";
import { cn } from "@/lib/utils";
import { OperatorPicDetailView } from "./OperatorPicDetailView";
import { OperatorPicExportModal } from "./OperatorPicExportModal";
import { OperatorPicQueueView } from "./OperatorPicQueueView";
import {
  OperatorPicReproposeModal,
  type ReproposeTargetItem,
} from "./OperatorPicReproposeModal";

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
  { id: "operators", label: "Operator", icon: Users, adminOnly: true },
];

export interface OperatorPicViewProps {
  isAdmin: boolean;
  onUnauthorized: () => void;
  onSourcesChange?: (sources: SourcesMetadata) => void;
}

/**
 * Kontainer modul Disposisi Rekomendasi & PIC di dalam tab `/operator?tab=disposisi`.
 * Menyediakan sub-navigasi modul PIC serta tampilan S-02 Dasbor Rekomendasi.
 */
export function OperatorPicView({
  isAdmin,
  onUnauthorized,
  onSourcesChange,
}: OperatorPicViewProps) {
  const [subView, setSubView] = useState<PicSubViewId>("queue");
  const [selectedRecId, setSelectedRecId] = useState<string | null>(null);
  const [queueRefreshKey, setQueueRefreshKey] = useState(0);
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

  const visibleNavItems = PIC_SUB_NAV_ITEMS.filter(
    (item) => !item.adminOnly || isAdmin,
  );

  return (
    <div className="space-y-4">
      {/* Sub-navigasi Modul PIC (sesuai Prompt 00 & S-02) */}
      <nav
        aria-label="Sub-navigasi Disposisi Rekomendasi dan PIC"
        className="flex flex-wrap items-center gap-1.5 rounded-[20px] border border-border bg-card p-1.5"
      >
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = subView === item.id && !selectedRecId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSelectedRecId(null);
                setSubView(item.id);
              }}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
      </nav>

      {selectedRecId ? (
        <OperatorPicDetailView
          recommendationId={selectedRecId}
          onBack={() => setSelectedRecId(null)}
          onUnauthorized={onUnauthorized}
          onSourcesChange={onSourcesChange}
        />
      ) : subView === "queue" ? (
        <OperatorPicQueueView
          key={queueRefreshKey}
          onUnauthorized={onUnauthorized}
          onSourcesChange={onSourcesChange}
          onSelectRecommendation={(id) => setSelectedRecId(id)}
          onOpenWorkload={() => setSubView("workload")}
          onOpenSystemStatus={() => setSubView("system")}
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
      ) : (
        <Card className="border-border">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSubView("queue")}
              >
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                <span>Kembali ke Antrean Rekomendasi</span>
              </Button>
            </div>
            <CardTitle className="mt-2">
              {visibleNavItems.find((i) => i.id === subView)?.label ??
                "Sub-halaman PIC"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Sub-halaman operasional PIC ini disiapkan pada tahap PIC-07.
          </CardContent>
        </Card>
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
