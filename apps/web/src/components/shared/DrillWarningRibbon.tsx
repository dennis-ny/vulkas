import { AlertTriangle, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DrillWarningRibbonProps {
  /** Tampilkan pita hanya saat Mode Simulasi Latihan (Drill) aktif. */
  active: boolean;
  /** Nama gunung api yang sedang disimulasikan (opsional). */
  volcanoName?: string;
  /** Keterangan tambahan, mis. sisa durasi simulasi (opsional). */
  meta?: string;
  /** Callback opsional khusus operator untuk menghentikan simulasi. */
  onStop?: () => void;
  className?: string;
}

/**
 * Pita kuning-hitam wajib (#FED41E / #0F0B2C) saat Mode Simulasi Latihan Level IV aktif.
 * Memastikan warga & operator selalu membedakan simulasi dari kejadian nyata PVMBG.
 */
export function DrillWarningRibbon({
  active,
  volcanoName,
  meta,
  onStop,
  className,
}: DrillWarningRibbonProps) {
  if (!active) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-slot="drill-warning-ribbon"
      className={cn(
        "w-full border-y-2 border-ink bg-accent text-ink",
        className,
      )}
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs sm:text-[13px]">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-ink text-accent">
            <AlertTriangle className="size-3.5" aria-hidden="true" />
          </span>
          <p className="font-extrabold tracking-tight">
            <span>SIMULASI LATIHAN EVAKUASI — BUKAN KEJADIAN NYATA</span>
            {volcanoName && (
              <span className="ml-1.5 font-bold opacity-90">
                · {volcanoName}
              </span>
            )}
            {meta && (
              <span className="ml-1.5 font-semibold opacity-80">({meta})</span>
            )}
          </p>
        </div>

        {onStop && (
          <button
            type="button"
            onClick={onStop}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-ink px-3 py-1 text-[11px] font-bold text-accent transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-accent"
          >
            <X className="size-3" aria-hidden="true" />
            Hentikan Drill
          </button>
        )}
      </div>
    </div>
  );
}
