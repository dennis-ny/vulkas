import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { isCapacitorNativeApp } from "@/lib/capacitor-bridge";
import { cn } from "@/lib/utils";

export interface ApkDownloadButtonProps {
  /** Mode ringkas untuk top-bar peta agar tidak bertabrakan dengan logo di layar sempit. */
  compact?: boolean;
  className?: string;
}

/**
 * Tombol unduh langsung aplikasi Android VULKAS (`vulkas.apk`).
 * Disembunyikan otomatis saat berjalan di dalam aplikasi Android Capacitor itu sendiri.
 */
export function ApkDownloadButton({
  compact = false,
  className,
}: ApkDownloadButtonProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(!isCapacitorNativeApp());
  }, []);

  if (!visible) return null;

  return (
    <a
      href="/vulkas.apk"
      download="vulkas.apk"
      aria-label="Download aplikasi Android VULKAS (vulkas.apk)"
      title="Download APK Android VULKAS"
      className={cn(
        "pointer-events-auto inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-white/15 bg-[#0F0B2C] font-bold text-white shadow-floating transition-colors hover:bg-[#1B154A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        compact ? "h-10 px-3 text-xs md:px-3.5" : "h-8 px-3 text-xs",
        className,
      )}
    >
      <Download
        className="size-3.5 shrink-0 text-[#FED41E]"
        aria-hidden="true"
      />
      {compact ? (
        <>
          <span className="min-[390px]:hidden">APK</span>
          <span className="hidden min-[390px]:inline">Download APK</span>
        </>
      ) : (
        <span>Download APK</span>
      )}
    </a>
  );
}
