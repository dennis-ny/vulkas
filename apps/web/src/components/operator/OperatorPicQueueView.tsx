import type { SourcesMetadata } from "@vulkas/shared";
import {
  AlertCircle,
  AlertTriangle,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Download,
  Info,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { VolcanoLevelBadge } from "@/components/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  toast,
} from "@/components/ui";
import {
  approveOperatorAssignmentsBulk,
  buildPicDashboardBanners,
  DEFAULT_PIC_FILTERS,
  extractVolcanoLevelFromStatus,
  fetchOperatorAgencies,
  fetchOperatorRecommendations,
  fetchOperatorSystemStatus,
  fetchOperatorWorkload,
  formatAssignmentStatusText,
  formatAssignmentOriginText,
  formatCategoryLabel,
  formatDateTimeWibId,
  formatEarthquakeStatusText,
  hasActivePicFilters,
  type PicAgencyItem,
  type PicDashboardBanner,
  type PicQueueFilters,
  type PicRecommendationCounts,
  type PicRecommendationListItem,
  type PicSystemStatusResponse,
  type PicWorkloadItem,
  PRIORITY_TAG_META,
  type RecommendationCategory,
  type RecommendationQueueFilter,
  reconcileRecommendationsWithPinnedSelection,
  requestOperatorProposals,
} from "@/lib/operator-pic";
import { cn } from "@/lib/utils";

const AUTO_REFRESH_MS = 60_000;
const PENDING_PROPOSAL_POLL_MS = 10_000;
const SEARCH_DEBOUNCE_MS = 250;
const MAX_PROPOSAL_BATCH = 30;

export interface OperatorPicQueueViewProps {
  onUnauthorized: () => void;
  onSourcesChange?: (sources: SourcesMetadata) => void;
  onSelectRecommendation?: (recommendationId: string) => void;
  onOpenWorkload?: () => void;
  onOpenSystemStatus?: () => void;
  onOpenExport?: (
    selectedIds: string[],
    filters: PicQueueFilters,
  ) => void;
  onOpenRepropose?: (selectedItems: PicRecommendationListItem[]) => void;
  /** Filter instansi awal (misalnya saat diarahkan dari layar Beban Kerja S-06). */
  initialAgencyFilter?: string | null;
  /** Callback opsional untuk mengirim jumlah badge antrean butuh perhatian ke menubar mobile. */
  onBadgeCountChange?: (count: number) => void;
  /** ID rekomendasi yang sedang terbuka di panel detail (untuk sorotan master-detail desktop). */
  selectedRecommendationId?: string | null;
}

function getBannerStyleClasses(severity: PicDashboardBanner["severity"]): {
  container: string;
  iconBg: string;
  btnVariant: "destructive" | "default" | "primary" | "outline";
} {
  switch (severity) {
    case "danger":
      return {
        container: "border-destructive/35 bg-destructive/10 text-foreground",
        iconBg: "bg-destructive text-destructive-foreground",
        btnVariant: "destructive",
      };
    case "warning":
      return {
        container: "border-warning/60 bg-warning-soft text-foreground",
        iconBg: "bg-warning text-warning-foreground",
        btnVariant: "default",
      };
    case "primary":
      return {
        container: "border-primary/30 bg-secondary/60 text-foreground",
        iconBg: "bg-primary text-primary-foreground",
        btnVariant: "primary",
      };
    case "alert":
      return {
        container: "border-alert/50 bg-alert-soft text-foreground",
        iconBg: "bg-alert text-alert-foreground",
        btnVariant: "outline",
      };
    default:
      return {
        container: "border-border bg-card text-foreground",
        iconBg: "bg-secondary text-secondary-foreground",
        btnVariant: "outline",
      };
  }
}

function BannerIcon({ severity }: { severity: PicDashboardBanner["severity"] }) {
  if (severity === "danger" || severity === "warning" || severity === "alert") {
    return <AlertTriangle className="size-4" aria-hidden="true" />;
  }
  return <Info className="size-4" aria-hidden="true" />;
}

/**
 * Layar S-02: Dasbor Antrean Rekomendasi & Pembagian PIC.
 * - Area banner prioritas 1..5 (data tidak terkini, perlu ditinjau ulang, kritis/tinggi, kelebihan kapasitas, AI)
 * - 4 kartu statistik antrean yang dapat diklik untuk menyaring
 * - Bar filter (antrean, kategori, prioritas, PIC utama, cari, tampilkan arsip)
 * - Bar seleksi massal (Setujui yang dipilih dengan konfirmasi & Minta usulan ulang)
 * - Pembaruan otomatis tiap 60 detik selama tab terlihat tanpa menggeser/menghilangkan kartu yang dicentang
 */
