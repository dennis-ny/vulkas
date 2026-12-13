import { type ReactNode, useCallback, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const DISMISS_DISTANCE_PX = 88;
const DISMISS_VELOCITY_PX_MS = 0.42;

export interface Volcano3dMobileSheetProps {
  /** Breakpoint di mana panel berubah menjadi kartu/sidebar desktop (gesture swipe dinonaktifkan). */
  desktopBreakpoint?: "md" | "lg";
  onClose: () => void;
  as?: "section" | "aside";
  id?: string;
  role?: string;
  tabIndex?: number;
  ariaLabel?: string;
  className?: string;
  handleTone?: "light" | "accent";
  children: ReactNode;
}

/**
 * Wrapper sheet bawah khusus halaman WebGL `/3d` (tanpa backdrop-filter: blur):
 * - Pada mobile (< desktopBreakpoint): mendukung drag/swipe ke bawah 60 FPS (`translate3d`)
 *   dari handle pill maupun dari area konten saat scroll mentok di atas.
 * - Pada desktop (>= desktopBreakpoint): perilaku dan posisi 100% statis seperti semula.
 */
export function Volcano3dMobileSheet({
  desktopBreakpoint = "md",
  onClose,
  as = "section",
  id,
  role,
  tabIndex,
  ariaLabel,
  className,
  handleTone = "light",
  children,
}: Volcano3dMobileSheetProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{
    startY: number;
    currentDy: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    engaged: boolean;
    fromHandle: boolean;
    scrollTopAtStart: number;
  } | null>(null);

  const isMobile = useCallback(() => {
    if (typeof window === "undefined") return false;
    return window.innerWidth < (desktopBreakpoint === "lg" ? 1024 : 768);
  }, [desktopBreakpoint]);

  const applyOffset = useCallback((dy: number, animate: boolean) => {
    const el = containerRef.current;
    if (!el) return;
    const clamped = Math.max(0, dy);
    el.style.transition = animate
      ? "transform 240ms cubic-bezier(0.32, 0.72, 0, 1)"
      : "none";
    el.style.transform =
      clamped === 0 && !animate ? "" : `translate3d(0, ${clamped}px, 0)`;
  }, []);

  const beginDrag = useCallback(
    (clientY: number, fromHandle: boolean) => {
      if (!isMobile()) return;
      dragRef.current = {
        startY: clientY,
        currentDy: 0,
        lastY: clientY,
        lastTime: performance.now(),
        velocityY: 0,
        engaged: fromHandle,
        fromHandle,
        scrollTopAtStart: containerRef.current?.scrollTop ?? 0,
      };
    },
    [isMobile],
  );

  const updateDrag = useCallback(
    (clientY: number) => {
      const d = dragRef.current;
      if (!d) return;
      const now = performance.now();
      const dt = Math.max(1, now - d.lastTime);
      d.velocityY = (clientY - d.lastY) / dt;
      d.lastY = clientY;
      d.lastTime = now;

      const dy = clientY - d.startY;
      if (!d.engaged) {
        const currentScrollTop = containerRef.current?.scrollTop ?? 0;
        if (d.scrollTopAtStart <= 0 && currentScrollTop <= 0 && dy > 8) {
          d.engaged = true;
          d.startY = clientY;
        } else {
          return;
        }
      }

      const activeDy = Math.max(0, clientY - d.startY);
      d.currentDy = activeDy;
      applyOffset(activeDy, false);
    },
    [applyOffset],
  );

  const finishDrag = useCallback(() => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d || !d.engaged) return;

    const shouldDismiss =
      d.currentDy > DISMISS_DISTANCE_PX ||
      (d.currentDy > 24 && d.velocityY > DISMISS_VELOCITY_PX_MS);

    if (shouldDismiss) {
      const targetY = (containerRef.current?.offsetHeight || 420) + 40;
      applyOffset(targetY, true);
      window.setTimeout(() => {
        onClose();
      }, 170);
    } else {
      applyOffset(0, true);
    }
  }, [applyOffset, onClose]);

  const handleClass =
    desktopBreakpoint === "lg" ? "lg:hidden" : "md:hidden";

  const content = (
    <>
      <div
        aria-label="Tarik ke bawah untuk menutup panel"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          beginDrag(e.clientY, true);
        }}
        onPointerMove={(e) => {
          if (!dragRef.current?.fromHandle) return;
          updateDrag(e.clientY);
        }}
        onPointerUp={(e) => {
          if (!dragRef.current?.fromHandle) return;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          finishDrag();
        }}
        onPointerCancel={(e) => {
          if (!dragRef.current?.fromHandle) return;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          finishDrag();
        }}
        className={cn(
          "-mt-2 mb-1 flex min-h-8 w-full shrink-0 cursor-grab touch-none items-center justify-center py-1.5 active:cursor-grabbing",
          handleClass,
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "h-1.5 w-11 rounded-full",
            handleTone === "accent" ? "bg-accent/60" : "bg-white/40",
          )}
        />
      </div>
      {children}
    </>
  );

  const sharedProps = {
    id,
    role,
    tabIndex,
    "aria-label": ariaLabel,
    className: cn("overscroll-contain will-change-transform", className),
    onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
      if (!isMobile()) return;
      const y = e.touches[0]?.clientY;
      if (y !== undefined) beginDrag(y, false);
    },
    onTouchMove: (e: React.TouchEvent<HTMLElement>) => {
      if (!isMobile()) return;
      const y = e.touches[0]?.clientY;
      if (y !== undefined) updateDrag(y);
    },
    onTouchEnd: () => {
      if (isMobile()) finishDrag();
    },
    onTouchCancel: () => {
      if (isMobile()) finishDrag();
    },
  };

  if (as === "aside") {
    return (
      <aside
        ref={(el) => {
          containerRef.current = el;
        }}
        {...sharedProps}
      >
        {content}
      </aside>
    );
  }

  return (
    <section
      ref={(el) => {
        containerRef.current = el;
      }}
      {...sharedProps}
    >
      {content}
    </section>
  );
}

