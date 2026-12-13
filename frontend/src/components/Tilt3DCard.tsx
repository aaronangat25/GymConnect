import { type PointerEvent as ReactPointerEvent, type ReactNode, useRef, useState } from "react";

import { usePrefersReducedMotion } from "../lib/motion";

export interface Tilt3DCardProps {
  children: ReactNode;
  className?: string;
  maxTiltDeg?: number;
  sheenTone?: "dark" | "light";
}

interface TiltState {
  rotateX: number;
  rotateY: number;
  glowX: number;
  glowY: number;
  active: boolean;
}

const INITIAL_TILT: TiltState = {
  rotateX: 0,
  rotateY: 0,
  glowX: 50,
  glowY: 50,
  active: false,
};

export function Tilt3DCard({
  children,
  className = "",
  maxTiltDeg = 6,
  sheenTone = "dark",
}: Tilt3DCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [tilt, setTilt] = useState<TiltState>(INITIAL_TILT);

  function canTilt(event: ReactPointerEvent<HTMLDivElement>): boolean {
    if (reducedMotion || event.pointerType === "touch") return false;
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia("(pointer: fine)").matches;
    }
    return true;
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    if (!canTilt(event)) return;
    const node = cardRef.current;
    if (!node) return;

    const rect = node.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const px = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const py = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));

    const rotateY = (px - 0.5) * 2 * maxTiltDeg;
    const rotateX = (0.5 - py) * 2 * maxTiltDeg;

    setTilt({
      rotateX,
      rotateY,
      glowX: Math.round(px * 100),
      glowY: Math.round(py * 100),
      active: true,
    });
  }

  function handlePointerLeave(): void {
    setTilt(INITIAL_TILT);
  }

  const sheenBackground =
    sheenTone === "dark"
      ? `radial-gradient(360px circle at ${tilt.glowX}% ${tilt.glowY}%, rgba(255, 90, 31, 0.14), rgba(255, 255, 255, 0.05) 45%, transparent 72%)`
      : `radial-gradient(360px circle at ${tilt.glowX}% ${tilt.glowY}%, rgba(255, 90, 31, 0.09), rgba(17, 17, 17, 0.03) 45%, transparent 72%)`;

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={
        reducedMotion
          ? undefined
          : {
              transform: `perspective(1100px) rotateX(${tilt.rotateX.toFixed(2)}deg) rotateY(${tilt.rotateY.toFixed(2)}deg)`,
            }
      }
      className={`relative transition-transform duration-300 ease-out will-change-transform ${className}`}
    >
      {children}
      <div
        aria-hidden="true"
        style={{ background: sheenBackground }}
        className={`pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300 ${
          tilt.active && !reducedMotion ? "opacity-100" : "opacity-0"
        }`}
      />
    </div>
  );
}
