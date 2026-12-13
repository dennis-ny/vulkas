import { type ReactNode, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type CircleSheetSnap = "low" | "mid" | "high";

export const CIRCLE_SHEET_HEIGHT_DVH: Record<CircleSheetSnap, number> = {
  low: 34,
  mid: 56,
  high: 82,
};

const SNAP_ORDER: readonly CircleSheetSnap[] = ["low", "mid", "high"];

function findNearestSnap(heightDvh: number): CircleSheetSnap {
  let best: CircleSheetSnap = "low";
  let bestDist = Number.POSITIVE_INFINITY;
  for (const key of SNAP_ORDER) {
    const dist = Math.abs(CIRCLE_SHEET_HEIGHT_DVH[key] - heightDvh);
    if (dist < bestDist) {
      bestDist = dist;
      best = key;
    }
  }
  return best;
}

export interface CircleBottomSheetProps {
  snap: CircleSheetSnap;
  onSnapChange: (snap: CircleSheetSnap) => void;
  children: ReactNode;
  ariaLabel?: string;
  /** Pada desktop (>= 768px), tinggi panel mengikuti isi konten (tanpa ruang kosong di bawah kartu). */
  fitContentDesktop?: boolean;
}

/**
 * Bottom sheet 3-posisi (Rendah 34% · Tengah 56% · Tinggi 82% dvh) untuk mobile (< 768 px),
 * dan panel samping kiri 400 px untuk layar lebar (>= 768 px).
 * Murni komponen presentasional (UI-only).
 */
export function CircleBottomSheet({
  snap,
  onSnapChange,
  children,
  ariaLabel = "Panel Lingkar Keluarga",
  fitContentDesktop = false,
}: CircleBottomSheetProps) {
  const [dragHeightDvh, setDragHeightDvh] = useState<number | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const dragStartHeightRef = useRef<number>(CIRCLE_SHEET_HEIGHT_DVH[snap]);
  const draggedRef = useRef(false);
  const contentTouchRef = useRef<{ y: number; scrollTop: number } | null>(null);

  const currentHeightDvh = dragHeightDvh ?? CIRCLE_SHEET_HEIGHT_DVH[snap];

  function handlePointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    dragStartYRef.current = e.clientY;
    dragStartHeightRef.current = CIRCLE_SHEET_HEIGHT_DVH[snap];
    draggedRef.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (dragStartYRef.current === null) return;
    const deltaY = dragStartYRef.current - e.clientY;
    if (Math.abs(deltaY) > 6) {
      draggedRef.current = true;
    }
    const vh = typeof window !== "undefined" ? window.innerHeight || 740 : 740;
    const deltaDvh = (deltaY / vh) * 100;
    const nextDvh = Math.max(
      28,
      Math.min(86, dragStartHeightRef.current + deltaDvh),
    );
    setDragHeightDvh(nextDvh);
  }

  function handlePointerUp(e: React.PointerEvent<HTMLButtonElement>) {
    if (dragStartYRef.current === null) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStartYRef.current = null;

    if (draggedRef.current && dragHeightDvh !== null) {
      const deltaDvh = dragHeightDvh - dragStartHeightRef.current;
      if (Math.abs(deltaDvh) > 3) {
        onSnapChange(deltaDvh > 0 ? "high" : "low");
      } else {
        onSnapChange(findNearestSnap(dragHeightDvh));
      }
    } else {
      onSnapChange(snap === "high" ? "low" : "high");
    }
    setDragHeightDvh(null);
  }

  return (
    <section
      aria-label={ariaLabel}
      data-sheet-snap={snap}
      style={{
        height: `${currentHeightDvh}dvh`,
      }}
      className={cn(
        // Mobile: bottom sheet biru (#303CEC) menempel di bawah dengan sudut atas 28px
        "fixed inset-x-0 bottom-0 z-20 flex flex-col rounded-t-[28px] border-t border-white/20 bg-primary text-primary-foreground shadow-floating",
        dragHeightDvh === null && "transition-[height] duration-200 ease-out",
        // Desktop (>= 768px): panel tengah-kiri (jika fitContentDesktop) atau panel samping kiri 400px
        fitContentDesktop
          ? "md:inset-x-auto md:bottom-auto md:left-4 md:top-1/2 md:-translate-y-1/2 md:!h-auto md:max-h-[calc(100dvh-7rem)] md:w-[400px] md:rounded-[28px] md:border md:border-white/20"
          : "md:inset-x-auto md:bottom-4 md:left-4 md:top-[76px] md:!h-auto md:w-[400px] md:rounded-[28px] md:border md:border-white/20",
      )}
    >
      {/* Drag Handle — hanya tampil di mobile (< 768px) */}
      <button
        type="button"
        aria-label={
          snap === "low"
            ? "Tarik atau ketuk untuk memperluas panel"
            : snap === "mid"
              ? "Tarik atau ketuk untuk membuka panel penuh"
              : "Tarik atau ketuk untuk mengecilkan panel"
        }
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="flex w-full shrink-0 touch-none cursor-grab flex-col items-center justify-center pb-2 pt-3 active:cursor-grabbing md:hidden"
      >
        <span
          aria-hidden="true"
          className="h-1 w-9 rounded-full bg-white/45"
        />
      </button>

      {/* Isi Sheet: hanya dapat di-scroll pada posisi Tinggi (mobile) atau selalu di desktop */}
      <div
        onTouchStart={(e) => {
          if (typeof window !== "undefined" && window.innerWidth >= 768) return;
          const y = e.touches[0]?.clientY;
          if (y === undefined) return;
          contentTouchRef.current = {
            y,
            scrollTop: e.currentTarget.scrollTop,
          };
        }}
        onTouchMove={(e) => {
          const start = contentTouchRef.current;
          if (!start) return;
          const currentY = e.touches[0]?.clientY;
          if (currentY === undefined) return;
          const dy = start.y - currentY;
          if (snap !== "high" && dy > 24) {
            contentTouchRef.current = null;
            onSnapChange("high");
          } else if (snap === "high" && start.scrollTop <= 0 && dy < -48) {
            contentTouchRef.current = null;
            onSnapChange("low");
          }
        }}
        onTouchEnd={() => {
          contentTouchRef.current = null;
        }}
        onWheel={(e) => {
          if (typeof window !== "undefined" && window.innerWidth >= 768) return;
          if (snap !== "high" && e.deltaY > 12) {
            onSnapChange("high");
          }
        }}
        className={cn(
          "min-h-0 flex-1 px-4 pt-1 md:overflow-y-auto md:pt-4",
          snap === "high" ? "overflow-y-auto" : "overflow-hidden",
          // Padding bawah = tinggi menubar (~84px) + safe-area + 16px (mobile); di desktop mengikuti mode panel
          fitContentDesktop
            ? "pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-4"
            : "pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-24",
        )}
      >
        {children}
      </div>
    </section>
  );
}