export type InspectorSheetSnap = "peek" | "full";

export interface Volcano3dInspectorSheetProps {
  snap: InspectorSheetSnap;
  onSnapChange: (snap: InspectorSheetSnap) => void;
  onClose: () => void;
  children: ReactNode;
}

const INSPECTOR_FULL_VH = 68;
const INSPECTOR_PEEK_VH = 25;
const INSPECTOR_PEEK_OFFSET_VH = INSPECTOR_FULL_VH - INSPECTOR_PEEK_VH;

/**
 * Sheet 3-tahap (Bukaan Kecil / Bukaan Besar / Tutup) khusus Inspektor Titik `/3d` di mobile:
 * - `peek` (~25dvh): menampilkan header + jarak/arah, peta 3D di atasnya tetap bebas digeser/putar.
 * - `full` (~68dvh): menampilkan seluruh profil Geohazard (scroll aktif).
 * - Swipe turun dari `full` -> `peek` (pin tetap ada); swipe turun dari `peek` -> `onClose` (hapus pin).
 */
export function Volcano3dInspectorSheet({
  snap,
  onSnapChange,
  onClose,
  children,
}: Volcano3dInspectorSheetProps) {
  const sheetRef = useRef<HTMLElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    startY: number;
    startOffsetPx: number;
    currentOffsetPx: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    moved: boolean;
    fromHandle: boolean;
    engaged: boolean;
    scrollTopAtStart: number;
  } | null>(null);

  const getVh = () =>
    typeof window !== "undefined" && window.innerHeight > 0
      ? window.innerHeight
      : 740;

  const snapOffsetPx = useCallback(
    (target: InspectorSheetSnap) =>
      target === "full" ? 0 : (INSPECTOR_PEEK_OFFSET_VH / 100) * getVh(),
    [],
  );

  const applyTransformPx = useCallback((offsetPx: number, animate: boolean) => {
    const el = sheetRef.current;
    if (!el) return;
    el.style.transition = animate
      ? "transform 280ms cubic-bezier(0.32, 0.72, 0, 1)"
      : "none";
    el.style.transform = `translate3d(0, ${offsetPx}px, 0)`;
  }, []);

  useEffect(() => {
    applyTransformPx(snapOffsetPx(snap), true);
  }, [snap, snapOffsetPx, applyTransformPx]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onResize = () => {
      if (dragRef.current) return;
      applyTransformPx(snapOffsetPx(snap), false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [snap, snapOffsetPx, applyTransformPx]);

  const beginDrag = useCallback(
    (clientY: number, fromHandle: boolean) => {
      const startOffsetPx = snapOffsetPx(snap);
      dragRef.current = {
        startY: clientY,
        startOffsetPx,
        currentOffsetPx: startOffsetPx,
        lastY: clientY,
        lastTime: performance.now(),
        velocityY: 0,
        moved: false,
        fromHandle,
        engaged: fromHandle,
        scrollTopAtStart: scrollRef.current?.scrollTop ?? 0,
      };
    },
    [snap, snapOffsetPx],
  );

  const updateDrag = useCallback(
    (clientY: number) => {
      const d = dragRef.current;
      if (!d) return;
      const now = performance.now();
      const dt = Math.max(1, now - d.lastTime);
      d.velocityY = (clientY - d.lastY) / dt;
      d.lastY = clientY;
      d.lastTime = now;

      const rawDy = clientY - d.startY;
      if (!d.engaged) {
        const scrollTop = scrollRef.current?.scrollTop ?? 0;
        const shouldEngagePeek = snap === "peek" && Math.abs(rawDy) > 6;
        const shouldEngageFull =
          snap === "full" &&
          d.scrollTopAtStart <= 0 &&
          scrollTop <= 0 &&
          rawDy > 8;
        if (shouldEngagePeek || shouldEngageFull) {
          d.engaged = true;
          d.startY = clientY;
        } else {
          return;
        }
      }

      const activeDy = clientY - d.startY;
      if (Math.abs(activeDy) > 4) d.moved = true;

      const rawOffset = d.startOffsetPx + activeDy;
      const clamped = rawOffset < 0 ? rawOffset * 0.25 : rawOffset;
      d.currentOffsetPx = clamped;
      applyTransformPx(clamped, false);
    },
    [snap, applyTransformPx],
  );

  const finishDrag = useCallback(
    (allowTapToggle: boolean) => {
      const d = dragRef.current;
      dragRef.current = null;
      if (!d || !d.engaged) return;

      if (!d.moved) {
        if (allowTapToggle) {
          onSnapChange(snap === "full" ? "peek" : "full");
        }
        return;
      }

      const vh = getVh();
      const peekPx = snapOffsetPx("peek");
      const deltaY = d.currentOffsetPx - d.startOffsetPx;

      if (snap === "peek") {
        // Swipe naik -> buka penuh; swipe turun -> tutup & hapus pin
        if (d.velocityY < -0.35 || deltaY < -36) {
          applyTransformPx(0, true);
          onSnapChange("full");
          return;
        }
        if (d.velocityY > 0.42 || deltaY > 68) {
          applyTransformPx((INSPECTOR_FULL_VH / 100) * vh + 40, true);
          window.setTimeout(() => onClose(), 170);
          return;
        }
        applyTransformPx(peekPx, true);
        return;
      }

      // Dari posisi `full`: swipe turun -> kembali ke `peek` (pin tetap ada di peta)
      if (d.velocityY > 0.35 || deltaY > 56) {
        applyTransformPx(peekPx, true);
        onSnapChange("peek");
        return;
      }
      applyTransformPx(0, true);
    },
    [snap, snapOffsetPx, applyTransformPx, onSnapChange, onClose],
  );

  return (
    <section
      ref={sheetRef}
      aria-label="Inspektor Titik Peta 3D"
      data-inspector-snap={snap}
      style={{
        height: `${INSPECTOR_FULL_VH}dvh`,
        transform: `translate3d(0, ${snap === "full" ? 0 : INSPECTOR_PEEK_OFFSET_VH}dvh, 0)`,
      }}
      className="absolute inset-x-0 bottom-0 z-30 flex flex-col overflow-hidden rounded-t-[28px] border-t border-white/20 bg-primary text-primary-foreground shadow-floating will-change-transform md:hidden"
    >
      {/* Handle Pill: tarik naik/turun atau ketuk untuk beralih bukaan kecil <-> besar */}
      <button
        type="button"
        aria-label={
          snap === "full"
            ? "Tarik turun atau ketuk untuk mengecilkan inspektor titik"
            : "Tarik naik atau ketuk untuk melihat detail kebencanaan lengkap"
        }
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          beginDrag(e.clientY, true);
        }}
        onPointerMove={(e) => {
          if (!dragRef.current?.fromHandle) return;
          updateDrag(e.clientY);
        }}
        onPointerUp={(e) => {
          if (!dragRef.current?.fromHandle) return;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          finishDrag(true);
        }}
        onPointerCancel={(e) => {
          if (!dragRef.current?.fromHandle) return;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          finishDrag(true);
        }}
        className="flex min-h-9 w-full shrink-0 cursor-grab touch-none flex-col items-center justify-center gap-1 pt-2 pb-1 active:cursor-grabbing"
      >
        <span
          aria-hidden="true"
          className="h-1.5 w-11 rounded-full bg-white/45"
        />
        {snap === "peek" && (
          <span className="text-[10px] font-bold tracking-wide text-white/80">
            Geser naik untuk detail kebencanaan
          </span>
        )}
      </button>

      {/* Isi Inspektor: scroll aktif saat `full`, terkunci saat `peek` agar swipe naik/turun mulus */}
      <div
        ref={scrollRef}
        onTouchStart={(e) => {
          const y = e.touches[0]?.clientY;
          if (y !== undefined) beginDrag(y, false);
        }}
        onTouchMove={(e) => {
          const y = e.touches[0]?.clientY;
          if (y !== undefined) updateDrag(y);
        }}
        onTouchEnd={() => finishDrag(false)}
        onTouchCancel={() => finishDrag(false)}
        className={cn(
          "min-h-0 flex-1 px-4 pb-6 pt-1",
          snap === "full"
            ? "overflow-y-auto overscroll-contain"
            : "overflow-hidden touch-none",
        )}
      >
        {children}
      </div>
    </section>
  );
}
