import { OFFICIAL_ATTRIBUTION } from "@vulkas/shared";
import { Radio, Database } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type DataSourceMode = "live" | "snapshot";

export const PIC_DISCLAIMER_TEXT =
  "Usulan pembagian PIC bersifat dukungan koordinasi operasional dan bukan keputusan resmi PVMBG.";

export interface AttributionFooterProps {
  /** Timestamp pembaruan data terakhir (ISO string atau Date). */
  updatedAt?: string | Date | null;
  /** Mode sumber data dari backend: LIVE API atau SNAPSHOT LOKAL. */
  dataMode?: DataSourceMode;
  /** Tampilkan disclaimer tambahan khusus fitur Disposisi PIC. */
  showPicDisclaimer?: boolean;
  /** Gunakan varian gelap untuk halaman WebGL /3d (tanpa backdrop blur). */
  variant?: "light" | "dark";
  /** Mode ringkas (selalu vertikal) untuk panel sempit seperti sidebar 400px. */
  compact?: boolean;
  className?: string;
}

function formatWibTimestamp(value?: string | Date | null): string {
  if (!value) return "Menunggu sinkronisasi";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  try {
    const formatted = new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
      hour12: false,
    }).format(date);
    return `${formatted} WIB`;
  } catch {
    return date.toISOString();
  }
}

/**
 * Footer atribusi wajib anti-diskualifikasi MAGMA API Hackathon 2026:
 * - Menampilkan "Sumber: MAGMA Indonesia, PVMBG"
 * - Waktu pembaruan data
 * - Indikator LIVE API / SNAPSHOT LOKAL
 * - Disclaimer resmi PVMBG (dan opsi disclaimer PIC)
 * - Tanpa logo PVMBG, Badan Geologi, Kementerian ESDM, atau instansi pemerintah lainnya.
 */
export function AttributionFooter({
  updatedAt,
  dataMode = "live",
  showPicDisclaimer = false,
  variant = "light",
  compact = false,
  className,
}: AttributionFooterProps) {
  const isLive = dataMode === "live";
  const isDark = variant === "dark";

  return (
    <footer
      data-slot="attribution-footer"
      className={cn(
        "w-full border-t text-xs",
        isDark
          ? "border-[#2a2456] bg-[#0f0b2c] text-[#b6b3cc]"
          : "border-border bg-card text-muted-foreground",
        className,
      )}
    >
      <div
        className={cn(
          "mx-auto flex max-w-7xl flex-col gap-2.5 px-4 py-4",
          !compact && "sm:flex-row sm:items-center sm:justify-between",
        )}
      >
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span
              className={cn(
                "font-bold",
                isDark ? "text-white" : "text-foreground",
              )}
            >
              Sumber: {OFFICIAL_ATTRIBUTION.provider}
            </span>
            <span aria-hidden="true">·</span>
            <span>Diperbarui {formatWibTimestamp(updatedAt)}</span>
            <Badge
              variant={isLive ? "safe-soft" : "warning-soft"}
              className="px-2.5 py-1 text-[10px]"
            >
              {isLive ? (
                <Radio className="size-3" aria-hidden="true" />
              ) : (
                <Database className="size-3" aria-hidden="true" />
              )}
              <span>{isLive ? "LIVE API" : "SNAPSHOT LOKAL"}</span>
            </Badge>
          </div>
          <p className="leading-relaxed">
            {OFFICIAL_ATTRIBUTION.disclaimer}
            {showPicDisclaimer ? ` ${PIC_DISCLAIMER_TEXT}` : ""}
          </p>
        </div>

        <p
          className={cn(
            "shrink-0 text-[11px] font-semibold opacity-80",
            compact && "border-t border-border/60 pt-2",
          )}
        >
          VULKAS · MAGMA API Hackathon 2026
        </p>
      </div>
    </footer>
  );
}
