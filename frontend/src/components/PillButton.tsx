import { ArrowRight } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";

export type PillVariant = "light" | "dark" | "accent";

const BASE_PILL_CLASSES =
  "group inline-flex min-h-11 items-center gap-3 rounded-full pl-2 pr-5 py-1.5 text-sm font-medium tracking-[-0.01em] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A1F] focus-visible:ring-offset-2 disabled:opacity-50";

const VARIANT_CLASSES: Record<PillVariant, { container: string; badge: string }> = {
  light: {
    container: "bg-white text-[#111111] hover:bg-[#F4F4F2] focus-visible:ring-offset-[#0A0A0A]",
    badge: "bg-[#111111] text-white",
  },
  dark: {
    container: "bg-[#0A0A0A] text-white hover:bg-[#222222] focus-visible:ring-offset-[#F4F4F2]",
    badge: "bg-white text-[#0A0A0A]",
  },
  accent: {
    container:
      "bg-[#FF5A1F] text-white shadow-[0_8px_24px_rgba(255,90,31,0.28)] hover:bg-[#E64B12] focus-visible:ring-offset-[#0A0A0A]",
    badge: "bg-white text-[#FF5A1F]",
  },
};

export interface PillButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  variant?: PillVariant;
  children: ReactNode;
}

export function PillButton({
  variant = "dark",
  className = "",
  children,
  type = "button",
  ...rest
}: PillButtonProps) {
  const styles = VARIANT_CLASSES[variant];

  return (
    <button
      type={type}
      className={`${BASE_PILL_CLASSES} ${styles.container} ${className}`}
      {...rest}
    >
      <span
        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-transform duration-200 group-hover:translate-x-0.5 ${styles.badge}`}
        aria-hidden="true"
      >
        <ArrowRight className="h-3.5 w-3.5" />
      </span>
      <span>{children}</span>
    </button>
  );
}

export interface PillLinkProps {
  variant?: PillVariant;
  href?: string;
  to?: string;
  className?: string;
  onClick?: () => void;
  children: ReactNode;
}

export function PillLink({
  variant = "dark",
  href,
  to,
  className = "",
  onClick,
  children,
}: PillLinkProps) {
  const styles = VARIANT_CLASSES[variant];
  const combinedClass = `${BASE_PILL_CLASSES} ${styles.container} ${className}`;

  const content = (
    <>
      <span
        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-transform duration-200 group-hover:translate-x-0.5 ${styles.badge}`}
        aria-hidden="true"
      >
        <ArrowRight className="h-3.5 w-3.5" />
      </span>
      <span>{children}</span>
    </>
  );

  if (to) {
    return (
      <Link to={to} onClick={onClick} className={combinedClass}>
        {content}
      </Link>
    );
  }

  return (
    <a href={href ?? "#"} onClick={onClick} className={combinedClass}>
      {content}
    </a>
  );
}