export function OperatorPicQueueView({
  onUnauthorized,
  onSourcesChange,
  onSelectRecommendation,
  onOpenWorkload,
  onOpenSystemStatus,
  onOpenExport,
  onOpenRepropose,
  initialAgencyFilter = null,
  onBadgeCountChange,
  selectedRecommendationId = null,
}: OperatorPicQueueViewProps) {
  const [filters, setFilters] = useState<PicQueueFilters>(() => ({
    ...DEFAULT_PIC_FILTERS,
    agency: initialAgencyFilter || "all",
  }));
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<PicRecommendationListItem[]>([]);
  const [counts, setCounts] = useState<PicRecommendationCounts | null>(null);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [sources, setSources] = useState<
    (SourcesMetadata & { pic_disclaimer: string }) | null
  >(null);

  const [agencies, setAgencies] = useState<PicAgencyItem[]>([]);
  const [workload, setWorkload] = useState<PicWorkloadItem[]>([]);
  const [systemStatus, setSystemStatus] =
    useState<PicSystemStatusResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const selectedIdsRef = useRef<Set<string>>(selectedIds);
  selectedIdsRef.current = selectedIds;

  const [bannersExpanded, setBannersExpanded] = useState(false);
  const [proposalBannerText, setProposalBannerText] = useState<string | null>(
    null,
  );

  // Dialog konfirmasi persetujuan massal
  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [approvingBulk, setApprovingBulk] = useState(false);

  // Dialog fallback Minta Usulan Ulang (S-04 ringkas untuk PIC-04)
  const [reproposeDialogOpen, setReproposeDialogOpen] = useState(false);
  const [includeApprovedInRepropose, setIncludeApprovedInRepropose] =
    useState(false);
  const [requestingProposals, setRequestingProposals] = useState(false);

  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const pageRef = useRef(page);
  pageRef.current = page;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const onUnauthorizedRef = useRef(onUnauthorized);
  onUnauthorizedRef.current = onUnauthorized;
  const onSourcesChangeRef = useRef(onSourcesChange);
  onSourcesChangeRef.current = onSourcesChange;

  // Sinkronisasi filter instansi jika ada preset dari sub-halaman lain
  useEffect(() => {
    if (!initialAgencyFilter) return;
    setFilters((prev) => ({ ...prev, agency: initialAgencyFilter }));
    setPage(1);
  }, [initialAgencyFilter]);

  // Debounce kotak pencarian
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((prev) => {
        if (prev.q === searchInput) return prev;
        return { ...prev, q: searchInput };
      });
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!counts || !onBadgeCountChange) return;
    onBadgeCountChange(counts.by_queue.needs_review + counts.by_queue.proposed);
  }, [counts, onBadgeCountChange]);

  const loadAuxData = useCallback(async () => {
    const [agRes, wlRes, sysRes] = await Promise.all([
      fetchOperatorAgencies(),
      fetchOperatorWorkload(),
      fetchOperatorSystemStatus(),
    ]);

    if (
      (!agRes.ok && agRes.status === 401) ||
      (!wlRes.ok && wlRes.status === 401) ||
      (!sysRes.ok && sysRes.status === 401)
    ) {
      onUnauthorizedRef.current();
      return;
    }

    if (agRes.ok) setAgencies(agRes.data.agencies);
    if (wlRes.ok) setWorkload(wlRes.data.items);
    if (sysRes.ok) setSystemStatus(sysRes.data);
  }, []);

  const loadQueueData = useCallback(
    async (opts?: { preserveChecked?: boolean; silent?: boolean }) => {
      const preserveChecked = opts?.preserveChecked ?? false;
      const hasExisting = itemsRef.current.length > 0;
      if (opts?.silent || hasExisting) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      const res = await fetchOperatorRecommendations(
        filtersRef.current,
        pageRef.current,
      );

      if (!res.ok) {
        if (res.status === 401) {
          onUnauthorizedRef.current();
          return;
        }
        setErrorMessage(res.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setErrorMessage(null);
      setCounts(res.data.counts);
      setTotal(res.data.total);
      setPageSize(res.data.page_size);
      setSources(res.data.sources);
      onSourcesChangeRef.current?.(res.data.sources);
      setLastFetchedAt(new Date().toISOString());

      if (preserveChecked) {
        setItems((prev) =>
          reconcileRecommendationsWithPinnedSelection(
            prev,
            res.data.items,
            selectedIdsRef.current,
          ),
        );
      } else {
        setItems(res.data.items);
      }

      setLoading(false);
      setRefreshing(false);
    },
    [],
  );

  // Muat ulang saat filter/page berubah
  useEffect(() => {
    void loadQueueData({ preserveChecked: false });
  }, [
    filters.queue,
    filters.category,
    filters.priority,
    filters.agency,
    filters.q,
    filters.archived,
    page,
    loadQueueData,
  ]);

  // Muat daftar instansi, beban kerja, & status sistem saat mount
  useEffect(() => {
    void loadAuxData();
  }, [loadAuxData]);

  // Polling otomatis setiap 60 detik selama tab terlihat (10 detik jika ada antrean usulan aktif)
  const hasPendingProposals = useMemo(
    () => items.some((item) => item.pending_in_queue || !item.assignment),
    [items],
  );

  useEffect(() => {
    if (typeof document === "undefined") return;

    const intervalMs = hasPendingProposals
      ? PENDING_PROPOSAL_POLL_MS
      : AUTO_REFRESH_MS;
    let timer: ReturnType<typeof setInterval> | null = null;
    let lastRefreshMs = Date.now();

    const runRefresh = () => {
      if (document.visibilityState !== "visible") return;
      lastRefreshMs = Date.now();
      void loadQueueData({ preserveChecked: true, silent: true });
      void loadAuxData();
    };

    const startTimer = () => {
      if (timer) clearInterval(timer);
      if (document.visibilityState !== "visible") return;
      timer = setInterval(runRefresh, intervalMs);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if (Date.now() - lastRefreshMs >= intervalMs) {
          runRefresh();
        }
        startTimer();
      } else if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    startTimer();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [hasPendingProposals, loadQueueData, loadAuxData]);

  // Bersihkan pilihan jika masuk mode arsip
  useEffect(() => {
    if (filters.archived && selectedIds.size > 0) {
      setSelectedIds(new Set());
    }
  }, [filters.archived, selectedIds.size]);

  const banners = useMemo(
    () =>
      buildPicDashboardBanners({
        counts,
        sources,
        workload,
        systemStatus,
      }),
    [counts, sources, workload, systemStatus],
  );

  const selectedItems = useMemo(
    () => items.filter((item) => selectedIds.has(item.id)),
    [items, selectedIds],
  );

  const approvableSelectedItems = useMemo(
    () =>
      selectedItems.filter(
        (item) =>
          item.is_current &&
          !item.pending_in_queue &&
          item.assignment?.status === "proposed",
      ),
    [selectedItems],
  );

  const approvedSelectedCount = useMemo(
    () =>
      selectedItems.filter((item) => item.assignment?.status === "approved")
        .length,
    [selectedItems],
  );

  const selectedCount = selectedItems.length;
  const tooManyForProposal = selectedCount > MAX_PROPOSAL_BATCH;
  const isFilterActive = hasActivePicFilters(filters);

  function toggleCardSelection(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function clearAllSelection() {
    setSelectedIds(new Set());
  }

  function resetAllFilters() {
    setSearchInput("");
    setFilters(DEFAULT_PIC_FILTERS);
    setPage(1);
  }

  function toggleStatQueueFilter(target: RecommendationQueueFilter) {
    setFilters((prev) => ({
      ...prev,
      archived: false,
      queue: prev.queue === target ? "all" : target,
    }));
    setPage(1);
  }

  function toggleStatCategoryFilter(category: RecommendationCategory) {
    setFilters((prev) => ({
      ...prev,
      archived: false,
      category: prev.category === category ? "all" : category,
    }));
    setPage(1);
  }

  function handleBannerAction(banner: PicDashboardBanner) {
    switch (banner.actionType) {
      case "open_system_status":
        onOpenSystemStatus?.();
        break;
      case "filter_needs_review":
        setFilters((prev) => ({
          ...prev,
          archived: false,
          queue: "needs_review",
        }));
        setPage(1);
        break;
      case "filter_critical_proposed":
        setFilters((prev) => ({
          ...prev,
          archived: false,
          queue: "proposed",
          priority: "Kritis,Tinggi",
        }));
        setPage(1);
        break;
      case "open_workload":
        onOpenWorkload?.();
        break;
      default:
        break;
    }
  }

  async function handleConfirmApproveBulk() {
    if (approvableSelectedItems.length === 0) return;
    setApprovingBulk(true);
    try {
      const payload = approvableSelectedItems.map((item) => ({
        id: item.id,
        version: item.assignment!.version,
      }));
      const res = await approveOperatorAssignmentsBulk(payload);
      if (!res.ok) {
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        toast.error(res.message);
        return;
      }

      const approvedSet = new Set(res.data.approved);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of approvedSet) next.delete(id);
        return next;
      });
      setApproveDialogOpen(false);

      if (res.data.approved.length > 0 && res.data.skipped.length === 0) {
        toast.success(
          `${res.data.approved.length} usulan berhasil disetujui.`,
        );
      } else if (res.data.approved.length > 0) {
        toast.info(
          `${res.data.approved.length} disetujui, ${res.data.skipped.length} dilewati karena sudah berubah.`,
        );
      } else {
        toast.error(
          res.data.skipped[0]?.message ??
            "Tidak ada usulan yang dapat disetujui.",
        );
      }

      await Promise.all([
        loadQueueData({ preserveChecked: true, silent: true }),
        loadAuxData(),
      ]);
    } finally {
      setApprovingBulk(false);
    }
  }

  function handleOpenReproposeClick() {
    if (selectedCount === 0 || tooManyForProposal) return;
    if (onOpenRepropose) {
      onOpenRepropose(selectedItems);
      return;
    }
    setIncludeApprovedInRepropose(false);
    setReproposeDialogOpen(true);
  }

  async function handleConfirmRepropose() {
    if (selectedCount === 0 || tooManyForProposal) return;
    setRequestingProposals(true);
    try {
      const res = await requestOperatorProposals(
        selectedItems.map((i) => i.id),
        includeApprovedInRepropose,
      );
      if (!res.ok) {
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        toast.error(res.message);
        return;
      }

      setReproposeDialogOpen(false);
      setSelectedIds(new Set());
      setProposalBannerText(
        `Usulan ulang diminta untuk ${res.data.queued} rekomendasi. Biasanya selesai dalam 1–2 menit.`,
      );
      await loadQueueData({ preserveChecked: false, silent: true });
    } finally {
      setRequestingProposals(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const primaryBanner = banners[0] ?? null;
  const secondaryBanners = banners.slice(1);

  return (
    <div data-screen="S-02" className="space-y-4">
      {/* 1. Area Banner Prioritas (Bagian 6) */}
      {proposalBannerText && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-primary/30 bg-secondary/50 px-4 py-3 text-xs font-semibold text-foreground"
        >
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Sparkles className="size-3.5" aria-hidden="true" />
            </span>
            <p>{proposalBannerText}</p>
          </div>
          <button
            type="button"
            onClick={() => setProposalBannerText(null)}
            aria-label="Tutup pemberitahuan usulan ulang"
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-card hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {primaryBanner && (
        <div className="space-y-2" aria-label="Pemberitahuan prioritas antrean">
          {(() => {
            const style = getBannerStyleClasses(primaryBanner.severity);
            return (
              <div
                role="status"
                className={cn(
                  "flex flex-col gap-3 rounded-[20px] border px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between",
                  style.container,
                )}
              >
                <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
                  <span
                    className={cn(
                      "inline-flex size-7 shrink-0 items-center justify-center rounded-full",
                      style.iconBg,
                    )}
                  >
                    <BannerIcon severity={primaryBanner.severity} />
                  </span>
                  <p className="font-bold leading-snug">{primaryBanner.text}</p>
                </div>

                <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto sm:shrink-0">
                  {primaryBanner.actionLabel && (
                    <Button
                      type="button"
                      variant={style.btnVariant}
                      size="sm"
                      className="h-8 flex-1 px-3.5 text-xs sm:flex-initial"
                      onClick={() => handleBannerAction(primaryBanner)}
                    >
                      {primaryBanner.actionLabel}
                    </Button>
                  )}
                  {secondaryBanners.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setBannersExpanded((prev) => !prev)}
                      className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1 rounded-full border border-border bg-card px-3 text-xs font-bold text-foreground transition-colors hover:bg-muted sm:flex-initial"
                    >
                      <span>
                        {bannersExpanded
                          ? "Sembunyikan info lain"
                          : `+${secondaryBanners.length} info lainnya`}
                      </span>
                      {bannersExpanded ? (
                        <ChevronUp className="size-3.5" />
                      ) : (
                        <ChevronDown className="size-3.5" />
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          {bannersExpanded &&
            secondaryBanners.map((banner) => {
              const style = getBannerStyleClasses(banner.severity);
              return (
                <div
                  key={banner.id}
                  role="status"
                  className={cn(
                    "flex flex-col gap-2.5 rounded-[20px] border px-4 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-3",
                    style.container,
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
                    <span
                      className={cn(
                        "inline-flex size-7 shrink-0 items-center justify-center rounded-full",
                        style.iconBg,
                      )}
                    >
                      <BannerIcon severity={banner.severity} />
                    </span>
                    <p className="font-bold leading-snug">{banner.text}</p>
                  </div>
                  {banner.actionLabel && (
                    <Button
                      type="button"
                      variant={style.btnVariant}
                      size="sm"
                      className="h-8 w-full px-3.5 text-xs sm:w-auto sm:shrink-0"
                      onClick={() => handleBannerAction(banner)}
                    >
                      {banner.actionLabel}
                    </Button>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {/* 2. 4 Kartu Statistik Antrean (2x2 agar rapi di kolom antrean & mobile) */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => toggleStatQueueFilter("needs_review")}
          aria-pressed={!filters.archived && filters.queue === "needs_review"}
          className={cn(
            "group flex cursor-pointer flex-col justify-between rounded-[20px] border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            !filters.archived && filters.queue === "needs_review"
              ? "border-alert bg-alert text-alert-foreground shadow-floating"
              : "border-border bg-card text-foreground hover:border-alert/60",
          )}
        >
          <span
            className={cn(
              "text-xs font-bold",
              !filters.archived && filters.queue === "needs_review"
                ? "text-alert-foreground/85"
                : "text-muted-foreground",
            )}
          >
            Perlu ditinjau ulang
          </span>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-extrabold tracking-tight">
              {counts?.by_queue.needs_review ?? 0}
            </span>
            <span className="text-[11px] font-bold opacity-80">
              {!filters.archived && filters.queue === "needs_review"
                ? "Filter aktif ✕"
                : "Klik untuk saring"}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleStatQueueFilter("proposed")}
          aria-pressed={!filters.archived && filters.queue === "proposed"}
          className={cn(
            "group flex cursor-pointer flex-col justify-between rounded-[20px] border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            !filters.archived && filters.queue === "proposed"
              ? "border-primary bg-primary text-primary-foreground shadow-floating"
              : "border-border bg-card text-foreground hover:border-primary/60",
          )}
        >
          <span
            className={cn(
              "text-xs font-bold",
              !filters.archived && filters.queue === "proposed"
                ? "text-white/85"
                : "text-muted-foreground",
            )}
          >
            Perlu disetujui
          </span>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-extrabold tracking-tight">
              {counts?.by_queue.proposed ?? 0}
            </span>
            <span className="text-[11px] font-bold opacity-80">
              {!filters.archived && filters.queue === "proposed"
                ? "Filter aktif ✕"
                : "Klik untuk saring"}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleStatQueueFilter("approved")}
          aria-pressed={!filters.archived && filters.queue === "approved"}
          className={cn(
            "group flex cursor-pointer flex-col justify-between rounded-[24px] border p-5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            !filters.archived && filters.queue === "approved"
              ? "border-safe bg-safe text-safe-foreground shadow-floating"
              : "border-border bg-card text-foreground hover:border-safe/60",
          )}
        >
          <span
            className={cn(
              "text-xs font-bold",
              !filters.archived && filters.queue === "approved"
                ? "text-white/85"
                : "text-muted-foreground",
            )}
          >
            Disetujui
          </span>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-extrabold tracking-tight">
              {counts?.by_queue.approved ?? 0}
            </span>
            <span className="text-[11px] font-bold opacity-80">
              {!filters.archived && filters.queue === "approved"
                ? "Filter aktif ✕"
                : "Klik untuk saring"}
            </span>
          </div>
        </button>

        <Card className="border-border bg-ink text-white">
          <CardContent className="flex h-full flex-col justify-between gap-2 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white/75">
                Per kategori
              </span>
              {filters.category !== "all" && (
                <button
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, category: "all" }))
                  }
                  className="cursor-pointer text-[11px] font-bold text-accent hover:underline"
                >
                  Semua
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-1 text-xs">
              {(
                [
                  ["VAR", "Gunung Api (VAR)"],
                  ["VEN", "Letusan (VEN)"],
                  ["GERAKAN_TANAH", "Gerakan Tanah"],
                  ["GEMPA_BUMI", "Gempa Bumi"],
                ] as const
              ).map(([catKey, catLabel]) => {
                const isActive = filters.category === catKey;
                return (
                  <button
                    key={catKey}
                    type="button"
                    onClick={() => toggleStatCategoryFilter(catKey)}
                    className={cn(
                      "flex cursor-pointer items-center justify-between rounded-lg px-2 py-0.5 transition-colors",
                      isActive
                        ? "bg-accent text-ink font-extrabold"
                        : "text-white/90 hover:bg-white/10",
                    )}
                  >
                    <span>{catLabel}</span>
                    <span className="font-extrabold">
                      {counts?.by_category[catKey] ?? 0}
                    </span>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 3. Bar Filter & Pencarian */}
      <Card className="border-border/80">
        <CardContent className="space-y-3 p-3.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-muted-foreground">
                Antrean
              </span>
              <Select
                value={filters.queue}
                onValueChange={(value) => {
                  setFilters((prev) => ({
                    ...prev,
                    queue: value as RecommendationQueueFilter,
                  }));
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter antrean" className="h-10 text-[13px]">
                  <SelectValue placeholder="Antrean: Semua" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Antrean: Semua</SelectItem>
                  <SelectItem value="needs_review">Perlu ditinjau ulang</SelectItem>
                  <SelectItem value="proposed">Perlu disetujui</SelectItem>
                  <SelectItem value="pending_proposal">Usulan disiapkan</SelectItem>
                  <SelectItem value="approved">Disetujui</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-bold text-muted-foreground">
                Kategori
              </span>
              <Select
                value={filters.category}
                onValueChange={(value) => {
                  setFilters((prev) => ({
                    ...prev,
                    category: value as PicQueueFilters["category"],
                  }));
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter kategori" className="h-10 text-[13px]">
                  <SelectValue placeholder="Kategori: Semua" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Kategori: Semua</SelectItem>
                  <SelectItem value="VAR">Gunung Api (VAR)</SelectItem>
                  <SelectItem value="VEN">Letusan (VEN)</SelectItem>
                  <SelectItem value="GERAKAN_TANAH">Gerakan Tanah</SelectItem>
                  <SelectItem value="GEMPA_BUMI">Gempa Bumi</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-bold text-muted-foreground">
                Prioritas penanganan (internal)
              </span>
              <Select
                value={filters.priority}
                onValueChange={(value) => {
                  setFilters((prev) => ({
                    ...prev,
                    priority: value as PicQueueFilters["priority"],
                  }));
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter prioritas" className="h-10 text-[13px]">
                  <SelectValue placeholder="Prioritas: Semua" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Prioritas: Semua</SelectItem>
                  <SelectItem value="Kritis,Tinggi">Kritis & Tinggi</SelectItem>
                  <SelectItem value="Kritis">Kritis</SelectItem>
                  <SelectItem value="Tinggi">Tinggi</SelectItem>
                  <SelectItem value="Sedang">Sedang</SelectItem>
                  <SelectItem value="Rendah">Rendah</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-bold text-muted-foreground">
                PIC utama
              </span>
              <Select
                value={filters.agency}
                onValueChange={(value) => {
                  setFilters((prev) => ({ ...prev, agency: value }));
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter PIC utama" className="h-10 text-[13px]">
                  <SelectValue placeholder="PIC utama: Semua" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">PIC utama: Semua</SelectItem>
                  {agencies.map((ag) => (
                    <SelectItem key={ag.id} value={ag.id}>
                      {ag.name}
                      {!ag.active ? " (nonaktif)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Cari gunung api, lokasi, atau isi rekomendasi"
                placeholder="Cari gunung api, lokasi, atau isi rekomendasi…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="h-10 rounded-full pl-10 pr-9 text-[13px]"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Kosongkan pencarian"
                  onClick={() => setSearchInput("")}
                  className="absolute right-2.5 top-1/2 inline-flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-foreground">
                <Switch
                  checked={filters.archived}
                  onCheckedChange={(checked) => {
                    setFilters((prev) => ({ ...prev, archived: checked }));
                    setPage(1);
                  }}
                />
                <span>Tampilkan arsip</span>
              </label>

              {isFilterActive && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 px-3 text-xs text-primary"
                  onClick={resetAllFilters}
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  <span>Hapus filter</span>
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 4. Bar Seleksi Massal */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-border bg-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-foreground">
            <CheckSquare className="size-4 text-primary" aria-hidden="true" />
            <span>{selectedCount} dipilih</span>
          </span>

          {selectedCount > 0 && (
            <button
              type="button"
              onClick={clearAllSelection}
              className="cursor-pointer text-xs font-bold text-primary hover:underline"
            >
              Bersihkan
            </button>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 px-3.5 text-xs"
              disabled={
                filters.archived || selectedCount === 0 || tooManyForProposal
              }
              onClick={handleOpenReproposeClick}
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              <span>Minta usulan ulang</span>
            </Button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              className="h-9 px-3.5 text-xs"
              disabled={
                filters.archived || approvableSelectedItems.length === 0
              }
              onClick={() => setApproveDialogOpen(true)}
            >
              <ClipboardCheck className="size-3.5" aria-hidden="true" />
              <span>Setujui yang dipilih</span>
            </Button>
          </div>

          {tooManyForProposal && (
            <span className="text-xs font-bold text-destructive">
              Pilih maksimal {MAX_PROPOSAL_BATCH} item sekaligus untuk usulan ulang.
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden items-center gap-1.5 text-[11px] font-semibold text-muted-foreground md:inline-flex">
            {refreshing ? (
              <>
                <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                <span>Memperbarui…</span>
              </>
            ) : (
              <span>
                Auto-refresh 60 dtk
                {lastFetchedAt
                  ? ` · ${formatDateTimeWibId(lastFetchedAt, "WIB")}`
                  : ""}
              </span>
            )}
          </span>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 px-3 text-xs"
            onClick={() => {
              void loadQueueData({ preserveChecked: true, silent: true });
              void loadAuxData();
            }}
            disabled={refreshing}
          >
            <RefreshCw
              className={cn("size-3.5", refreshing && "animate-spin")}
              aria-hidden="true"
            />
            <span>Muat ulang</span>
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-9 px-3.5 text-xs"
            onClick={() =>
              onOpenExport?.(
                Array.from(selectedIds),
                filters,
              )
            }
          >
            <Download className="size-3.5" aria-hidden="true" />
            <span>Ekspor & Bagikan</span>
          </Button>
        </div>
      </div>

      {/* Pesan error jaringan/server (tetap mempertahankan data lama bila ada) */}
      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs font-bold text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="h-8 px-3 text-xs"
            onClick={() => void loadQueueData({ preserveChecked: true })}
          >
            Coba lagi
          </Button>
        </div>
      )}

      {/* 5. Daftar Kartu Rekomendasi */}
      {loading && items.length === 0 ? (
        <div className="space-y-3" aria-busy="true" aria-label="Memuat daftar rekomendasi">
          {[1, 2, 3, 4].map((skeleton) => (
            <div
              key={skeleton}
              className="h-36 animate-pulse rounded-[16px] border border-border bg-card p-5"
            >
              <div className="h-4 w-1/3 rounded-full bg-muted" />
              <div className="mt-3 h-3 w-1/2 rounded-full bg-muted" />
              <div className="mt-4 h-3 w-4/5 rounded-full bg-muted" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <Card className="border-border">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <p className="text-sm font-bold text-muted-foreground">
              {isFilterActive
                ? "Tidak ada rekomendasi yang cocok dengan filter ini."
                : "Belum ada rekomendasi aktif saat ini."}
            </p>
            {isFilterActive && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={resetAllFilters}
              >
                Hapus filter
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const isChecked = selectedIds.has(item.id);
            const isPendingProposal = item.pending_in_queue || !item.assignment;
            const volcanoLevel =
              item.category === "VAR" || item.category === "VEN"
                ? extractVolcanoLevelFromStatus(item.official_status)
                : null;
            const effPriority = item.assignment?.priority ?? item.priority;
            const priorityMeta = PRIORITY_TAG_META[effPriority];
            const assignmentStatusLabel = formatAssignmentStatusText(item);
            const supportCount = item.assignment?.support_agency_names.length ?? 0;

            const isOpenedDetail = selectedRecommendationId === item.id;

            return (
              <article
                key={item.id}
                data-recommendation-id={item.id}
                data-active-detail={isOpenedDetail ? "true" : undefined}
                className={cn(
                  "rounded-[16px] border bg-card p-4 transition-colors sm:p-5",
                  isOpenedDetail
                    ? "border-primary bg-primary/5 ring-2 ring-primary/30"
                    : isChecked
                      ? "border-primary bg-secondary/25 ring-2 ring-primary/20"
                      : "border-border hover:border-primary/50",
                )}
              >
                <div className="flex items-start gap-3.5">
                  {item.is_current && (
                    <div className="pt-0.5">
                      <Checkbox
                        checked={isChecked}
                        onCheckedChange={() => toggleCardSelection(item.id)}
                        aria-label={`Pilih ${item.title}`}
                      />
                    </div>
                  )}

                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectRecommendation?.(item.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectRecommendation?.(item.id);
                      }
                    }}
                    className="min-w-0 flex-1 cursor-pointer space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:rounded-lg"
                  >
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 space-y-1 break-words">
                        <h3 className="text-base font-extrabold leading-snug text-foreground">
                          {item.title}
                          {item.volcano_code &&
                          !item.title.includes(`(${item.volcano_code})`)
                            ? ` (${item.volcano_code})`
                            : ""}
                        </h3>
                        {item.location && (
                          <span className="text-xs font-semibold text-muted-foreground">
                            {item.location}
                            {item.province && !item.location.includes(item.province)
                              ? `, ${item.province}`
                              : ""}
                          </span>
                        )}
                        {!item.is_current && (
                          <Badge variant="outline" className="bg-muted text-muted-foreground">
                            Arsip
                          </Badge>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1.5 ml-auto shrink-0 rounded-full border-[1.5px] border-tint-blue bg-card px-2.5 py-0.5 text-[11px] font-bold text-foreground">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "inline-block size-2 rounded-full",
                            priorityMeta.dotClass,
                          )}
                        />
                        <span><span className="sr-only">Prioritas internal </span>{priorityMeta.label}</span>
                      </span>
                    </div>

                    {/* Status Resmi (badge level hanya untuk gunung api resmi) */}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {item.category === "VAR" && volcanoLevel !== null ? (
                        <>
                          <VolcanoLevelBadge
                            level={volcanoLevel}
                            label={item.official_status}
                          />
                          {item.official_status_since && (
                            <span className="font-semibold text-muted-foreground">
                              sejak {item.official_status_since}
                            </span>
                          )}
                        </>
                      ) : item.category === "VEN" && volcanoLevel !== null ? (
                        <>
                          <VolcanoLevelBadge
                            level={volcanoLevel}
                            label={item.official_status}
                          />
                          <span className="font-semibold text-muted-foreground">
                            Letusan {formatDateTimeWibId(item.published_at, item.published_tz)}
                          </span>
                        </>
                      ) : item.category === "GEMPA_BUMI" ? (
                        <span className="font-bold text-foreground">
                          {formatEarthquakeStatusText(item)}
                        </span>
                      ) : (
                        <span className="font-bold text-foreground">
                          {item.official_status}
                        </span>
                      )}
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 font-bold",
                          isPendingProposal
                            ? "text-primary"
                            : item.assignment?.status === "needs_review"
                              ? "text-alert-foreground bg-alert-soft rounded-full px-2.5 py-0.5"
                              : item.assignment?.status === "approved"
                                ? "text-safe"
                                : "text-foreground",
                        )}
                      >
                        {isPendingProposal && (
                          <Loader2
                            className="size-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        )}
                        <span>{assignmentStatusLabel}</span>
                      </span>
                    </div>

                    {/* Kategori & Waktu Terbit */}
                    <p className="text-xs font-medium text-muted-foreground">
                      {formatCategoryLabel(item.category)} ·{" "}
                      {formatDateTimeWibId(item.published_at, item.published_tz)}
                    </p>

                    {/* Cuplikan rekomendasi maksimal 2 baris (teks aman, tanpa HTML mentah) */}
                    {item.recommendation_snippet && (
                      <p className="line-clamp-2 text-[13px] font-medium leading-relaxed text-muted-foreground">
                        {item.recommendation_snippet}
                      </p>
                    )}

                    {/* Baris PIC utama (disembunyikan saat usulan sedang disiapkan) */}
                    {!isPendingProposal && item.assignment && (
                      <p className="text-xs font-bold text-foreground">
                        PIC utama: {item.assignment.primary_agency_name}
                        {supportCount > 0 ? ` + ${supportCount} pendukung` : ""}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {!isPendingProposal && item.assignment && (
                        <span className="font-medium text-muted-foreground">
                          {formatAssignmentOriginText(item.assignment.origin, item.assignment.model, null)}
                        </span>
                      )}
                      <span className="ml-auto inline-flex items-center gap-1 font-bold text-primary">
                        Lihat detail <ChevronRight className="size-4" aria-hidden="true" />
                      </span>
                    </div>
                    {/* Baris sumber per blok data */}
                    <p className="text-[11px] font-medium text-muted-foreground/85">
                      Sumber: MAGMA Indonesia, PVMBG · diperbarui{" "}
                      {formatDateTimeWibId(item.fetched_at, "WIB")}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Paginasi */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-3 rounded-[20px] border border-border bg-card px-4 py-3 text-xs">
          <span className="font-semibold text-muted-foreground">
            Halaman {page} dari {totalPages} ({total} rekomendasi)
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-3 text-xs"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Sebelumnya
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-3 text-xs"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Berikutnya
            </Button>
          </div>
        </div>
      )}

      {/* Dialog Konfirmasi Persetujuan Massal */}
      <Dialog open={approveDialogOpen} onOpenChange={setApproveDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Setujui {approvableSelectedItems.length} usulan?
            </DialogTitle>
            <DialogDescription>
              Anda akan menyetujui {approvableSelectedItems.length} usulan
              tanpa membuka detailnya. Lanjutkan?
            </DialogDescription>
          </DialogHeader>

          {selectedCount > approvableSelectedItems.length && (
            <p className="rounded-2xl bg-muted px-3.5 py-2.5 text-xs font-semibold text-muted-foreground">
              {selectedCount - approvableSelectedItems.length} item terpilih
              lainnya tidak berstatus Perlu disetujui dan akan dilewati.
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={approvingBulk}
              onClick={() => setApproveDialogOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={approvingBulk}
              onClick={() => void handleConfirmApproveBulk()}
            >
              {approvingBulk ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>Menyetujui…</span>
                </>
              ) : (
                <span>Setujui</span>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Minta Usulan Ulang (fallback ringkas sampai modal S-04 PIC-06 terpasang) */}
      <Dialog open={reproposeDialogOpen} onOpenChange={setReproposeDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Minta Usulan Ulang</DialogTitle>
            <DialogDescription>
              {selectedCount} rekomendasi dipilih.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs">
            {approvedSelectedCount > 0 && (
              <div className="space-y-2 rounded-2xl border border-warning/60 bg-warning-soft p-3.5">
                <p className="font-bold text-foreground">
                  {approvedSelectedCount} item sudah disetujui. Usulan ulang
                  akan mengubah statusnya menjadi &lsquo;Perlu disetujui&rsquo;.
                </p>
                <div className="space-y-1.5">
                  <label className="flex cursor-pointer items-center gap-2 font-semibold">
                    <input
                      type="radio"
                      name="repropose-approved-mode"
                      checked={!includeApprovedInRepropose}
                      onChange={() => setIncludeApprovedInRepropose(false)}
                    />
                    <span>Lewati yang sudah disetujui</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 font-semibold">
                    <input
                      type="radio"
                      name="repropose-approved-mode"
                      checked={includeApprovedInRepropose}
                      onChange={() => setIncludeApprovedInRepropose(true)}
                    />
                    <span>Sertakan juga</span>
                  </label>
                </div>
              </div>
            )}

            <p className="font-medium text-muted-foreground">
              {systemStatus?.llm.available
                ? `Usulan dibuat dengan: AI (${systemStatus.llm.provider}${systemStatus.llm.model ? `, ${systemStatus.llm.model}` : ""}). Kalau AI gagal, sistem memakai aturan lokal.`
                : "Usulan dibuat dengan aturan lokal sesuai kata kunci mandat dan beban instansi."}
            </p>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={requestingProposals}
              onClick={() => setReproposeDialogOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={requestingProposals}
              onClick={() => void handleConfirmRepropose()}
            >
              {requestingProposals ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>Mengirim…</span>
                </>
              ) : (
                <span>Minta Usulan</span>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
