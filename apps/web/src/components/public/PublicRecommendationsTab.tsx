import {
  AlertCircle,
  ArrowRight,
  Building2,
  Calendar,
  Info,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { VolcanoLevelBadge } from "@/components/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
} from "@/components/ui";
import {
  extractPublicVolcanoLevel,
  fetchPublicRecommendations,
  formatPublicCategoryLabel,
  formatPublicDateTimeId,
  formatPublicOfficialStatus,
  getPublicRecommendationSnippet,
  PUBLIC_CATEGORY_FILTERS,
  PUBLIC_PIC_DISCLAIMER,
  PUBLIC_UNASSIGNED_TEXT,
  PUBLIC_UNDER_REVIEW_TEXT,
  type PublicCategoryFilterId,
  type PublicRecommendationItem,
  type PublicRecommendationListResponse,
} from "@/lib/public-pic";
import { cn } from "@/lib/utils";
import { PublicRecommendationDetailView } from "./PublicRecommendationDetailView";

export interface PublicRecommendationsTabProps {
  onSourcesChange?: (sources: {
    updated_at: string;
    mode: "LIVE API" | "SNAPSHOT LOKAL";
  }) => void;
}

const SEARCH_DEBOUNCE_MS = 250;

/**
 * P-01 Halaman Publik Rekomendasi Resmi & Penanggung Jawab (tab Rekomendasi Portal Warga).
 * Tidak pernah menampilkan tag prioritas internal, SLA, alasan AI, nama operator,
 * maupun usulan yang belum disetujui.
 */
