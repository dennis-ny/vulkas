import type { SourcesMetadata } from "@vulkas/shared";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  ExternalLink,
  History,
  Info,
  Loader2,
  RefreshCw,
  Sparkles,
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
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  toast,
} from "@/components/ui";
import {
  approveOperatorAssignment,
  buildSingleItemShareText,
  extractSnapshotComparison,
  extractVolcanoLevelFromStatus,
  fetchOperatorRecommendationDetail,
  formatAssignmentOriginText,
  formatAssignmentStatusText,
  formatAuditActionLabel,
  formatCategoryLabel,
  formatDateTimeWibId,
  formatEarthquakeStatusText,
  type PicRecommendationDetailResponse,
  PRIORITY_TAG_META,
  sanitizeExternalHttpUrl,
  taskLabels,
} from "@/lib/operator-pic";
import { cn } from "@/lib/utils";
import { OperatorPicEditAssignmentForm } from "./OperatorPicEditAssignmentForm";
import { OperatorPicReproposeModal } from "./OperatorPicReproposeModal";

const HISTORY_PREVIEW_SIZE = 2;

export interface OperatorPicDetailViewProps {
  recommendationId: string;
  onBack: () => void;
  onUnauthorized: () => void;
  onSourcesChange?: (sources: SourcesMetadata) => void;
  /** Hook ke S-05 Ubah Penugasan (diimplementasikan penuh pada PIC-06). */
  onEditAssignment?: (detail: PicRecommendationDetailResponse) => void;
}

/**
 * Layar S-03: Detail Rekomendasi & Penugasan (2 kolom di desktop, Bagian A selalu di atas di mobile).
 * - Kolom kiri (~55%): Data resmi utuh (anti-XSS, tanpa pemotongan kalimat).
 * - Kolom kanan (~45%): Penugasan PIC, kapasitas, tindak lanjut per poin & tambahan, riwayat, & aksi.
 */
