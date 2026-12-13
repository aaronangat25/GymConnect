import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";

import { getPrefersReducedMotion, usePrefersReducedMotion } from "../lib/motion";

export type RevealVariant =
  | "fade-up"
  | "curtain"
  | "scale-in"
  | "slide-right"
  | "slide-left";

export interface RevealOnScrollProps {
  children: ReactNode;
  className?: string;
  delayMs?: number;
  variant?: RevealVariant;
}

function getHiddenStyles(variant: RevealVariant): CSSProperties {
  switch (variant) {
    case "curtain":
      return {
        opacity: 0,
        transform: "translate3d(0, 16px, 0)",
      };
    case "scale-in":
      return {
        opacity: 0,
        transform: "translate3d(0, 12px, 0) scale(0.96)",
      };
    case "slide-right":
      return {
        opacity: 0,
        transform: "translate3d(-22px, 0, 0)",
      };
    case "slide-left":
      return {
        opacity: 0,
        transform: "translate3d(22px, 0, 0)",
      };
    case "fade-up":
    default:
      return {
        opacity: 0,
        transform: "translate3d(0, 20px, 0)",
      };
  }
}

function getVisibleStyles(): CSSProperties {
  return {
    opacity: 1,
    transform: "translate3d(0, 0, 0) scale(1)",
  };
}

export function RevealOnScroll({
  children,
  className = "",
  delayMs = 0,
  variant = "fade-up",
}: RevealOnScrollProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return getPrefersReducedMotion() || typeof IntersectionObserver === "undefined";
  });

  useEffect(() => {
    if (reducedMotion || visible) {
      setVisible(true);
      return;
    }

    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }

    // Reveal immediately if already within or scrolled above the viewport
    const initialRect = node.getBoundingClientRect();
    if (initialRect.top < window.innerHeight && initialRect.bottom > 0) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      {
        threshold: 0.01,
        rootMargin: "0px 0px -8px 0px",
      },
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [reducedMotion, visible]);

  const computedStyle: CSSProperties | undefined = reducedMotion
    ? undefined
    : {
        ...(visible ? getVisibleStyles() : getHiddenStyles(variant)),
        transitionProperty: "opacity, transform",
        transitionDuration: "720ms",
        transitionTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)",
        transitionDelay: delayMs > 0 ? `${delayMs}ms` : undefined,
      };

  return (
    <div ref={containerRef} style={computedStyle} className={className}>
      {children}
    </div>
  );
}
