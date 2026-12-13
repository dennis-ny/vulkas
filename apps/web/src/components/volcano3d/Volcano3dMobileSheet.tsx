import { type ReactNode, useCallback, useRef } from "react";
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
