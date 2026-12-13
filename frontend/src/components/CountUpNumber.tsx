import { useEffect, useRef, useState } from "react";

import { getPrefersReducedMotion, usePrefersReducedMotion } from "../lib/motion";

export interface CountUpNumberProps {
  value: number;
  durationMs?: number;
  formatter?: (val: number) => string;
  className?: string;
}

const DEFAULT_FORMATTER = (val: number): string =>
  Math.round(val).toLocaleString("en-PH");

export function CountUpNumber({
  value,
  durationMs = 700,
  formatter = DEFAULT_FORMATTER,
  className = "",
}: CountUpNumberProps) {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [hasEntered, setHasEntered] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return getPrefersReducedMotion() || typeof IntersectionObserver === "undefined";
  });
  const [displayValue, setDisplayValue] = useState<number>(() =>
    getPrefersReducedMotion() ? value : 0,
  );
  const currentValueRef = useRef<number>(getPrefersReducedMotion() ? value : 0);

  useEffect(() => {
    if (reducedMotion || hasEntered) {
      setHasEntered(true);
      return;
    }

    const node = spanRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setHasEntered(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setHasEntered(true);
            observer.disconnect();
            break;
          }
        }
      },
      {
        threshold: 0.2,
        rootMargin: "0px 0px -24px 0px",
      },
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [reducedMotion, hasEntered]);

  useEffect(() => {
    if (reducedMotion) {
      currentValueRef.current = value;
      setDisplayValue(value);
      return;
    }

    if (!hasEntered) {
      return;
    }

    const startValue = currentValueRef.current;
    const delta = value - startValue;
    if (delta === 0 || durationMs <= 0) {
      currentValueRef.current = value;
      setDisplayValue(value);
      return;
    }

    let rafId = 0;
    let startTime: number | null = null;

    const tick = (timestamp: number): void => {
      if (startTime === null) {
        startTime = timestamp;
      }
      const elapsed = timestamp - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Ease-out cubic for silky deceleration
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextValue = startValue + delta * eased;

      currentValueRef.current = nextValue;
      setDisplayValue(nextValue);

      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        currentValueRef.current = value;
        setDisplayValue(value);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [value, durationMs, hasEntered, reducedMotion]);

  return (
    <span ref={spanRef} className={`tabular-nums ${className}`}>
      {formatter(reducedMotion ? value : displayValue)}
    </span>
  );
}