export function PublicRecommendationsTab({
  onSourcesChange,
}: PublicRecommendationsTabProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<PublicCategoryFilterId>("all");
  const [searchDraft, setSearchDraft] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  const [response, setResponse] =
    useState<PublicRecommendationListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchDraft.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchDraft]);

  const loadRecommendations = useCallback(
    async (isManual = false) => {
      if (isManual) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const res = await fetchPublicRecommendations({
          filter,
          q: searchQuery,
          page,
        });
        if (!res.ok) {
          setErrorMessage(res.message);
          return;
        }
        setErrorMessage(null);
        setResponse(res.data);
        onSourcesChange?.({
          updated_at: res.data.sources.updated_at,
          mode: res.data.sources.mode,
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [filter, searchQuery, page, onSourcesChange],
  );

  useEffect(() => {
    void loadRecommendations(false);
  }, [loadRecommendations]);

  if (selectedId) {
    return (
      <PublicRecommendationDetailView
        recommendationId={selectedId}
        onBack={() => setSelectedId(null)}
        onSourcesChange={onSourcesChange}
      />
    );
  }

  const items: PublicRecommendationItem[] = response?.items ?? [];
  const totalPages = response?.total_pages ?? 1;
  const isStale = Boolean(response?.sources.stale);

  return (
    <div className="space-y-4">
      {/* Header P-01 */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
              Rekomendasi Resmi
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Rekomendasi resmi kebencanaan geologi dan instansi penanggung
              jawab tindak lanjutnya.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadRecommendations(true)}
              disabled={refreshing}
            >
              {refreshing ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="size-3.5" aria-hidden="true" />
              )}
              <span>Segarkan</span>
            </Button>
          </div>
        </div>

        {isStale && response && (
          <div className="inline-flex items-center gap-1.5 rounded-full border border-warning/60 bg-warning-soft px-3 py-1 text-xs font-semibold text-foreground">
            <Info className="size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Data per{" "}
              {formatPublicDateTimeId(response.sources.updated_at, "WIB")}
            </span>
          </div>
        )}
      </div>

      {/* Kotak Cari & Segmented Filter */}
      <div className="space-y-3 rounded-[24px] border border-border bg-card p-3.5 sm:p-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="Cari lokasi, nama gunung, atau isi rekomendasi…"
            aria-label="Cari rekomendasi resmi"
            className="pl-10 pr-9"
          />
          {searchDraft && (
            <button
              type="button"
              onClick={() => setSearchDraft("")}
              aria-label="Hapus pencarian"
              className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Filter kategori kebencanaan"
          className="flex flex-wrap gap-1.5"
        >
          {PUBLIC_CATEGORY_FILTERS.map((cat) => {
            const isActive = filter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => {
                  setFilter(cat.id);
                  setPage(1);
                }}
                className={cn(
                  "cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive
                    ? "bg-ink text-white"
                    : "border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Pesan error jaringan */}
      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[20px] border border-destructive/35 bg-destructive/10 px-4 py-3 text-sm text-foreground"
        >
          <div className="flex items-center gap-2">
            <AlertCircle
              className="size-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadRecommendations(true)}
          >
            Coba lagi
          </Button>
        </div>
      )}

      {/* Daftar / Grid Kartu Rekomendasi */}
      {loading && !response ? (
        <Card className="border-border">
          <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            <span>Memuat rekomendasi resmi…</span>
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <Card className="border-border">
          <CardContent className="space-y-3 py-10 text-center">
            <p className="text-sm font-semibold text-muted-foreground">
              Tidak ada rekomendasi yang sesuai dengan pencarian ini.
            </p>
            {(filter !== "all" || searchQuery) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setFilter("all");
                  setSearchDraft("");
                  setSearchQuery("");
                  setPage(1);
                }}
              >
                Tampilkan semua
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {items.map((item) => {
            const volcanoLevel = extractPublicVolcanoLevel(
              item.official_status,
            );
            const snippet = getPublicRecommendationSnippet(item);
            const firstThreeActions = item.assignment?.actions.slice(0, 3) ?? [];

            return (
              <Card key={item.id} className="flex h-full flex-col border-border">
                <CardHeader className="space-y-2.5 pb-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline">
                      {formatPublicCategoryLabel(item.category)}
                    </Badge>
                    {volcanoLevel && (
                      <VolcanoLevelBadge level={volcanoLevel} compact />
                    )}
                  </div>

                  <div>
                    <CardTitle className="text-base leading-snug text-foreground">
                      {item.title}
                    </CardTitle>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3 shrink-0" aria-hidden="true" />
                        <span>{item.location}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar
                          className="size-3 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          {formatPublicDateTimeId(
                            item.published_at,
                            item.published_tz,
                          )}
                        </span>
                      </span>
                    </p>
                  </div>

                  <p className="rounded-[12px] bg-tint-blue px-3 py-1.5 text-xs font-bold text-foreground">
                    {formatPublicOfficialStatus(item)}
                  </p>
                </CardHeader>

                <CardContent className="flex flex-1 flex-col gap-3 pt-0">
                  <p className="line-clamp-3 text-sm leading-relaxed text-foreground/90">
                    {snippet}
                  </p>

                  {/* Kotak Instansi Penanggung Jawab */}
                  <div className="mt-auto rounded-[18px] border border-border bg-muted/40 p-3 text-xs">
                    {item.assignment ? (
                      <div className="space-y-2">
                                                {item.assignment.under_review && (
                          <div className="flex items-start gap-1.5 rounded-[12px] border border-warning/60 bg-warning-soft px-2.5 py-1.5 font-semibold text-foreground">
                            <Info
                              className="mt-0.5 size-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{PUBLIC_UNDER_REVIEW_TEXT}</span>
                          </div>
                        )}
                        {!item.assignment.verified && (
                          <div className="flex items-start gap-1.5 rounded-[12px] border border-warning/60 bg-warning-soft px-2.5 py-1.5 font-semibold text-foreground">
                            <Info
                              className="mt-0.5 size-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Usulan otomatis, belum diverifikasi operator</span>
                          </div>
                        )}
                        <div className="flex items-start gap-1.5">
                          <Building2
                            className="mt-0.5 size-3.5 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                          <div>
                            <p className="font-semibold text-muted-foreground">
                              Penanggung jawab:
                            </p>
                            <p className="font-bold text-foreground">
                              {item.assignment.primary_agency.name}
                              {item.assignment.support_agencies.length > 0
                                ? ` · ${item.assignment.support_agencies.join(", ")}`
                                : ""}
                            </p>
                          </div>
                        </div>

                        {firstThreeActions.length > 0 && (
                          <ul className="space-y-1 pl-4 text-muted-foreground list-disc">
                            {firstThreeActions.map((act, idx) => (
                              <li key={`${idx}-${act.slice(0, 12)}`}>{act}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ) : (
                      <p className="font-semibold text-muted-foreground">
                        {PUBLIC_UNASSIGNED_TEXT}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedId(item.id)}
                    >
                      <span>Baca selengkapnya</span>
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Paginasi */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Sebelumnya
          </Button>
          <span className="text-xs font-bold text-muted-foreground tabular-nums">
            Halaman {page} dari {totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Berikutnya
          </Button>
        </div>
      )}

      {/* Disclaimer PIC & Tautan Sekunder ke Dasbor Operator */}
      <div className="flex flex-col gap-3 rounded-[20px] border border-border bg-tint-blue/50 px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p className="leading-relaxed">
          {response?.sources.pic_disclaimer ?? PUBLIC_PIC_DISCLAIMER}
        </p>
        <a
          href="/operator/masuk"
          className="shrink-0 font-bold text-primary hover:underline"
        >
          Ke Dasbor Operator →
        </a>
      </div>
    </div>
  );
}
