import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";

export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;
export const SheetPortal = DialogPrimitive.Portal;

export const SheetOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(function SheetOverlay({ className, ...props }, ref) {
  return (
    <DialogPrimitive.Overlay
      ref={ref}
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-[#0F0B2C]/85 transition-opacity data-[state=closed]:opacity-0 data-[state=open]:opacity-100",
        className,
      )}
      {...props}
    />
  );
});

const sheetVariants = cva(
  "fixed z-50 flex flex-col gap-4 bg-card text-card-foreground shadow-floating focus:outline-none",
  {
    variants: {
      side: {
        bottom:
          "inset-x-0 bottom-0 max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-[28px] px-5 pb-6 pt-2 will-change-transform",
        top: "inset-x-0 top-0 max-h-[85dvh] overflow-y-auto rounded-b-[28px] p-5",
        left: "inset-y-0 left-0 h-full w-4/5 max-w-sm rounded-r-[24px] p-5",
        right: "inset-y-0 right-0 h-full w-4/5 max-w-md rounded-l-[24px] p-5",
      },
    },
    defaultVariants: {
      side: "bottom",
    },
  },
);

export interface SheetContentProps
  extends React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>,
    VariantProps<typeof sheetVariants> {
  showCloseButton?: boolean;
}

const DISMISS_DISTANCE_PX = 96;
const DISMISS_VELOCITY_PX_MS = 0.45;

export function SheetContent({
  side = "bottom",
  className,
  children,
  showCloseButton = true,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onTouchCancel,
  ...props
}: SheetContentProps) {
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const overlayRef = React.useRef<HTMLDivElement | null>(null);
  const closeBtnRef = React.useRef<HTMLButtonElement | null>(null);
  const dragRef = React.useRef<{
    startY: number;
    currentDy: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    engaged: boolean;
    fromHandle: boolean;
    scrollTopAtStart: number;
  } | null>(null);

  const isBottom = side === "bottom";

  const applyDragOffset = React.useCallback((dy: number, animate: boolean) => {
    const el = contentRef.current;
    const ov = overlayRef.current;
    if (!el) return;
    const clampedDy = Math.max(0, dy);
    el.style.transition = animate
      ? "transform 240ms cubic-bezier(0.32, 0.72, 0, 1)"
      : "none";
    el.style.transform = `translate3d(0, ${clampedDy}px, 0)`;

    if (ov) {
      const h = el.offsetHeight || 400;
      const ratio = Math.max(0.15, 1 - clampedDy / (h * 1.1));
      ov.style.transition = animate ? "opacity 240ms ease-out" : "none";
      ov.style.opacity = String(ratio);
    }
  }, []);

  const finishDrag = React.useCallback(() => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d || !d.engaged) return;

    const shouldDismiss =
      d.currentDy > DISMISS_DISTANCE_PX ||
      (d.currentDy > 24 && d.velocityY > DISMISS_VELOCITY_PX_MS);

    if (shouldDismiss) {
      const el = contentRef.current;
      const targetY = (el?.offsetHeight || 500) + 40;
      applyDragOffset(targetY, true);
      window.setTimeout(() => {
        closeBtnRef.current?.click();
      }, 180);
    } else {
      applyDragOffset(0, true);
    }
  }, [applyDragOffset]);

  const beginDrag = React.useCallback(
    (clientY: number, fromHandle: boolean) => {
      if (!isBottom) return;
      dragRef.current = {
        startY: clientY,
        currentDy: 0,
        lastY: clientY,
        lastTime: performance.now(),
        velocityY: 0,
        engaged: fromHandle,
        fromHandle,
        scrollTopAtStart: contentRef.current?.scrollTop ?? 0,
      };
    },
    [isBottom],
  );

  const updateDrag = React.useCallback(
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
        const currentScrollTop = contentRef.current?.scrollTop ?? 0;
        if (d.scrollTopAtStart <= 0 && currentScrollTop <= 0 && dy > 8) {
          d.engaged = true;
          d.startY = clientY;
        } else {
          return;
        }
      }

      const activeDy = Math.max(0, clientY - d.startY);
      d.currentDy = activeDy;
      applyDragOffset(activeDy, false);
    },
    [applyDragOffset],
  );

  return (
    <SheetPortal>
      <SheetOverlay ref={overlayRef} />
      <DialogPrimitive.Content
        ref={contentRef}
        data-slot="sheet-content"
        className={cn(sheetVariants({ side }), className)}
        onTouchStart={(e) => {
          onTouchStart?.(e);
          if (!isBottom) return;
          const y = e.touches[0]?.clientY;
          if (y !== undefined) {
            beginDrag(y, false);
          }
        }}
        onTouchMove={(e) => {
          onTouchMove?.(e);
          if (!isBottom) return;
          const y = e.touches[0]?.clientY;
          if (y !== undefined) {
            updateDrag(y);
          }
        }}
        onTouchEnd={(e) => {
          onTouchEnd?.(e);
          if (isBottom) finishDrag();
        }}
        onTouchCancel={(e) => {
          onTouchCancel?.(e);
          if (isBottom) finishDrag();
        }}
        {...props}
      >
        {isBottom && (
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
            className="mx-auto flex w-full shrink-0 cursor-grab touch-none items-center justify-center py-2 active:cursor-grabbing"
          >
            <span
              aria-hidden="true"
              className="h-1.5 w-11 rounded-full bg-[#E2E0EC]"
            />
          </div>
        )}
        {children}
        {/* Tombol Close tersembunyi untuk trigger penutupan dari gesture swipe-down */}
        <DialogPrimitive.Close
          ref={closeBtnRef}
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
        />
        {showCloseButton && (
          <DialogPrimitive.Close
            aria-label="Tutup panel"
            className="absolute right-4 top-4 inline-flex size-10 cursor-pointer items-center justify-center rounded-full bg-muted text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </SheetPortal>
  );
}

export function SheetHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1 pr-10 text-left", className)}
      {...props}
    />
  );
}

export function SheetFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 pt-2", className)}
      {...props}
    />
  );
}

export function SheetTitle({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="sheet-title"
      className={cn(
        "text-[24px] font-extrabold leading-[1.2] tracking-[-0.02em]",
        className,
      )}
      {...props}
    />
  );
}

export function SheetDescription({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-[13px] font-medium text-muted-foreground", className)}
      {...props}
    />
  );
}
