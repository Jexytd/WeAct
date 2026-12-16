"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/lib/use-media-query";
import type { AppRole } from "@/lib/roles";
import {
  TOUR_START_EVENT,
  positionTourCard,
  tourSteps,
  tourStorageKey,
  type TourRect,
} from "@/lib/product-tour";

const useIsoLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

type Measurement = {
  target: TourRect | null;
  card: { width: number; height: number };
  viewport: { width: number; height: number };
};

// Some targets exist twice (desktop sidebar and mobile header). The hidden copy
// has a zero-size rect, so pick the first one actually laid out.
function findVisibleTarget(name: string) {
  const nodes = document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`);

  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return node;
  }

  return null;
}

export function ProductTour({
  profileId,
  role,
}: {
  profileId: string;
  role: AppRole;
}) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  const layout = desktop ? "desktop" : "mobile";
  const steps = tourSteps(role, layout);
  const [mounted, setMounted] = useState(false);
  const [active, setActive] = useState(false);
  const [index, setIndex] = useState(0);
  const [computed, setComputed] = useState<Measurement | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const autoStartChecked = useRef(false);

  const safeIndex = Math.min(index, steps.length - 1);
  const step = steps[safeIndex];
  const isLast = safeIndex === steps.length - 1;

  useIsoLayoutEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted || autoStartChecked.current) return;

    const key = tourStorageKey(profileId);
    const frame = window.requestAnimationFrame(() => {
      autoStartChecked.current = true;

      let seen = false;

      try {
        seen = window.localStorage.getItem(key) !== null;
      } catch {
        seen = false;
      }

      if (seen) return;
      setIndex(0);
      setActive(true);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [mounted, profileId]);

  useEffect(() => {
    function start() {
      setIndex(0);
      setActive(true);
    }

    window.addEventListener(TOUR_START_EVENT, start);
    return () => window.removeEventListener(TOUR_START_EVENT, start);
  }, []);

  const close = useCallback(() => {
    try {
      window.localStorage.setItem(tourStorageKey(profileId), "done");
    } catch {
      // The tour can still be replayed from the account menu.
    }

    setActive(false);
    setComputed(null);
  }, [profileId]);

  useEffect(() => {
    if (!active) return;

    const card = cardRef.current;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    card?.focus({ preventScroll: true });

    const appRoot = document.querySelector<HTMLElement>("[data-app-root]");
    const previousAriaHidden = appRoot?.getAttribute("aria-hidden") ?? null;
    const previousOverflow = document.body.style.overflow;
    const previousPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;

    appRoot?.setAttribute("inert", "");
    appRoot?.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    return () => {
      appRoot?.removeAttribute("inert");
      if (previousAriaHidden === null) {
        appRoot?.removeAttribute("aria-hidden");
      } else {
        appRoot?.setAttribute("aria-hidden", previousAriaHidden);
      }
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;

      if (previous && document.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    cardRef.current?.focus({ preventScroll: true });
  }, [active, safeIndex]);

  useEffect(() => {
    if (!active) return;

    function keepFocus(event: FocusEvent) {
      const card = cardRef.current;
      if (!card) return;
      const target = event.target;
      if (target instanceof Node && !card.contains(target)) {
        card.focus({ preventScroll: true });
      }
    }

    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      close();
    }

    document.addEventListener("focusin", keepFocus);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("focusin", keepFocus);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [active, close]);

  useIsoLayoutEffect(() => {
    if (!active || !mounted) return;

    const card = cardRef.current;
    if (!card) return;
    const cardElement = card;

    const targetElement = step?.target ? findVisibleTarget(step.target) : null;

    function update() {
      const cardRect = cardElement.getBoundingClientRect();
      const targetRect = targetElement?.getBoundingClientRect() ?? null;
      const hasTarget =
        targetRect !== null && targetRect.width > 0 && targetRect.height > 0;

      setComputed({
        card: { width: cardRect.width, height: cardRect.height },
        viewport: { width: window.innerWidth, height: window.innerHeight },
        target: hasTarget
          ? {
              top: targetRect.top,
              left: targetRect.left,
              width: targetRect.width,
              height: targetRect.height,
            }
          : null,
      });
    }

    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);

    const observer = new ResizeObserver(update);
    observer.observe(card);
    if (targetElement) observer.observe(targetElement);

    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      observer.disconnect();
    };
  }, [active, mounted, step?.target, safeIndex, layout]);

  const position =
    computed && step
      ? positionTourCard({
          target: computed.target,
          card: computed.card,
          viewport: computed.viewport,
          preferred: step.preferred,
        })
      : null;

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }

    if (event.key === "ArrowRight") {
      event.preventDefault();
      if (!isLast) setIndex(safeIndex + 1);
      return;
    }

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (safeIndex > 0) setIndex(safeIndex - 1);
      return;
    }

    if (event.key !== "Tab") return;

    const card = cardRef.current;
    if (!card) return;

    const focusable = Array.from(
      card.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.offsetParent !== null);

    if (focusable.length === 0) {
      event.preventDefault();
      card.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const current = document.activeElement;

    if (event.shiftKey && (current === first || current === card)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  }

  if (!mounted || !active || !step) return null;

  const spotlight = computed?.target
    ? {
        top: computed.target.top - 6,
        left: computed.target.left - 6,
        width: computed.target.width + 12,
        height: computed.target.height + 12,
      }
    : null;

  return createPortal(
    <>
      <div aria-hidden="true" className="fixed inset-0 z-[60]" />

      {spotlight ? (
        <div
          key="spotlight"
          aria-hidden="true"
          data-tour-spotlight
          className="pointer-events-none fixed z-[61] rounded-[10px] motion-safe:transition-[top,left,width,height] motion-safe:duration-200"
          style={{
            ...spotlight,
            outline: "2px solid #e8d3a8",
            outlineOffset: 0,
            boxShadow: "0 0 0 9999px rgba(18, 32, 26, 0.55)",
          }}
        />
      ) : (
        <div
          key="overlay"
          aria-hidden="true"
          className="fixed inset-0 z-[61]"
          style={{ backgroundColor: "rgba(18, 32, 26, 0.55)" }}
        />
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-tour-title"
        aria-describedby="product-tour-body"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        style={{
          top: position?.top ?? 0,
          left: position?.left ?? 0,
          opacity: position ? 1 : 0,
          pointerEvents: position ? "auto" : "none",
          paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))",
        }}
        className="fixed z-[70] w-[22rem] max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-card px-5 pt-5 text-card-foreground shadow-[0_18px_48px_-20px_rgba(23,58,45,0.55)] focus:outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-muted-foreground tnum">
              Langkah {safeIndex + 1} dari {steps.length}
            </p>
            <h2
              id="product-tour-title"
              className="mt-1 font-heading text-lg leading-snug font-semibold text-foreground"
            >
              {step.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Tutup tur"
            className="-mt-1.5 -mr-1.5 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <p
          id="product-tour-body"
          className="mt-2 text-sm leading-relaxed text-muted-foreground"
        >
          {step.body}
        </p>

        <div
          className="mt-4 h-1 overflow-hidden rounded-full bg-muted"
          aria-hidden="true"
        >
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-200"
            style={{
              width: `${((safeIndex + 1) / steps.length) * 100}%`,
            }}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!isLast ? (
            <button
              type="button"
              onClick={close}
              className="inline-flex min-h-11 items-center rounded-md px-2 text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Lewati tur
            </button>
          ) : null}

          <div className="ml-auto flex items-center gap-2">
            {safeIndex > 0 ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => setIndex(Math.max(0, safeIndex - 1))}
                className="px-3"
              >
                Kembali
              </Button>
            ) : null}

            {isLast ? (
              <Button type="button" onClick={close} className="px-3">
                {step.cta ?? "Selesai"}
              </Button>
            ) : (
              <Button
                type="button"
                onClick={() => setIndex(safeIndex + 1)}
                className="px-3"
              >
                {safeIndex === 0 ? "Mulai tur" : "Lanjut"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
