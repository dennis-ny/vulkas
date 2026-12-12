import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  ExternalLink,
  Info,
  Loader2,
  MapPin,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { VolcanoLevelBadge } from "@/components/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import {
  extractPublicVolcanoLevel,
  fetchPublicRecommendationDetail,
  formatPublicCategoryLabel,
  formatPublicDateTimeId,
  formatPublicOfficialStatus,
  PUBLIC_PIC_DISCLAIMER,
  PUBLIC_UNASSIGNED_TEXT,
  PUBLIC_UNDER_REVIEW_TEXT,
  type PublicRecommendationDetailResponse,
  sanitizePublicExternalUrl,
} from "@/lib/public-pic";

export interface PublicRecommendationDetailViewProps {
  recommendationId: string;
  onBack: () => void;
  onSourcesChange?: (sources: {
    updated_at: string;
    mode: "LIVE API" | "SNAPSHOT LOKAL";
  }) => void;
}

/**
 * P-02 Detail Publik Rekomendasi Resmi & Penanggung Jawab Terverifikasi.
 * Menampilkan seluruh butir rekomendasi resmi utuh, daftar lengkap tindak lanjut
 * yang disetujui, tautan ke MAGMA Indonesia, dan kotak disclaimer PIC.
 */
export function PublicRecommendationDetailView({
  recommendationId,
  onBack,
  onSourcesChange,
}: PublicRecommendationDetailViewProps) {
  const [data, setData] =
    useState<PublicRecommendationDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchPublicRecommendationDetail(recommendationId);
      if (!res.ok) {
        setErrorMessage(res.message);
        return;
      }
      setErrorMessage(null);
      setData(res.data);
      onSourcesChange?.({
        updated_at: res.data.sources.updated_at,
        mode: res.data.sources.mode,
      });
    } finally {
      setLoading(false);
    }
  }, [recommendationId, onSourcesChange]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const item = data?.recommendation ?? null;
  const externalUrl = item ? sanitizePublicExternalUrl(item.source_url) : null;
  const volcanoLevel = item
    ? extractPublicVolcanoLevel(item.official_status)
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onBack}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Kembali</span>
        </Button>

        {externalUrl && (
          <a
            href={externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-bold text-primary transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>Lihat di MAGMA Indonesia</span>
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        )}
      </div>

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
            onClick={() => void loadDetail()}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>Coba lagi</span>
          </Button>
        </div>
      )}

      {loading && !item ? (
        <Card className="border-border">
          <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            <span>Memuat detail rekomendasi resmi…</span>
          </CardContent>
        </Card>
      ) : item ? (
        <>
          {/* Data Resmi Utuh */}
          <Card className="border-border">
            <CardHeader className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">
                  {formatPublicCategoryLabel(item.category)}
                </Badge>
                {volcanoLevel && (
                  <VolcanoLevelBadge level={volcanoLevel} compact />
                )}
              </div>

              <div>
                <CardTitle className="text-xl leading-snug text-foreground sm:text-2xl">
                  {item.title}
                </CardTitle>
                <CardDescription className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground sm:text-sm">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {item.location}
                      {item.province ? `, ${item.province}` : ""}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Terbit{" "}
                      {formatPublicDateTimeId(
                        item.published_at,
                        item.published_tz,
                      )}
                      {item.reporter ? ` · ${item.reporter}` : ""}
                    </span>
                  </span>
                </CardDescription>
              </div>

              <div className="rounded-[16px] bg-tint-blue px-4 py-2.5 text-sm font-bold text-foreground">
                {formatPublicOfficialStatus(item)}
              </div>
            </CardHeader>

            <CardContent className="space-y-3 pt-0">
              <h3 className="text-sm font-extrabold text-foreground">
                Rekomendasi Resmi
              </h3>

              {item.recommendation_points.length > 0 ? (
                <ol className="space-y-2.5 pl-5 text-sm leading-relaxed text-foreground list-decimal">
                  {item.recommendation_points.map((point, idx) => (
                    <li key={`${idx}-${point.slice(0, 16)}`}>{point}</li>
                  ))}
                </ol>
              ) : (
                <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">
                  {item.recommendation_text}
                </p>
              )}

              <p className="border-t border-border/70 pt-3 text-xs text-muted-foreground">
                Sumber: MAGMA Indonesia, PVMBG · Diperbarui{" "}
                {formatPublicDateTimeId(
                  data?.sources.updated_at ?? item.fetched_at,
                  "WIB",
                )}{" "}
                · Aplikasi ini bukan kanal peringatan resmi PVMBG.
              </p>
            </CardContent>
          </Card>

          {/* Penanggung Jawab & Tindak Lanjut yang Disetujui */}
          <Card className="border-border">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Building2
                  className="size-5 text-primary"
                  aria-hidden="true"
                />
                <span>Instansi Penanggung Jawab</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 pt-0">
              {item.assignment ? (
                <>
                  {item.assignment.under_review && (
                    <div className="flex items-start gap-2 rounded-[16px] border border-warning/60 bg-warning-soft px-3.5 py-2.5 text-xs font-semibold text-foreground">
                      <Info
                        className="mt-0.5 size-4 shrink-0 text-ink"
                        aria-hidden="true"
                      />
                      <span>{PUBLIC_UNDER_REVIEW_TEXT}</span>
                    </div>
                  )}
                   {!item.assignment.verified && (
                    <div className="flex items-start gap-2 rounded-[16px] border border-warning/60 bg-warning-soft px-3.5 py-2.5 text-xs font-semibold text-foreground">
                      <Info
                        className="mt-0.5 size-4 shrink-0 text-ink"
                        aria-hidden="true"
                      />
                      <span>Usulan otomatis, belum diverifikasi operator</span>
                    </div>
                  )}
                  <div className="rounded-[20px] border border-border bg-muted/40 p-4">
                    <p className="text-xs font-semibold text-muted-foreground">
                      Penanggung jawab utama
                    </p>
                    <p className="mt-1 text-base font-extrabold text-foreground">
                      {item.assignment.primary_agency.name}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {item.assignment.primary_agency.role}
                    </p>

                    {item.assignment.support_agencies.length > 0 && (
                      <div className="mt-3">
                        <p className="mb-1.5 text-xs font-semibold text-muted-foreground">
                          Instansi pendukung
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {item.assignment.support_agencies.map((name) => (
                            <Badge key={name} variant="outline">
                              {name}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {item.assignment.actions.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-sm font-extrabold text-foreground">
                        Tindak Lanjut per Instansi
                      </h3>
                      <ul className="space-y-2">
                        {item.assignment.actions.map((action, idx) => (
                          <li
                            key={`${idx}-${action.slice(0, 16)}`}
                            className="rounded-[16px] border border-border bg-card px-3.5 py-2.5 text-sm leading-relaxed text-foreground"
                          >
                            {action}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-[20px] border border-border bg-muted/40 px-4 py-4 text-sm font-semibold text-muted-foreground">
                  {PUBLIC_UNASSIGNED_TEXT}
                </div>
              )}

              {/* Kotak Disclaimer PIC */}
              <div className="flex items-start gap-2 rounded-[16px] border border-border bg-tint-blue/50 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
                <Info
                  className="mt-0.5 size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <p>
                  {data?.sources.pic_disclaimer ?? PUBLIC_PIC_DISCLAIMER}
                </p>
              </div>
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
