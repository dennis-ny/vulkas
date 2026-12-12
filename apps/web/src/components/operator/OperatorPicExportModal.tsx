import { Check, Copy, Download, FileJson, Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  Button,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  toast,
} from "@/components/ui";
import { useOperatorMobileViewport } from "./useOperatorMobileViewport";
import {
  buildOperatorExportDownloadUrl,
  type ExportScope,
  fetchOperatorShareText,
  type OperatorExportOptions,
  type OperatorShareTextResponse,
  type PicQueueFilters,
} from "@/lib/operator-pic";

export interface OperatorPicExportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedIds: readonly string[];
  filters: PicQueueFilters;
  onUnauthorized: () => void;
}

/**
 * Layar S-09: Modal Ekspor & Bagikan (Pratinjau WhatsApp, Unduh CSV, Unduh JSON).
 */
export function OperatorPicExportModal({
  open,
  onOpenChange,
  selectedIds,
  filters,
  onUnauthorized,
}: OperatorPicExportModalProps) {
  const [scope, setScope] = useState<ExportScope>(
    selectedIds.length > 0 ? "selected" : "filtered",
  );
  const [includeProposed, setIncludeProposed] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewData, setPreviewData] =
    useState<OperatorShareTextResponse | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const isMobile = useOperatorMobileViewport();

  useEffect(() => {
    if (open) {
      setScope(selectedIds.length > 0 ? "selected" : "filtered");
      setIncludeProposed(false);
      setCopied(false);
    }
  }, [open, selectedIds.length]);

  const exportOptions: OperatorExportOptions = {
    scope: selectedIds.length > 0 ? scope : "filtered",
    selectedIds,
    filters,
    includeProposed,
  };

  const loadSharePreview = useCallback(async () => {
    if (!open) return;
    setLoadingPreview(true);
    setPreviewError(null);
    const res = await fetchOperatorShareText({
      scope: selectedIds.length > 0 ? scope : "filtered",
      selectedIds,
      filters,
      includeProposed,
    });
    setLoadingPreview(false);

    if (!res.ok) {
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      setPreviewError(res.message);
      return;
    }
    setPreviewData(res.data);
  }, [open, scope, selectedIds, filters, includeProposed, onUnauthorized]);

  useEffect(() => {
    void loadSharePreview();
  }, [loadSharePreview]);

  async function handleCopyWhatsApp() {
    if (!previewData?.text) return;
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(previewData.text);
        setCopied(true);
        toast.success("Ringkasan WhatsApp disalin.");
        setTimeout(() => setCopied(false), 2500);
        return;
      } catch {
        // Fallback di bawah
      }
    }
    toast.error("Tidak dapat menyalin otomatis ke clipboard browser.");
  }

  const csvUrl = buildOperatorExportDownloadUrl("csv", exportOptions);
  const jsonUrl = buildOperatorExportDownloadUrl("json", exportOptions);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className={isMobile ? "max-h-[90dvh]" : "w-full max-w-[480px] overflow-y-auto"}
        data-screen="S-09"
      >
        <SheetHeader>
          <SheetTitle className="text-xl">
            Ekspor &amp; Bagikan Koordinasi PIC
          </SheetTitle>
          <SheetDescription>
            Pilih cakupan data dan status penugasan untuk disalin ke WhatsApp
            atau diunduh sebagai laporan rapat Pusdalops.
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-4 text-xs">
          {/* Pilihan Cakupan & Status */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-2 rounded-2xl border border-border bg-muted/30 p-3">
              <p className="font-bold text-foreground">Cakupan data</p>
              <label className="flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="radio"
                  name="export-scope"
                  checked={scope === "filtered" || selectedIds.length === 0}
                  onChange={() => setScope("filtered")}
                />
                <span>Sesuai filter dasbor saat ini</span>
              </label>
              <label
                className={
                  selectedIds.length === 0
                    ? "flex cursor-not-allowed items-center gap-2 font-medium text-muted-foreground opacity-60"
                    : "flex cursor-pointer items-center gap-2 font-medium"
                }
              >
                <input
                  type="radio"
                  name="export-scope"
                  disabled={selectedIds.length === 0}
                  checked={scope === "selected" && selectedIds.length > 0}
                  onChange={() => setScope("selected")}
                />
                <span>Hanya yang dicentang ({selectedIds.length})</span>
              </label>
            </div>

            <div className="space-y-2 rounded-2xl border border-border bg-muted/30 p-3">
              <p className="font-bold text-foreground">Status yang disertakan</p>
              <label className="flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="radio"
                  name="export-status"
                  checked={!includeProposed}
                  onChange={() => setIncludeProposed(false)}
                />
                <span>Hanya yang disetujui</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="radio"
                  name="export-status"
                  checked={includeProposed}
                  onChange={() => setIncludeProposed(true)}
                />
                <span>Semua, termasuk usulan</span>
              </label>
            </div>
          </div>

          {/* Pratinjau WhatsApp */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-foreground">
                Pratinjau ringkasan WhatsApp
              </span>
              {previewData && (
                <span className="text-[11px] text-muted-foreground">
                  {previewData.count} rekomendasi
                  {previewData.truncated ? " (dibatasi maks. 20 di WA)" : ""}
                </span>
              )}
            </div>

            {loadingPreview ? (
              <div className="flex items-center gap-2 rounded-2xl border border-border bg-muted/30 p-4 text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Menyiapkan pratinjau ringkasan…</span>
              </div>
            ) : previewError ? (
              <div
                role="alert"
                className="rounded-2xl border border-destructive/40 bg-destructive/10 p-3 font-semibold text-destructive"
              >
                {previewError}
              </div>
            ) : (
              <pre className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-2xl border border-border bg-muted/30 p-3.5 font-sans text-xs leading-relaxed text-foreground">
                {previewData?.text || "Tidak ada data sesuai cakupan yang dipilih."}
              </pre>
            )}
          </div>
        </div>

        <SheetFooter className="flex-col gap-2 pt-3">
          <Button
            type="button"
            variant="primary"
            className="min-h-11 w-full"
            disabled={!previewData?.text || loadingPreview}
            onClick={() => void handleCopyWhatsApp()}
          >
            {copied ? (
              <Check className="size-3.5" aria-hidden="true" />
            ) : (
              <Copy className="size-3.5" aria-hidden="true" />
            )}
            <span>
              {copied ? "Ringkasan disalin" : "Salin ringkasan WhatsApp"}
            </span>
          </Button>

          <div className="grid grid-cols-2 gap-2">
            <Button asChild type="button" variant="outline" className="min-h-11">
              <a href={csvUrl} download>
                <Download className="size-3.5" aria-hidden="true" />
                <span>Unduh CSV</span>
              </a>
            </Button>

            <Button asChild type="button" variant="outline" className="min-h-11">
              <a href={jsonUrl} download>
                <FileJson className="size-3.5" aria-hidden="true" />
                <span>Unduh JSON</span>
              </a>
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
