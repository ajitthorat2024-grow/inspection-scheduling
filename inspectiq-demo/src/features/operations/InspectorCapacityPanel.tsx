import Link from "next/link";
import { UtilizationBar } from "@/components/UtilizationBar";
import { StatusBadge } from "@/components/StatusBadge";
import type { InspectorCapacityRow } from "@/features/operations/selectors";
import { DISTRICT_LABELS } from "@/types";
import type { InspectorStatus } from "@/types";

interface InspectorCapacityPanelProps {
  rows: InspectorCapacityRow[];
}

const STATUS_TONE: Record<InspectorStatus, "success" | "info" | "warning" | "danger" | "neutral"> = {
  Available: "success",
  OnRoute: "info",
  Inspecting: "info",
  Break: "warning",
  Absent: "danger",
  OffDuty: "neutral",
};

export function InspectorCapacityPanel({ rows }: InspectorCapacityPanelProps) {
  return (
    <div
      id="inspector-capacity-panel"
      className="flex flex-1 flex-col rounded-lg border border-border bg-surface"
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <span className="text-panel-title text-text-primary">Inspector capacity</span>
        <span className="text-label text-text-secondary">All cities</span>
      </div>

      <ul className="flex-1 divide-y divide-border overflow-y-auto">
        {rows.map((row) => (
          <li key={row.id} className="flex gap-3 px-4 py-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-selected text-[11px] font-[650] text-primary">
              {row.avatar}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-body-strong truncate text-text-primary" title={row.name}>
                  {row.name}
                </p>
                <StatusBadge label={row.status} tone={STATUS_TONE[row.status]} />
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className="text-metadata shrink-0 text-text-muted">
                  {DISTRICT_LABELS[row.district]}
                </p>
                <div className="flex items-center gap-2">
                  <UtilizationBar utilization={row.utilization} widthPx={72} />
                  <span className="w-8 text-right text-metadata text-text-secondary">
                    {row.utilization}%
                  </span>
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <div className="border-t border-border px-4 py-2.5">
        <Link href="/inspectors" className="text-body-strong text-primary hover:underline">
          View all inspectors
        </Link>
      </div>
    </div>
  );
}
