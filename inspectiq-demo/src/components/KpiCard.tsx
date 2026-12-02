import Link from "next/link";
import type { ReactNode } from "react";

interface KpiCardProps {
  label: string;
  value: ReactNode;
  href?: string;
  /** A short line under the value. */
  caption?: string;
  /** "lg": a taller card with a larger value (dashboard headline numbers). */
  size?: "md" | "lg";
}

export function KpiCard({ label, value, href, caption, size = "md" }: KpiCardProps) {
  const large = size === "lg";
  const content = (
    <div className="flex h-full flex-col justify-center">
      <span className={large ? "text-[15px] font-semibold text-text-secondary" : "text-label text-text-secondary"}>{label}</span>
      <span className={large ? "mt-2 text-[40px] font-[650] leading-none text-text-primary" : "text-page-title mt-1 text-text-primary"}>{value}</span>
      {caption && <span className="mt-2 text-metadata text-text-muted">{caption}</span>}
    </div>
  );

  const baseClassName = `${large ? "h-[150px] px-6" : "h-[88px] px-4"} rounded-lg border border-border bg-surface shadow-[var(--shadow-card)]`;

  if (href) {
    return (
      <Link
        href={href}
        className={`${baseClassName} block cursor-pointer transition-colors hover:border-border-strong`}
      >
        {content}
      </Link>
    );
  }

  return <div className={baseClassName}>{content}</div>;
}
