import {
  AlertTriangle,
  Loader2,
  Radio,
  Smartphone,
  Sparkles,
  Square,
  Users,
} from "lucide-react";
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
  type DrillParticipantMode,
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

type DrillModalMode = DrillParticipantMode | "all_devices";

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
  const [drillMode, setDrillMode] = useState<DrillModalMode>("real");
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
        mode: drillMode === "simulated" ? "simulated" : "real",
        ...(drillMode === "simulated" ? { simulated_count: 16 } : {}),
        broadcast_all: drillMode === "all_devices",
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
      <DialogContent
        data-screen="R-03"
        className="max-h-[90dvh] max-w-[520px] overflow-y-auto"
      >
        <DialogHeader className="mr-6 rounded-[24px] bg-secondary p-4 text-ink">
          <div>
            <Badge variant="accent">Khusus Admin Pusdalops</Badge>
          </div>
          <DialogTitle className="mt-1">
            Simulasi Latihan Alarm Level IV
          </DialogTitle>
          <DialogDescription className="text-secondary-foreground">
            Uji coba alarm darurat secara real-time ke perangkat warga di
            kawasan gunung terpilih (maks. 40 km).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {/* 1. Mode Peserta Latihan (3 opsi) */}
          <div className="space-y-1.5">
            <span className="block text-xs font-bold text-foreground">
              Mode Peserta Latihan
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setDrillMode("real")}
                className={cn(
                  "flex cursor-pointer flex-col items-start gap-1 rounded-[24px] border-[1.5px] p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  drillMode === "real"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted",
                )}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                  <Smartphone className="size-3.5 shrink-0" aria-hidden="true" />
                  Perangkat Sekitar
                </span>
                <span
                  className={cn(
                    "text-[11px] leading-snug",
                    drillMode === "real"
                      ? "text-white/75"
                      : "text-muted-foreground",
                  )}
                >
                  HP nyata dalam radius 40 km dari gunung terpilih.
                </span>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => setDrillMode("simulated")}
                className={cn(
                  "flex cursor-pointer flex-col items-start gap-1 rounded-[24px] border-[1.5px] p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  drillMode === "simulated"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted",
                )}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                  <Users className="size-3.5 shrink-0" aria-hidden="true" />
                  Simulasi Acak
                </span>
                <span
                  className={cn(
                    "text-[11px] leading-snug",
                    drillMode === "simulated"
                      ? "text-white/80"
                      : "text-muted-foreground",
                  )}
                >
                  Tebar 16 titik acak (SIM-01..16) di sekitar gunung; hapus otomatis saat stop.
                </span>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => setDrillMode("all_devices")}
                className={cn(
                  "flex cursor-pointer flex-col items-start gap-1 rounded-[24px] border-[1.5px] p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  drillMode === "all_devices"
                    ? "border-accent bg-accent text-accent-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted",
                )}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                  <Radio className="size-3.5 shrink-0" aria-hidden="true" />
                  Semua Perangkat
                </span>
                <span
                  className={cn(
                    "text-[11px] leading-snug",
                    drillMode === "all_devices"
                      ? "text-accent-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  Semua HP nyata terdaftar tanpa pilih gunung (khusus demo/juri).
                </span>
              </button>
            </div>
          </div>

          {/* 1b. Pilih Gunung Api Sasaran Latihan (hanya tampil jika bukan mode Semua Perangkat) */}
          {drillMode !== "all_devices" && (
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
          )}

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
                        ? "border-primary bg-primary text-primary-foreground"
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
          <div className="space-y-1.5 rounded-[24px] border border-accent bg-warning-soft p-3.5 text-xs leading-relaxed text-foreground">
            <p className="flex items-center gap-1.5 font-extrabold text-foreground">
              <AlertTriangle
                className="size-4 shrink-0 text-ink"
                aria-hidden="true"
              />
              <span>Dampak Simulasi Latihan</span>
            </p>
            <ul className="list-disc space-y-1 pl-4 text-ink">
              <li>
                {drillMode === "all_devices" ? (
                  <>
                    Mengirim alarm layar penuh &amp; sirene berlabel{" "}
                    <strong className="text-foreground">SIMULASI LATIHAN</strong>{" "}
                    ke <strong className="text-foreground">seluruh perangkat nyata terdaftar</strong>{" "}
                    di mana pun lokasinya (tanpa titik simulasi acak).
                  </>
                ) : (
                  <>
                    Mengirim alarm layar penuh &amp; sirene berlabel{" "}
                    <strong className="text-foreground">SIMULASI LATIHAN</strong>{" "}
                    ke perangkat warga dalam radius 40 km dari G.{" "}
                    {targetVolcano?.name ?? selectedCode}.
                  </>
                )}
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
            className="flex cursor-pointer items-start gap-2.5 rounded-[24px] border border-border bg-card p-3 text-xs leading-relaxed text-foreground"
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
              className="rounded-[24px] border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-xs font-bold text-ink"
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
            variant="accent"
            size="sm"
            disabled={submitting || !targetVolcano}
            onClick={() => void handleStart()}
          >
            {submitting ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="size-4" aria-hidden="true" />
            )}
            <span>Mulai Simulasi Level IV</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
