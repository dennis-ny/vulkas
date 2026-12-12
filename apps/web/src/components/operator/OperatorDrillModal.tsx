import { AlertTriangle, Loader2, Sparkles, Square } from "lucide-react";
import { useEffect, useState } from "react";
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui";
import {
  startOperatorDrill,
  stopOperatorDrill,
  type VolcanoSelectorOption,
} from "@/lib/operator-radar";
import { cn } from "@/lib/utils";

export interface OperatorDrillModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  volcanoes: readonly VolcanoSelectorOption[];
  defaultVolcanoCode: string;
  onDrillStarted: (volcanoCode: string) => void;
  onDrillStopped: (volcanoCode: string) => void;
}

const DURATION_OPTIONS: readonly (5 | 10 | 15)[] = [5, 10, 15];

/**
 * Modal R-03: Kontrol Simulasi Latihan (Drill Level IV) Khusus Admin Pusdalops.
 * Tidak pernah mengubah status resmi gunung api dari MAGMA Indonesia.
 */
export function OperatorDrillModal({
  open,
  onOpenChange,
  volcanoes,
  defaultVolcanoCode,
  onDrillStarted,
  onDrillStopped,
}: OperatorDrillModalProps) {
  const [selectedCode, setSelectedCode] = useState(defaultVolcanoCode);
  const [durationMinutes, setDurationMinutes] = useState<5 | 10 | 15>(10);
  const [consentChecked, setConsentChecked] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedCode(defaultVolcanoCode);
      setErrorMessage(null);
      setConsentChecked(true);
    }
  }, [open, defaultVolcanoCode]);

  const targetVolcano =
    volcanoes.find((v) => v.code === selectedCode) ?? volcanoes[0] ?? null;
  const activeDrill = targetVolcano?.active_drill ?? null;

  async function handleStart() {
    if (!targetVolcano || submitting) return;
    if (!consentChecked) {
      setErrorMessage(
        "Centang persetujuan simulasi latihan terlebih dahulu sebelum memulai.",
      );
      return;
    }

    setErrorMessage(null);
    setSubmitting(true);
    try {
      const res = await startOperatorDrill({
        volcano_code: targetVolcano.code,
        duration_minutes: durationMinutes,
      });
      if (!res.ok) {
        setErrorMessage(res.message);
        return;
      }
      onOpenChange(false);
      onDrillStarted(targetVolcano.code);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStopActive() {
    if (!targetVolcano || !activeDrill || submitting) return;
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const res = await stopOperatorDrill(activeDrill.id);
      if (!res.ok) {
        setErrorMessage(res.message);
        return;
      }
      onOpenChange(false);
      onDrillStopped(targetVolcano.code);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-screen="R-03" className="max-w-[490px]">
        <DialogHeader>
          <div>
            <Badge variant="accent">Khusus Admin Pusdalops</Badge>
          </div>
          <DialogTitle className="mt-1">
            Simulasi Latihan Alarm Level IV
          </DialogTitle>
          <DialogDescription>
            Uji coba alarm darurat secara real-time ke perangkat warga di
            kawasan gunung terpilih (maks. 30 km).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* 1. Pilih Gunung Api Sasaran Latihan */}
          <div className="space-y-1.5">
            <label
              htmlFor="drill-volcano-select"
              className="text-xs font-bold text-foreground"
            >
              Gunung Api Sasaran Latihan
            </label>
            <Select value={selectedCode} onValueChange={setSelectedCode}>
              <SelectTrigger id="drill-volcano-select">
                <SelectValue placeholder="Pilih gunung api" />
              </SelectTrigger>
              <SelectContent>
                {volcanoes.map((v) => (
                  <SelectItem key={v.code} value={v.code}>
                    {v.active_drill ? "[DRILL] " : ""}
                    G. {v.name} ({v.code}) — {v.total_devices_24h} perangkat
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* 2. Durasi Simulasi Otomatis */}
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-foreground">
              Durasi Simulasi Otomatis
            </span>
            <div className="grid grid-cols-3 gap-2">
              {DURATION_OPTIONS.map((minutes) => {
                const selected = durationMinutes === minutes;
                return (
                  <button
                    key={minutes}
                    type="button"
                    disabled={submitting}
                    onClick={() => setDurationMinutes(minutes)}
                    className={cn(
                      "cursor-pointer rounded-full border-[1.5px] px-3 py-2.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected
                        ? "border-ink bg-ink text-white"
                        : "border-border bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    {minutes} Menit
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Kotak Pemberitahuan Kepatuhan */}
          <div className="space-y-1.5 rounded-2xl bg-background p-3.5 text-xs leading-relaxed text-foreground">
            <p className="flex items-center gap-1.5 font-extrabold text-foreground">
              <AlertTriangle
                className="size-4 shrink-0 text-warning"
                aria-hidden="true"
              />
              <span>Dampak Simulasi Latihan</span>
            </p>
            <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
              <li>
                Mengirim alarm layar penuh &amp; sirene berlabel{" "}
                <strong className="text-foreground">SIMULASI LATIHAN</strong> ke
                perangkat warga dalam radius 30 km dari G.{" "}
                {targetVolcano?.name ?? selectedCode}.
              </li>
              <li>
                Membuka tampilan titik respons warga secara real-time di peta
                Radar Evakuasi.
              </li>
              <li>
                <strong className="text-foreground">TIDAK mengubah</strong>{" "}
                status resmi gunung api dari MAGMA Indonesia.
              </li>
            </ul>
          </div>

          {/* 4. Kotak Centang Persetujuan */}
          <label
            htmlFor="drill-consent-checkbox"
            className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-border p-3 text-xs leading-relaxed text-foreground"
          >
            <Checkbox
              id="drill-consent-checkbox"
              checked={consentChecked}
              onCheckedChange={(checked) => {
                setConsentChecked(checked === true);
                if (checked === true) setErrorMessage(null);
              }}
              disabled={submitting}
              className="mt-0.5"
            />
            <span>
              Saya memahami ini adalah simulasi latihan dan seluruh tampilan
              akan memuat penanda latihan.
            </span>
          </label>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-2xl bg-destructive/10 px-3.5 py-2.5 text-xs font-bold text-destructive"
            >
              {errorMessage}
            </p>
          )}
        </div>

        <DialogFooter className="pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>

          {activeDrill && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={submitting}
              onClick={() => void handleStopActive()}
            >
              {submitting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Square className="size-3.5" aria-hidden="true" />
              )}
              <span>Hentikan Simulasi Sekarang</span>
            </Button>
          )}

          <Button
            type="button"
            variant="default"
            size="sm"
            disabled={submitting || !targetVolcano}
            onClick={() => void handleStart()}
          >
            {submitting ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="size-4 text-accent" aria-hidden="true" />
            )}
            <span>Mulai Simulasi Level IV</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
