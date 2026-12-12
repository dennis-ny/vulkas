import { Check } from "lucide-react";
import { Input } from "@/components/ui";
import {
  NICKNAME_PRESETS,
  type NicknamePreset,
} from "@/lib/circle-api";
import { cn } from "@/lib/utils";

export interface NicknamePresetPickerProps {
  preset: NicknamePreset;
  extraText: string;
  onPresetChange: (preset: NicknamePreset) => void;
  onExtraTextChange: (text: string) => void;
  disabled?: boolean;
}

/**
 * Pemilih nama panggilan siap ketuk (Ayah, Ibu, Kakek, Nenek, Anak, Lainnya).
 * - "Anak" mewajibkan tambahan nama (mis. "Anak – Rina")
 * - "Lainnya" menerima teks bebas (1–20 karakter)
 */
export function NicknamePresetPicker({
  preset,
  extraText,
  onPresetChange,
  onExtraTextChange,
  disabled = false,
}: NicknamePresetPickerProps) {
  return (
    <div className="space-y-3">
      <div
        role="radiogroup"
        aria-label="Pilihan nama panggilan"
        className="grid grid-cols-3 gap-2.5"
      >
        {NICKNAME_PRESETS.map((item) => {
          const selected = preset === item;
          return (
            <button
              key={item}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              onClick={() => onPresetChange(item)}
              className={cn(
                "flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-full border-[1.5px] px-3 py-2 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                selected
                  ? "border-ink bg-ink text-white shadow-sm"
                  : "border-border bg-card text-foreground hover:border-foreground/50 hover:bg-muted/60",
              )}
            >
              <span>{item}</span>
              {selected && <Check className="size-3.5 stroke-[3]" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      {preset === "Anak" && (
        <div className="space-y-1.5">
          <label
            htmlFor="circle-child-name"
            className="block text-xs font-bold text-foreground"
          >
            Tambahkan nama anak (wajib)
          </label>
          <Input
            id="circle-child-name"
            value={extraText}
            maxLength={13}
            disabled={disabled}
            onChange={(e) => onExtraTextChange(e.target.value)}
            placeholder="Contoh: Rina (akan tampil: Anak – Rina)"
          />
        </div>
      )}

      {preset === "Lainnya" && (
        <div className="space-y-1.5">
          <label
            htmlFor="circle-custom-name"
            className="block text-xs font-bold text-foreground"
          >
            Tulis nama panggilan Anda
          </label>
          <Input
            id="circle-custom-name"
            value={extraText}
            maxLength={20}
            disabled={disabled}
            onChange={(e) => onExtraTextChange(e.target.value)}
            placeholder="Contoh: Mbak Sari atau Pakde Budi"
          />
        </div>
      )}
    </div>
  );
}
