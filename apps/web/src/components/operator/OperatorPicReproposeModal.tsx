import { AlertTriangle, Loader2, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  toast,
} from "@/components/ui";
import {
  type AssignmentStatus,
  requestOperatorProposals,
} from "@/lib/operator-pic";

const MAX_REPROPOSE_ITEMS = 30;

export interface ReproposeTargetItem {
  id: string;
  title: string;
  status: AssignmentStatus | null;
}

export interface OperatorPicReproposeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly ReproposeTargetItem[];
  onUnauthorized: () => void;
  onSuccess: (queued: number, skipped: number) => void;
}

/**
 * Layar S-04: Modal Minta Usulan Ulang (maks. 30 item, opsi lewati/sertakan yang sudah disetujui).
 */
export function OperatorPicReproposeModal({
  open,
  onOpenChange,
  items,
  onUnauthorized,
  onSuccess,
}: OperatorPicReproposeModalProps) {
  const [includeApproved, setIncludeApproved] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const approvedCount = items.filter((i) => i.status === "approved").length;
  const exceedsLimit = items.length > MAX_REPROPOSE_ITEMS;

  useEffect(() => {
    if (open) {
      setIncludeApproved(false);
      setErrorMsg(null);
    }
  }, [open]);

  async function handleSubmit() {
    if (submitting || items.length === 0 || exceedsLimit) return;
    setSubmitting(true);
    setErrorMsg(null);

    const res = await requestOperatorProposals(
      items.map((i) => i.id),
      includeApproved,
    );
    setSubmitting(false);

    if (!res.ok) {
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      setErrorMsg(res.message);
      return;
    }

    onOpenChange(false);
    if (res.data.queued > 0) {
      toast.success(
        `Usulan ulang diminta untuk ${res.data.queued} rekomendasi. Biasanya selesai dalam 1–2 menit.`,
      );
    } else {
      toast.info(
        "Seluruh item terpilih dilewati (tidak masuk antrean usulan ulang).",
      );
    }
    onSuccess(res.data.queued, res.data.skipped);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-screen="S-04">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" aria-hidden="true" />
            <span>Minta Usulan Ulang</span>
          </DialogTitle>
          <DialogDescription>
            Meminta sistem membuat usulan penugasan PIC baru untuk{" "}
            <strong>{items.length} rekomendasi</strong> terpilih.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-xs">
          {exceedsLimit && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 font-semibold text-destructive"
            >
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <span>Pilih maksimal {MAX_REPROPOSE_ITEMS} item sekaligus.</span>
            </div>
          )}

          {approvedCount > 0 && (
            <div className="space-y-2.5 rounded-2xl border border-border bg-muted/35 p-3.5">
              <p className="font-semibold text-foreground">
                {approvedCount} item sudah disetujui. Usulan ulang akan mengubah
                statusnya menjadi &lsquo;Perlu disetujui&rsquo;.
              </p>
              <div className="space-y-2">
                <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
                  <input
                    type="radio"
                    name="repropose-approved-mode"
                    checked={!includeApproved}
                    onChange={() => setIncludeApproved(false)}
                  />
                  <span>Lewati yang sudah disetujui (disarankan)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
                  <input
                    type="radio"
                    name="repropose-approved-mode"
                    checked={includeApproved}
                    onChange={() => setIncludeApproved(true)}
                  />
                  <span>Sertakan juga yang sudah disetujui</span>
                </label>
              </div>
            </div>
          )}

          <p className="text-muted-foreground">
            Pembuat usulan mengikuti pengaturan server (AI atau aturan lokal
            otomatis apabila kuota AI habis).
          </p>

          {errorMsg && (
            <p
              role="alert"
              className="rounded-xl bg-destructive/10 px-3 py-2 font-semibold text-destructive"
            >
              {errorMsg}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={submitting || items.length === 0 || exceedsLimit}
            onClick={() => void handleSubmit()}
          >
            {submitting && (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            )}
            <span>Minta Usulan</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
