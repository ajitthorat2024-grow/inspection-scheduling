"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

interface AccordionSectionProps {
  title: string;
  count?: number;
  defaultOpen?: boolean;
  children: ReactNode;
}

export function AccordionSection({
  title,
  count,
  defaultOpen = true,
  children,
}: AccordionSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between bg-surface-subtle px-4 py-3 text-left"
      >
        <span className="text-section-title text-text-primary">
          {title}
          {typeof count === "number" ? ` (${count})` : ""}
        </span>
        <ChevronDown
          size={16}
          strokeWidth={1.75}
          className={`text-text-secondary transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && <div className="bg-surface px-4 py-3">{children}</div>}
    </div>
  );
}
