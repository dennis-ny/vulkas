import { type ReactNode, useCallback, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export type OperatorSheetSnap = "low" | "mid" | "high";

export const OPERATOR_SHEET_SNAP_PCT: Record<OperatorSheetSnap, number> = {
  low: 34,
  mid: 56,
  high: 84,
};

const MAX_SHEET_VH = OPERATOR_SHEET_SNAP_PCT.high;
const MIN_VISIBLE_VH = 26;
const MAX_VISIBLE_VH = 88;
const VELOCITY_FLICK_PX_MS = 0.35;

function snapToOffsetVh(snap: OperatorSheetSnap): number {
  return Math.max(0, MAX_SHEET_VH - OPERATOR_SHEET_SNAP_PCT[snap]);
}

function nearestSnapFromVisiblePct(pct: number): OperatorSheetSnap {
  const entries = Object.entries(OPERATOR_SHEET_SNAP_PCT) as [
    OperatorSheetSnap,
    number,
  ][];
  let best: OperatorSheetSnap = "low";
  let bestDist = Number.POSITIVE_INFINITY;
  for (const [snap, val] of entries) {
    const dist = Math.abs(pct - val);
    if (dist < bestDist) {
      bestDist = dist;
      best = snap;
    }
  }
  return best;
}

export interface OperatorMobileBottomSheetProps {
  snap: OperatorSheetSnap;
  onSnapChange: (snap: OperatorSheetSnap) => void;
  /** Slot kontrol peta mengambang yang menempel dinamis tepat di atas tepi atas sheet. */
  floatingTopControls?: ReactNode;
  /** Header tetap di bagian atas sheet (mis. handle + segmented tabs). */
  stickyHeader?: ReactNode;
  /** Konten utama di dalam sheet. Scroll hanya aktif saat snap di High. */
  children: ReactNode;
  className?: string;
}

/**
 * Draggable Bottom Sheet 60 FPS GPU-composited (`translate3d`) untuk Dashboard Pusdalops mobile.
 * - Tidak memicu layout reflow / React re-render per frame saat jari menggeser.
 * - Mendukung drag langsung dari handle maupun konten (1:1 tracking) + flick berbasis kecepatan.
 */
export function OperatorMobileBottomSheet({
  snap,
  onSnapChange,
  floatingTopControls,
  stickyHeader,
  children,
  className,
}: OperatorMobileBottomSheetProps) {
  const sheetRef = useRef<HTMLElement | null>(null);
  const floatingRef = useRef<HTMLDivElement | null>(null);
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

  const isScrollUnlocked = snap === "high";
  const restOffsetVh = snapToOffsetVh(snap);

  const getViewportHeight = () =>
    typeof window !== "undefined" && window.innerHeight > 0
      ? window.innerHeight
      : 740;

  const applyTransformPx = useCallback((offsetPx: number, animate: boolean) => {
    const transition = animate
      ? "transform 320ms cubic-bezier(0.32, 0.72, 0, 1)"
      : "none";
    const transform = `translate3d(0, ${offsetPx}px, 0)`;
    if (sheetRef.current) {
      sheetRef.current.style.transition = transition;
      sheetRef.current.style.transform = transform;
    }
    if (floatingRef.current) {
      floatingRef.current.style.transition = transition;
      floatingRef.current.style.transform = transform;
    }
  }, []);

  // Sinkronkan posisi GPU setiap kali prop `snap` berubah
  useEffect(() => {
    const vh = getViewportHeight();
    const targetPx = (snapToOffsetVh(snap) / 100) * vh;
    applyTransformPx(targetPx, true);
  }, [snap, applyTransformPx]);

  // Sinkronkan ulang saat tinggi viewport berubah (rotasi / address bar)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onResize = () => {
      if (dragRef.current) return;
      const vh = getViewportHeight();
      applyTransformPx((snapToOffsetVh(snap) / 100) * vh, false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [snap, applyTransformPx]);

  const startDrag = useCallback(
    (clientY: number, fromContent: boolean) => {
      const vh = getViewportHeight();
      const startOffsetPx = (snapToOffsetVh(snap) / 100) * vh;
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
      const stepY = clientY - d.lastY;
      d.velocityY = stepY / dt;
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
      // Efek rubber-band ringan saat melewati batas atas/bawah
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
      let nextSnap: OperatorSheetSnap;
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
          nextSnap = nearestSnapFromVisiblePct(visiblePct);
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

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      startDrag(e.clientY, false);
    },
    [startDrag],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragRef.current || dragRef.current.fromContent) return;
      moveDrag(e.clientY);
    },
    [moveDrag],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragRef.current || dragRef.current.fromContent) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      finishDrag(true);
    },
    [finishDrag],
  );

  const contentTouchStartRef = useRef<{
    y: number;
    scrollTop: number;
    engaged: boolean;
  } | null>(null);

  return (
    <>
      {floatingTopControls && (
        <div
          ref={floatingRef}
          className="pointer-events-none fixed inset-x-3 z-20 flex items-end justify-between gap-2 will-change-transform md:hidden"
          style={{
            bottom: `calc(${MAX_SHEET_VH}dvh + 10px)`,
            transform: `translate3d(0, ${restOffsetVh}dvh, 0)`,
          }}
        >
          {floatingTopControls}
        </div>
      )}

      <section
        ref={sheetRef}
        aria-label="Panel informasi Pusdalops"
        data-sheet-snap={snap}
        className={cn(
          "fixed inset-x-0 bottom-0 z-30 flex flex-col rounded-t-[28px] border-t border-border bg-card text-card-foreground shadow-floating will-change-transform md:hidden",
          className,
        )}
        style={{
          height: `${MAX_SHEET_VH}dvh`,
          transform: `translate3d(0, ${restOffsetVh}dvh, 0)`,
        }}
      >
        {/* Area pegangan tarik (touch target >= 48px tinggi agar mudah ditarik satu tangan) */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Tarik untuk mengubah tinggi panel"
          aria-valuemin={OPERATOR_SHEET_SNAP_PCT.low}
          aria-valuemax={OPERATOR_SHEET_SNAP_PCT.high}
          aria-valuenow={OPERATOR_SHEET_SNAP_PCT[snap]}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") {
              e.preventDefault();
              onSnapChange("high");
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              onSnapChange("low");
            }
          }}
          className="flex min-h-11 shrink-0 cursor-grab touch-none flex-col items-center justify-center px-4 pt-2 pb-1 active:cursor-grabbing"
        >
          <span
            aria-hidden="true"
            className="h-1.5 w-12 rounded-full bg-muted-foreground/35"
          />
        </div>

        {stickyHeader && (
          <div className="shrink-0 px-4 pb-2">{stickyHeader}</div>
        )}

        <div
          onTouchStart={(e) => {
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
            if (snap !== "high" && e.deltaY > 12) {
              onSnapChange("high");
            }
          }}
          className={cn(
            "min-h-0 flex-1 px-4 pb-28",
            isScrollUnlocked
              ? "overflow-y-auto overscroll-contain"
              : "overflow-hidden touch-none",
          )}
        >
          {children}
        </div>
      </section>
    </>
  );
}

