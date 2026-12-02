"use client";

import { getStrategyShortLabel } from "@/features/recovery/selectors";
import type { RecoveryStrategy } from "@/types";

interface StrategyCardProps {
  strategy: RecoveryStrategy;
  selected: boolean;
  recommended: boolean;
  footerNote: string;
  onSelect: () => void;
  onWhyRecommended?: () => void;
}

export function StrategyCard({
  strategy,
  selected,
  recommended,
  footerNote,
  onSelect,
  onWhyRecommended,
}: StrategyCardProps) {
  const label = getStrategyShortLabel(strategy.id);

  return (
    <div
      role="radio"
      aria-checked={selected}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`flex h-[204px] cursor-pointer flex-col rounded-lg border-2 p-4 transition-colors ${
        selected ? "border-primary bg-surface-selected" : "border-border bg-surface hover:border-border-strong"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-label text-text-secondary">{label}</p>
          <p className="text-section-title text-text-primary">{strategy.label}</p>
        </div>
        <div className="flex items-center gap-2">
          {recommended && (
            <span className="inline-flex h-[22px] items-center rounded-full bg-success-bg px-2 text-[11px] font-[650] text-success">
              Recommended
            </span>
          )}
          <span
            className={`mt-0.5 h-4 w-4 shrink-0 rounded-full border-2 ${
              selected ? "border-primary bg-primary" : "border-border-strong"
            }`}
          />
        </div>
      </div>

      <p className="mt-2 text-body text-text-secondary">{strategy.objective}</p>

      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
        <Metric label="Same-day" value={`${strategy.impact.sameDayCompleted}/${strategy.impact.totalAffected}`} />
        <Metric label="Rescheduled" value={String(strategy.impact.rescheduled)} />
        <Metric label="Travel" value={`${strategy.impact.totalAddedTravelMinutes} min`} />
        <Metric
          label="Overtime risk"
          value={strategy.impact.overtimeRiskCount > 0 ? `${strategy.impact.overtimeRiskCount} inspector${strategy.impact.overtimeRiskCount === 1 ? "" : "s"}` : "Low"}
        />
      </div>

      <div className="mt-auto flex items-center justify-between pt-2">
        <p className="text-metadata text-text-muted">{footerNote}</p>
        {recommended && onWhyRecommended && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onWhyRecommended();
            }}
            className="text-metadata text-primary hover:underline"
          >
            Why recommended?
          </button>
        )}
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-metadata text-text-muted">{label}</p>
      <p className="text-body-strong text-text-primary">{value}</p>
    </div>
  );
}
