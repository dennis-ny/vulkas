import { type ReactNode, useCallback, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export type CircleSheetSnap = "low" | "mid" | "high";

export const CIRCLE_SHEET_HEIGHT_DVH: Record<CircleSheetSnap, number> = {
  low: 43,
  mid: 58,
  high: 84,
};

const MAX_SHEET_VH = CIRCLE_SHEET_HEIGHT_DVH.high;
const MIN_VISIBLE_VH = 26;
const MAX_VISIBLE_VH = 88;
const VELOCITY_FLICK_PX_MS = 0.35;
const SNAP_ORDER: readonly CircleSheetSnap[] = ["low", "mid", "high"];

function snapToOffsetVh(snap: CircleSheetSnap): number {
  return Math.max(0, MAX_SHEET_VH - CIRCLE_SHEET_HEIGHT_DVH[snap]);
}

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
 * Bottom sheet 60 FPS GPU-composited (`translate3d`) untuk mobile (< 768 px),
 * dan panel samping kiri 400 px untuk layar lebar (>= 768 px).
 */
export function CircleBottomSheet({
  snap,
  onSnapChange,
  children,
  ariaLabel = "Panel Lingkar Keluarga",
  fitContentDesktop = false,
}: CircleBottomSheetProps) {
  const sheetRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{
    startY: number;
    startOffsetPx: number;
    currentOffsetPx: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    moved: boolean;
    fromContent: boolean;
  } | null>(null);
  const contentTouchStartRef = useRef<{
    y: number;
    scrollTop: number;
    engaged: boolean;
  } | null>(null);

  const isMobileViewport = () =>
    typeof window !== "undefined" && window.innerWidth < 768;

  const getViewportHeight = () =>
    typeof window !== "undefined" && window.innerHeight > 0
      ? window.innerHeight
      : 740;

  const applyTransformPx = useCallback((offsetPx: number, animate: boolean) => {
    const el = sheetRef.current;
    if (!el || !isMobileViewport()) return;
    el.style.transition = animate
      ? "transform 320ms cubic-bezier(0.32, 0.72, 0, 1)"
      : "none";
    el.style.transform = `translate3d(0, ${offsetPx}px, 0)`;
  }, []);

  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    if (!isMobileViewport()) {
      el.style.transition = "";
      el.style.transform = "";
      return;
    }
    const targetPx = (snapToOffsetVh(snap) / 100) * getViewportHeight();
    applyTransformPx(targetPx, true);
  }, [snap, applyTransformPx]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onResize = () => {
      const el = sheetRef.current;
      if (!el || dragRef.current) return;
      if (!isMobileViewport()) {
        el.style.transition = "";
        el.style.transform = "";
        return;
      }
      const targetPx = (snapToOffsetVh(snap) / 100) * getViewportHeight();
      applyTransformPx(targetPx, false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [snap, applyTransformPx]);

  const startDrag = useCallback(
    (clientY: number, fromContent: boolean) => {
      if (!isMobileViewport()) return;
      const startOffsetPx = (snapToOffsetVh(snap) / 100) * getViewportHeight();
      dragRef.current = {
        startY: clientY,
        startOffsetPx,
        currentOffsetPx: startOffsetPx,
        lastY: clientY,
        lastTime: performance.now(),
        velocityY: 0,
        moved: false,
        fromContent,
      };
    },
    [snap],
  );

  const moveDrag = useCallback(
    (clientY: number) => {
      const d = dragRef.current;
      if (!d) return;
      const now = performance.now();
      const dt = Math.max(1, now - d.lastTime);
      d.velocityY = (clientY - d.lastY) / dt;
      d.lastY = clientY;
      d.lastTime = now;

      const deltaY = clientY - d.startY;
      if (Math.abs(deltaY) > 4) {
        d.moved = true;
      }

      const vh = getViewportHeight();
      const minOffsetPx = ((MAX_SHEET_VH - MAX_VISIBLE_VH) / 100) * vh;
      const maxOffsetPx = ((MAX_SHEET_VH - MIN_VISIBLE_VH) / 100) * vh;
      const rawOffset = d.startOffsetPx + deltaY;
      let clampedOffset = rawOffset;
      if (rawOffset < minOffsetPx) {
        clampedOffset = minOffsetPx + (rawOffset - minOffsetPx) * 0.25;
      } else if (rawOffset > maxOffsetPx) {
        clampedOffset = maxOffsetPx + (rawOffset - maxOffsetPx) * 0.25;
      }

      d.currentOffsetPx = clampedOffset;
      applyTransformPx(clampedOffset, false);
    },
    [applyTransformPx],
  );

  const finishDrag = useCallback(
    (allowTapToggle: boolean) => {
      const d = dragRef.current;
      dragRef.current = null;
      if (!d) return;

      if (!d.moved) {
        if (allowTapToggle) {
          onSnapChange(snap === "high" ? "low" : "high");
        }
        return;
      }

      const vh = getViewportHeight();
      let nextSnap: CircleSheetSnap;
      if (d.velocityY < -VELOCITY_FLICK_PX_MS) {
        nextSnap = "high";
      } else if (d.velocityY > VELOCITY_FLICK_PX_MS) {
        nextSnap = "low";
      } else {
        const deltaY = d.currentOffsetPx - d.startOffsetPx;
        if (Math.abs(deltaY) > 28) {
          nextSnap = deltaY < 0 ? "high" : "low";
        } else {
          const visiblePct = MAX_SHEET_VH - (d.currentOffsetPx / vh) * 100;
          nextSnap = findNearestSnap(visiblePct);
        }
      }

      const targetPx = (snapToOffsetVh(nextSnap) / 100) * vh;
      applyTransformPx(targetPx, true);
      if (nextSnap !== snap) {
        onSnapChange(nextSnap);
      }
    },
    [applyTransformPx, onSnapChange, snap],
  );

  function handlePointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    startDrag(e.clientY, false);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (!dragRef.current || dragRef.current.fromContent) return;
    moveDrag(e.clientY);
  }

  function handlePointerUp(e: React.PointerEvent<HTMLButtonElement>) {
    if (!dragRef.current || dragRef.current.fromContent) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    finishDrag(true);
  }

  return (
    <section
      ref={sheetRef}
      aria-label={ariaLabel}
      data-sheet-snap={snap}
      className={cn(
        // Mobile: bottom sheet biru (#303CEC) fixed 84dvh + GPU translate3d
        "fixed inset-x-0 bottom-0 z-20 flex h-[84dvh] flex-col rounded-t-[28px] border-t border-white/20 bg-primary text-primary-foreground shadow-floating will-change-transform",
        // Desktop (>= 768px): panel tengah-kiri (jika fitContentDesktop) atau panel samping kiri 400px
        fitContentDesktop
          ? "md:inset-x-auto md:bottom-auto md:left-4 md:top-1/2 md:!h-auto md:max-h-[calc(100dvh-7rem)] md:w-[400px] md:!-translate-y-1/2 md:rounded-[28px] md:border md:border-white/20"
          : "md:inset-x-auto md:bottom-4 md:left-4 md:top-[76px] md:!h-auto md:w-[400px] md:!translate-y-0 md:rounded-[28px] md:border md:border-white/20",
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
        className="flex min-h-9 w-full shrink-0 touch-none cursor-grab flex-col items-center justify-center pb-1.5 pt-2 active:cursor-grabbing md:hidden"
      >
        <span
          aria-hidden="true"
          className="h-1.5 w-11 rounded-full bg-white/45"
        />
      </button>

      {/* Isi Sheet: hanya dapat di-scroll pada posisi Tinggi (mobile) atau selalu di desktop */}
      <div
        onTouchStart={(e) => {
          if (!isMobileViewport()) return;
          const y = e.touches[0]?.clientY;
          if (y === undefined) return;
          contentTouchStartRef.current = {
            y,
            scrollTop: e.currentTarget.scrollTop,
            engaged: false,
          };
        }}
        onTouchMove={(e) => {
          const st = contentTouchStartRef.current;
          if (!st) return;
          const y = e.touches[0]?.clientY;
          if (y === undefined) return;
          const dy = y - st.y;

          if (!st.engaged) {
            const shouldDragUp = snap !== "high" && dy < -6;
            const shouldDragDown =
              snap === "high" &&
              st.scrollTop <= 0 &&
              e.currentTarget.scrollTop <= 0 &&
              dy > 8;
            if (shouldDragUp || shouldDragDown) {
              st.engaged = true;
              startDrag(y, true);
            }
          }
          if (st.engaged) {
            moveDrag(y);
          }
        }}
        onTouchEnd={() => {
          const st = contentTouchStartRef.current;
          contentTouchStartRef.current = null;
          if (st?.engaged) {
            finishDrag(false);
          }
        }}
        onTouchCancel={() => {
          const st = contentTouchStartRef.current;
          contentTouchStartRef.current = null;
          if (st?.engaged) {
            finishDrag(false);
          }
        }}
        onWheel={(e) => {
          if (!isMobileViewport()) return;
          if (snap !== "high" && e.deltaY > 12) {
            onSnapChange("high");
          }
        }}
        className={cn(
          "min-h-0 flex-1 px-4 pt-1 md:overflow-y-auto md:pt-4",
          snap === "high"
            ? "overflow-y-auto overscroll-contain"
            : "overflow-hidden touch-none",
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

