import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type OperatorSheetSnap = "low" | "mid" | "high";

export const OPERATOR_SHEET_SNAP_PCT: Record<OperatorSheetSnap, number> = {
  low: 34,
  mid: 56,
  high: 82,
};

const MIN_PCT = 28;
const MAX_PCT = 88;
const SCROLL_UNLOCK_PCT = 75;

function nearestSnap(pct: number): OperatorSheetSnap {
  const entries = Object.entries(OPERATOR_SHEET_SNAP_PCT) as [
    OperatorSheetSnap,
    number,
  ][];
  let best: OperatorSheetSnap = "mid";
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
  /** Konten utama di dalam sheet. Scroll hanya aktif saat snap di High (>= 75 dvh). */
  children: ReactNode;
  className?: string;
}

/**
 * Draggable Bottom Sheet 3-snap (Low 34% / Mid 56% / High 82% dvh) untuk Dashboard Pusdalops mobile.
 * - Mengunci scroll konten internal saat sheet belum di posisi High (>= 75% dvh).
 * - Menyediakan ruang padding bawah agar kartu tidak tertutup floating bottom menubar.
 */
export function OperatorMobileBottomSheet({
  snap,
  onSnapChange,
  floatingTopControls,
  stickyHeader,
  children,
  className,
}: OperatorMobileBottomSheetProps) {
  const [dragPct, setDragPct] = useState<number | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const dragStartPctRef = useRef<number>(OPERATOR_SHEET_SNAP_PCT[snap]);
  const isDraggingRef = useRef(false);
  const contentTouchRef = useRef<{ y: number; scrollTop: number } | null>(null);

  const currentPct = dragPct ?? OPERATOR_SHEET_SNAP_PCT[snap];
  const isScrollUnlocked = currentPct >= SCROLL_UNLOCK_PCT && dragPct === null;

  useEffect(() => {
    setDragPct(null);
  }, [snap]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStartYRef.current = e.clientY;
      dragStartPctRef.current = OPERATOR_SHEET_SNAP_PCT[snap];
      isDraggingRef.current = false;
    },
    [snap],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (dragStartYRef.current === null) return;
      const dy = dragStartYRef.current - e.clientY;
      if (Math.abs(dy) > 4) {
        isDraggingRef.current = true;
      }
      const viewportH =
        typeof window !== "undefined" && window.innerHeight > 0
          ? window.innerHeight
          : 740;
      const deltaPct = (dy / viewportH) * 100;
      const nextPct = Math.max(
        MIN_PCT,
        Math.min(MAX_PCT, dragStartPctRef.current + deltaPct),
      );
      setDragPct(nextPct);
    },
    [],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (dragStartYRef.current === null) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const startY = dragStartYRef.current;
      dragStartYRef.current = null;

      if (!isDraggingRef.current) {
        setDragPct(null);
        // Ketuk handle toggle langsung antara low <-> high
        onSnapChange(snap === "high" ? "low" : "high");
        return;
      }

      const dy = startY - e.clientY;
      setDragPct(null);
      if (Math.abs(dy) > 12) {
        onSnapChange(dy > 0 ? "high" : "low");
        return;
      }
      const viewportH =
        typeof window !== "undefined" && window.innerHeight > 0
          ? window.innerHeight
          : 740;
      const finalPct = Math.max(
        MIN_PCT,
        Math.min(MAX_PCT, dragStartPctRef.current + (dy / viewportH) * 100),
      );
      onSnapChange(nearestSnap(finalPct));
    },
    [onSnapChange, snap],
  );

  return (
    <>
      {floatingTopControls && (
        <div
          className={cn(
            "pointer-events-none fixed inset-x-3 z-20 flex items-end justify-between gap-2 md:hidden",
            dragPct === null && "transition-[bottom] duration-200 ease-out",
          )}
          style={{
            bottom: `calc(${currentPct}dvh + 10px)`,
          }}
        >
          {floatingTopControls}
        </div>
      )}

      <section
        aria-label="Panel informasi Pusdalops"
        data-sheet-snap={snap}
        className={cn(
          "fixed inset-x-0 bottom-0 z-30 flex flex-col rounded-t-[28px] border-t border-border bg-card text-card-foreground shadow-floating md:hidden",
          dragPct === null && "transition-[height] duration-200 ease-out",
          className,
        )}
        style={{
          height: `${currentPct}dvh`,
        }}
      >
        {/* Area pegangan tarik (touch target >= 48px tinggi agar mudah ditarik satu tangan) */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Tarik untuk mengubah tinggi panel"
          aria-valuemin={OPERATOR_SHEET_SNAP_PCT.low}
          aria-valuemax={OPERATOR_SHEET_SNAP_PCT.high}
          aria-valuenow={Math.round(currentPct)}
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
          className="flex min-h-10 shrink-0 cursor-grab touch-none flex-col items-center justify-center px-4 pt-2 pb-1 active:cursor-grabbing"
        >
          <span
            aria-hidden="true"
            className="h-1.5 w-12 rounded-full bg-muted-foreground/35"
          />
        </div>

        {stickyHeader && <div className="shrink-0 px-4 pb-2">{stickyHeader}</div>}

        <div
          onTouchStart={(e) => {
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
            if (snap !== "high" && e.deltaY > 12) {
              onSnapChange("high");
            }
          }}
          className={cn(
            "min-h-0 flex-1 px-4 pb-28",
            isScrollUnlocked
              ? "overflow-y-auto overscroll-contain"
              : "overflow-hidden",
          )}
        >
          {children}
        </div>
      </section>
    </>
  );
}
