import { Badge, type BadgeProps } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type VolcanoLevel = 1 | 2 | 3 | 4;

const LEVEL_META: Record<
  VolcanoLevel,
  {
    roman: string;
    name: string;
    fullLabel: string;
    solidVariant: BadgeProps["variant"];
    softVariant: BadgeProps["variant"];
    dotClass: string;
  }
> = {
  1: {
    roman: "I",
    name: "Normal",
    fullLabel: "Level I (Normal)",
    solidVariant: "safe",
    softVariant: "safe-soft",
    dotClass: "bg-white",
  },
  2: {
    roman: "II",
    name: "Waspada",
    fullLabel: "Level II (Waspada)",
    solidVariant: "warning",
    softVariant: "warning-soft",
    dotClass: "bg-ink",
  },
  3: {
    roman: "III",
    name: "Siaga",
    fullLabel: "Level III (Siaga)",
    solidVariant: "alert",
    softVariant: "alert-soft",
    dotClass: "bg-ink",
  },
  4: {
    roman: "IV",
    name: "Awas",
    fullLabel: "Level IV (Awas)",
    solidVariant: "danger",
    softVariant: "danger-soft",
    dotClass: "bg-white",
  },
};

export interface VolcanoLevelBadgeProps
  extends Omit<BadgeProps, "variant" | "children"> {
  /** Level status resmi gunung api dari MAGMA PVMBG (1–4). */
  level: VolcanoLevel;
  /** Label resmi langsung dari API (opsional; fallback ke label baku PVMBG). */
  label?: string;
  /** Gunakan tampilan soft tint (tetap mengikuti 4 warna resmi tetap). */
  soft?: boolean;
  /** Tampilkan ringkas, mis. "Level III • Siaga". */
  compact?: boolean;
  /** Tampilkan titik indikator status di sisi kiri. */
  showDot?: boolean;
}

export function VolcanoLevelBadge({
  level,
  label,
  soft = false,
  compact = false,
  showDot = true,
  className,
  ...props
}: VolcanoLevelBadgeProps) {
  const meta = LEVEL_META[level];
  const displayLabel =
    label ?? (compact ? `Level ${meta.roman} · ${meta.name}` : meta.fullLabel);

  return (
    <Badge
      variant={soft ? meta.softVariant : meta.solidVariant}
      className={cn(className)}
      aria-label={`Status resmi gunung api: ${displayLabel}`}
      {...props}
    >
      {showDot && (
        <span
          aria-hidden="true"
          className={cn(
            "inline-block size-1.5 rounded-full",
            soft ? "bg-current" : meta.dotClass,
          )}
        />
      )}
      <span>{displayLabel}</span>
    </Badge>
  );
}