export function OperatorPicDetailView({
  recommendationId,
  onBack,
  onUnauthorized,
  onSourcesChange,
  onEditAssignment,
}: OperatorPicDetailViewProps) {
  const [detail, setDetail] = useState<PicRecommendationDetailResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [showSnapshotCompare, setShowSnapshotCompare] = useState(false);

  const [moreOpen, setMoreOpen] = useState(false);
  const [approving, setApproving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [reproposeDialogOpen, setReproposeDialogOpen] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    const res = await fetchOperatorRecommendationDetail(recommendationId);
    if (!res.ok) {
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      setErrorMessage(res.message);
      setLoading(false);
      return;
    }

    setDetail(res.data);
    setConflictMessage(null);
    onSourcesChange?.(res.data.sources);
    setLoading(false);
  }, [recommendationId, onUnauthorized, onSourcesChange]);

  useEffect(() => {
    setIsEditing(false);
    setHistoryExpanded(false);
    setMoreOpen(false);
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (!isEditing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsEditing(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isEditing]);

  async function handleApprove() {
    if (!detail?.assignment || approving) return;
    setApproving(true);
    setConflictMessage(null);

    const res = await approveOperatorAssignment(
      detail.recommendation.id,
      detail.assignment.version,
    );
    setApproving(false);

    if (!res.ok) {
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (res.status === 409) {
        setConflictMessage(res.message);
        toast.error(res.message);
        return;
      }
      toast.error(res.message);
      return;
    }

    toast.success("Penugasan disetujui.");
    await loadDetail();
  }

  async function handleCopySummary() {
    if (!detail) return;
    const text = buildSingleItemShareText(detail);
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedSummary(true);
        toast.success("Ringkasan disalin untuk WhatsApp.");
        setTimeout(() => setCopiedSummary(false), 2500);
        return;
      } catch {
        // Fallback ke pesan manual di bawah jika clipboard diblokir
      }
    }
    toast.error("Tidak dapat menyalin otomatis ke clipboard browser.");
  }

  if (loading) {
    return (
      <div className="space-y-4" data-screen="S-03">
        <Button type="button" variant="outline" size="sm" onClick={onBack}>
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Kembali ke daftar</span>
        </Button>
        <Card className="border-border">
          <CardContent className="flex items-center gap-2.5 py-10 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            <span>Memuat detail rekomendasi dan penugasan PIC…</span>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (errorMessage || !detail) {
    return (
      <div className="space-y-4" data-screen="S-03">
        <Button type="button" variant="outline" size="sm" onClick={onBack}>
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Kembali ke daftar</span>
        </Button>
        <Card className="border-destructive/35 bg-destructive/5">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-6">
            <div className="space-y-1">
              <p className="text-sm font-bold text-foreground">
                Gagal memuat detail rekomendasi
              </p>
              <p className="text-xs text-muted-foreground">
                {errorMessage ?? "Data rekomendasi tidak ditemukan."}
              </p>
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
          </CardContent>
        </Card>
      </div>
    );
  }

  const { recommendation: rec, assignment, primary_workload, history, sources } =
    detail;
  const visibleHistory = historyExpanded ? history : history.slice(0, HISTORY_PREVIEW_SIZE);
  const volcanoLevel =
    rec.category === "VAR" || rec.category === "VEN"
      ? extractVolcanoLevelFromStatus(rec.official_status)
      : null;
  const eqStatusText =
    rec.category === "GEMPA_BUMI"
      ? formatEarthquakeStatusText(rec)
      : null;
  const magmaUrl = sanitizeExternalHttpUrl(rec.source_url);
  const snapshotComparison =
    assignment?.status === "needs_review"
      ? extractSnapshotComparison(assignment)
      : null;
  const isArchived = !rec.is_current;
  const canApprove =
    !isArchived &&
    assignment !== null &&
    (assignment.status === "proposed" || assignment.status === "needs_review");
  const canModify = !isArchived;

  return (
    <div className="space-y-4" data-screen="S-03">
      {/* Bar atas: kembali & refresh */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onBack}>
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Kembali ke daftar</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => void loadDetail()}
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          <span>Muat ulang</span>
        </Button>
      </div>

      {/* Konflik versi saat approve */}
      {conflictMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-foreground"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle
              className="size-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <span>{conflictMessage}</span>
          </div>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => void loadDetail()}
          >
            Muat ulang perubahan
          </Button>
        </div>
      )}

      {/* Grid 2 Kolom: Bagian A (Kiri ~55%) selalu di atas pada mobile */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,55%)_minmax(0,45%)]">
        {/* KOLOM KIRI — Data Resmi Utuh */}
        <Card className="border-border" data-section="official-data">
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="outline" className="text-[11px]">
                Data Resmi
              </Badge>
              <span className="text-xs font-semibold text-muted-foreground">
                {formatCategoryLabel(rec.category)}
              </span>
            </div>

            <div className="space-y-1">
              <CardTitle className="text-xl font-extrabold tracking-tight text-foreground">
                {rec.title}
              </CardTitle>
              <p className="text-sm font-medium text-muted-foreground">
                {rec.province ? `${rec.location}, ${rec.province}` : rec.location}
              </p>
            </div>

            {/* Badge Status Resmi + Tanggal Berlaku */}
            <div className="flex flex-wrap items-center gap-2.5">
              {volcanoLevel ? (
                <VolcanoLevelBadge level={volcanoLevel} />
              ) : (
                <Badge variant="secondary" className="text-xs font-bold">
                  {eqStatusText ?? rec.official_status}
                </Badge>
              )}
              {rec.official_status_since && (
                <span className="text-xs font-medium text-muted-foreground">
                  berlaku sejak {rec.official_status_since}
                </span>
              )}
            </div>

            {/* Waktu Terbit & Pelapor */}
            <p className="text-xs font-medium text-muted-foreground">
              Terbit {formatDateTimeWibId(rec.published_at)}
              {rec.reporter ? ` · ${rec.reporter}` : ""}
            </p>
          </CardHeader>

          <CardContent className="space-y-5">
            {/* Teks Rekomendasi Utuh (dirender sebagai teks React aman, tanpa innerHTML / pemotongan) */}
            <div className="space-y-3 rounded-[20px] border border-border bg-muted/35 p-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                Rekomendasi (teks asli)
              </h3>

              {rec.recommendation_points.length > 0 ? (
                <ol className="space-y-3 text-sm leading-relaxed text-foreground">
                  {rec.recommendation_points.map((pointText, idx) => (
                    <li
                      key={`${idx}-${pointText.slice(0, 24)}`}
                      className="flex items-start gap-2.5"
                    >
                      <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-white">
                        {idx + 1}
                      </span>
                      <span className="whitespace-pre-line break-words">
                        {pointText}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="whitespace-pre-line break-words text-sm leading-relaxed text-foreground">
                  {rec.recommendation_text}
                </p>
              )}
            </div>

            {/* Tautan ke MAGMA Indonesia */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              {magmaUrl ? (
                <a
                  href={magmaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
                >
                  <span>Lihat di MAGMA Indonesia</span>
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              ) : (
                <span className="text-xs text-muted-foreground">
                  Tautan MAGMA tidak tersedia
                </span>
              )}

              <p className="text-[11px] font-medium text-muted-foreground">
                Sumber: {sources.provider} · diperbarui{" "}
                {formatDateTimeWibId(sources.updated_at)}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* KOLOM KANAN — Penugasan PIC atau Form Ubah Penugasan (S-05) */}
        {isEditing && assignment ? (
          <OperatorPicEditAssignmentForm
            detail={detail}
            onCancel={() => setIsEditing(false)}
            onSaved={(msg) => {
              setIsEditing(false);
              toast.success(msg);
              void loadDetail();
            }}
            onReloadDetail={() => {
              setIsEditing(false);
              void loadDetail();
            }}
            onUnauthorized={onUnauthorized}
          />
        ) : (
          <Card className="border-border" data-section="assignment-detail">
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-lg font-extrabold text-foreground">
                Penugasan
              </CardTitle>
              {rec.pending_in_queue && (
                <Badge variant="outline" className="border-warning/60 bg-warning-soft text-[11px] text-foreground">
                  Usulan sedang disiapkan…
                </Badge>
              )}
            </div>

            {/* Banner arsip */}
            {isArchived && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-2xl border border-border bg-muted/60 px-3.5 py-2.5 text-xs font-semibold text-muted-foreground"
              >
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  Rekomendasi arsip — hanya dapat dibaca (aksi persetujuan dan
                  perubahan dinonaktifkan).
                </span>
              </div>
            )}

            {/* Banner Perlu Ditinjau Ulang + Pembanding Teks Lama vs Baru */}
            {assignment?.status === "needs_review" && (
              <div
                role="status"
                className="space-y-2.5 rounded-2xl border border-warning/60 bg-warning-soft px-3.5 py-3 text-xs text-foreground"
              >
                <div className="flex items-start gap-2 font-semibold">
                  <AlertTriangle
                    className="mt-0.5 size-4 shrink-0 text-warning-foreground"
                    aria-hidden="true"
                  />
                  <span>
                    Rekomendasi resmi berubah pada{" "}
                    {formatDateTimeWibId(rec.fetched_at)}. Periksa apakah
                    penugasan masih sesuai.
                  </span>
                </div>

                {snapshotComparison && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        setShowSnapshotCompare((prev) => !prev)
                      }
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-card px-3 py-1 text-[11px] font-bold text-foreground shadow-sm hover:bg-muted"
                    >
                      <span>
                        {showSnapshotCompare
                          ? "Sembunyikan pembanding teks lama vs baru"
                          : "Bandingkan teks lama vs baru"}
                      </span>
                      {showSnapshotCompare ? (
                        <ChevronUp className="size-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="size-3.5" aria-hidden="true" />
                      )}
                    </button>

                    {showSnapshotCompare && (
                      <div
                        data-testid="snapshot-comparison"
                        className="grid grid-cols-1 gap-2.5 rounded-xl border border-border bg-card p-3 text-xs"
                      >
                        <div className="space-y-1">
                          <p className="font-bold text-muted-foreground">
                            Teks saat disetujui
                            {snapshotComparison.approvedAtText
                              ? ` (${snapshotComparison.approvedAtText})`
                              : ""}
                            :
                          </p>
                          {snapshotComparison.oldPoints.length > 0 ? (
                            <ol className="list-decimal space-y-1 pl-4 text-muted-foreground">
                              {snapshotComparison.oldPoints.map((pt, i) => (
                                <li
                                  key={`old-${i}`}
                                  className="whitespace-pre-line break-words"
                                >
                                  {pt}
                                </li>
                              ))}
                            </ol>
                          ) : (
                            <p className="whitespace-pre-line break-words text-muted-foreground">
                              {snapshotComparison.oldText ?? "-"}
                            </p>
                          )}
                        </div>

                        <div className="space-y-1 border-t border-border pt-2">
                          <p className="font-bold text-foreground">
                            Teks resmi terbaru:
                          </p>
                          {rec.recommendation_points.length > 0 ? (
                            <ol className="list-decimal space-y-1 pl-4 text-foreground">
                              {rec.recommendation_points.map((pt, i) => (
                                <li
                                  key={`new-${i}`}
                                  className="whitespace-pre-line break-words"
                                >
                                  {pt}
                                </li>
                              ))}
                            </ol>
                          ) : (
                            <p className="whitespace-pre-line break-words text-foreground">
                              {rec.recommendation_text}
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </CardHeader>

          <CardContent className="space-y-5">
            {!assignment ? (
              <div className="space-y-3 rounded-2xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
                <p>
                  Belum ada usulan penugasan PIC untuk rekomendasi ini. Anda
                  dapat meminta sistem membuat usulan atau mengisi penugasan
                  secara manual.
                </p>
              </div>
            ) : (
              <>
                {/* 1. Status Penugasan & Asal Usulan */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-muted/30 px-3.5 py-2.5">
                  <span
                    className={cn(
                      "text-xs font-extrabold",
                      assignment.status === "approved"
                        ? "text-safe"
                        : assignment.status === "needs_review"
                          ? "text-warning-foreground"
                          : "text-primary",
                    )}
                  >
                    {formatAssignmentStatusText({
                      pending_in_queue: rec.pending_in_queue,
                      assignment,
                    })}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground">
                    {formatAssignmentOriginText(
                      assignment.origin,
                      assignment.model,
                      assignment.updated_at,
                    )}
                  </span>
                </div>

                {/* 2. Prioritas Internal & SLA */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-bold text-foreground">
                    <span
                      className={cn(
                        "size-2 rounded-full",
                        PRIORITY_TAG_META[assignment.priority].dotClass,
                      )}
                      aria-hidden="true"
                    />
                    <span>{PRIORITY_TAG_META[assignment.priority].label}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    (internal)
                  </span>
                  <span className="text-xs font-semibold text-foreground">
                    · Target waktu (SLA): {assignment.sla_target}
                  </span>
                </div>

                {/* 3. PIC Utama & Indikator Kapasitas */}
                <div className="space-y-2 rounded-2xl border border-border bg-card p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    PIC Utama
                  </p>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-base font-extrabold text-foreground">
                      {assignment.primary_agency?.name ?? "Belum ditetapkan"}
                      {assignment.primary_agency &&
                        !assignment.primary_agency.active && (
                          <span className="ml-1.5 text-xs font-semibold text-destructive">
                            (nonaktif)
                          </span>
                        )}
                    </p>
                    {primary_workload && (
                      <span
                        className={cn(
                          "text-xs font-bold",
                          primary_workload.over_capacity
                            ? "text-destructive"
                            : "text-muted-foreground",
                        )}
                      >
                        Beban: {primary_workload.active_count} /{" "}
                        {primary_workload.max_capacity} tugas aktif
                      </span>
                    )}
                  </div>
                  {assignment.primary_agency?.role && (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {assignment.primary_agency.role}
                    </p>
                  )}
                  {primary_workload?.over_capacity && (
                    <p
                      role="status"
                      className="rounded-xl bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive"
                    >
                      ⚠ {primary_workload.name} sudah menangani{" "}
                      {primary_workload.active_count} dari{" "}
                      {primary_workload.max_capacity} tugas aktif.
                    </p>
                  )}
                </div>

                {/* 4. Instansi Pendukung */}
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Instansi Pendukung
                  </p>
                  {assignment.support_agencies.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {assignment.support_agencies.map((ag) => (
                        <Badge
                          key={ag.id}
                          variant={ag.active ? "secondary" : "outline"}
                          className="text-xs font-semibold"
                        >
                          {ag.name}
                          {!ag.active ? " (nonaktif)" : ""}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Tidak ada instansi pendukung.
                    </p>
                  )}
                </div>

                {/* 5. Tindak Lanjut Per Poin Rekomendasi */}
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Tindak lanjut per poin rekomendasi
                  </p>
                  {assignment.point_owners_resolved.length > 0 ? (
                    <div className="space-y-2">
                      {assignment.point_owners_resolved.map((pt) => (
                        <div
                          key={`po-${pt.index}`}
                          className="rounded-2xl border border-border bg-muted/25 p-3 text-xs"
                        >
                          <div className="mb-1.5 flex flex-wrap items-center gap-2">
                            <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-white">
                              {pt.index}
                            </span>
                            <Badge
                              variant={pt.agency_name ? "default" : "outline"}
                              className="text-[11px] font-bold"
                            >
                              {pt.agency_name ?? "Belum ada instansi"}
                            </Badge>
                          </div>
                          <p className="whitespace-pre-line break-words leading-relaxed text-foreground">
                            {pt.text}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Belum ada pemetaan poin rekomendasi.
                    </p>
                  )}
                </div>

                {/* 6. Tindak Lanjut Tambahan */}
                {assignment.extra_actions.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Tindak lanjut tambahan
                    </p>
                    <div className="space-y-2">
                      {assignment.extra_actions.map((ex, idx) => (
                        <div
                          key={`ex-${idx}-${ex.agency_id}`}
                          className="rounded-2xl border border-border bg-muted/25 p-3 text-xs"
                        >
                          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                            <Badge variant="secondary" className="text-[11px]">
                              {ex.agency_name ?? "Instansi"}
                            </Badge>
                            {ex.added_by && (
                              <span className="text-[11px] text-muted-foreground">
                                ditambahkan {ex.added_by}
                              </span>
                            )}
                          </div>
                          <p className="whitespace-pre-line break-words text-foreground">
                            {ex.text}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 7. Alasan Usulan & Catatan */}
                {assignment.reason && (
                  <div className="space-y-1 rounded-2xl border border-border bg-muted/20 p-3 text-xs">
                    <p className="font-bold text-muted-foreground">
                      Alasan usulan
                    </p>
                    <p className="whitespace-pre-line break-words text-muted-foreground">
                      {assignment.reason}
                    </p>
                  </div>
                )}

                {assignment.note && (
                  <div className="space-y-1 rounded-2xl border border-border bg-muted/20 p-3 text-xs">
                    <p className="font-bold text-foreground">Catatan operator</p>
                    <p className="whitespace-pre-line break-words text-foreground">
                      {assignment.note}
                    </p>
                  </div>
                )}
              </>
            )}

            {!!detail.agency_progress?.length && (
              <section className="space-y-3 border-t border-border pt-4">
                <h3 className="text-sm font-bold">Progres instansi</h3>
                {detail.agency_progress.map(item => (
                  <div key={item.id} className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong>{item.name}{!item.active && " (nonaktif)"}</strong>
                      <Badge variant="outline" className={item.status === "returned" ? "text-destructive" : ""}>
                        {taskLabels[item.status]}
                      </Badge>
                    </div>
                    {item.note && <p className="break-words">{item.note}</p>}
                    {item.updated_at && <p className="text-muted-foreground">{formatDateTimeWibId(item.updated_at)}</p>}
                  </div>
                ))}
                {detail.agency_progress.some(item => item.status === "returned") && (
                  <p className="text-xs font-semibold">Tinjau alasan pengembalian. Ubah penugasan untuk mengirim versi baru ke semua instansi terkait.</p>
                )}
              </section>
            )}

            {/* 8. Riwayat Audit */}
            {history.length > 0 && (
              <div className="space-y-2 border-t border-border pt-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    <History className="size-3.5" aria-hidden="true" />
                    Riwayat
                  </p>
                  {history.length > HISTORY_PREVIEW_SIZE && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-expanded={historyExpanded}
                      aria-controls="pic-audit-history"
                      className="text-xs text-primary"
                      onClick={() => setHistoryExpanded((open) => !open)}
                    >
                      {historyExpanded ? (
                        <>Ringkas <ChevronUp className="size-4" aria-hidden="true" /></>
                      ) : (
                        <>Lihat {history.length - HISTORY_PREVIEW_SIZE} lainnya <ChevronDown className="size-4" aria-hidden="true" /></>
                      )}
                    </Button>
                  )}
                </div>
                <ol
                  id="pic-audit-history"
                  aria-label="Riwayat penugasan, terbaru dahulu"
                  className="max-h-52 space-y-1.5 overflow-y-auto text-xs leading-relaxed text-muted-foreground"
                >
                  {visibleHistory.map((entry) => (
                    <li key={entry.id} className="break-words">
                      {formatAuditActionLabel(entry)}
                      {entry.action === "agency_task" && typeof entry.detail?.note === "string" && entry.detail.note && <span className="block font-normal">{entry.detail.note}</span>}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {/* Aksi Operator */}
            <div className="sticky bottom-0 z-20 -mx-5 space-y-3 border-t border-border bg-card/95 px-5 py-3 md:static md:mx-0 md:bg-transparent md:px-0 md:py-0 md:pt-4">
              <div className="flex flex-wrap items-center gap-2">
                {canApprove && assignment && (
                  <Dialog key={rec.id}>
                    <DialogTrigger asChild>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        className="min-h-12 w-full md:min-h-9 md:w-auto"
                        disabled={approving}
                      >
                        {approving ? (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Check className="size-3.5" aria-hidden="true" />
                        )}
                        Setujui penugasan
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="max-h-[90dvh] overflow-y-auto break-words">
                      <DialogHeader>
                        <DialogTitle>Setujui penugasan?</DialogTitle>
                        <DialogDescription>
                          Pastikan pembagian tugas sudah sesuai dengan rekomendasi resmi.
                        </DialogDescription>
                      </DialogHeader>
                      <div className="space-y-3 rounded-[24px] bg-muted p-4 text-sm">
                        <p className="font-bold">{rec.title}</p>
                        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                          <dt>PIC utama</dt>
                          <dd className="font-bold">{assignment.primary_agency?.name ?? "Belum ditetapkan"}</dd>
                          <dt>Pendukung</dt>
                          <dd>{assignment.support_agencies.length} instansi</dd>
                          <dt>Prioritas internal</dt>
                          <dd>{PRIORITY_TAG_META[assignment.priority].label}</dd>
                        </dl>
                      </div>
                      <DialogFooter>
                        <DialogClose asChild>
                          <Button variant="outline">Batal</Button>
                        </DialogClose>
                        <DialogClose asChild>
                          <Button variant="primary" onClick={() => void handleApprove()}>
                            Ya, setujui
                          </Button>
                        </DialogClose>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                )}

                {canModify && assignment && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-12 flex-1 md:min-h-9 md:flex-none"
                    onClick={() => {
                      if (onEditAssignment) {
                        onEditAssignment(detail);
                      } else {
                        setIsEditing(true);
                      }
                    }}
                  >
                    <Edit3 className="size-3.5" aria-hidden="true" />
                    <span>Ubah penugasan</span>
                  </Button>
                )}

                {canModify && assignment && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="min-h-12 md:min-h-9"
                    aria-expanded={moreOpen}
                    aria-controls="pic-more-actions"
                    onClick={() => setMoreOpen((open) => !open)}
                  >
                    Lainnya
                    <ChevronDown className={cn("size-4", moreOpen && "rotate-180")} aria-hidden="true" />
                  </Button>
                )}
              </div>
              <div
                id="pic-more-actions"
                className={cn("flex flex-wrap gap-2", canModify && assignment && !moreOpen && "hidden")}
              >
                {canModify && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setReproposeDialogOpen(true)}
                  >
                    <Sparkles className="size-3.5" aria-hidden="true" />
                    <span>Buat ulang usulan</span>
                  </Button>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleCopySummary()}
                >
                  {copiedSummary ? (
                    <Check className="size-3.5 text-safe" aria-hidden="true" />
                  ) : (
                    <Copy className="size-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {copiedSummary ? "Ringkasan disalin" : "Salin ringkasan"}
                  </span>
                </Button>
              </div>

              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Pembagian penanggung jawab ini adalah alat bantu koordinasi,
                bukan perintah resmi dari instansi yang disebut.
              </p>
            </div>
          </CardContent>
        </Card>
        )}
      </div>

      <OperatorPicReproposeModal
        open={reproposeDialogOpen}
        onOpenChange={setReproposeDialogOpen}
        items={[
          {
            id: rec.id,
            title: rec.title,
            status: assignment?.status ?? null,
          },
        ]}
        onUnauthorized={onUnauthorized}
        onSuccess={(queued) => {
          if (queued > 0) {
            void loadDetail();
          }
        }}
      />
    </div>
  );
}
