"use client";

import { CircleCheck, TriangleAlert } from "lucide-react";
import type { StatusSummary } from "@/features/operations/selectors";

interface StatusSummaryStripProps {
  summary: StatusSummary;
}

export function StatusSummaryStrip({ summary }: StatusSummaryStripProps) {
  const Icon = summary.icon === "success" ? CircleCheck : TriangleAlert;
  const iconColorClass = summary.icon === "success" ? "text-success" : "text-warning";

  function handleActionClick() {
    document
      .getElementById(summary.action.target)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="flex h-12 items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <Icon size={20} strokeWidth={1.75} className={`shrink-0 ${iconColorClass}`} />
        <div className="min-w-0 truncate">
          <span className="text-body-strong text-text-primary">{summary.headline}</span>
          <span className="text-body text-text-secondary"> — {summary.detail}</span>
        </div>
      </div>
      <button
        type="button"
        onClick={handleActionClick}
        className="shrink-0 text-body-strong text-primary hover:underline"
      >
        {summary.action.label}
      </button>
    </div>
  );
}
