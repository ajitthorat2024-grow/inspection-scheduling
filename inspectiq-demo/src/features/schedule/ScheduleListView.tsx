"use client";

import { StatusBadge, type StatusTone } from "@/components/StatusBadge";
import { DISTRICT_LABELS } from "@/types";
import type { InspectionStatus } from "@/types";
import type { ScheduleListRow } from "@/features/schedule/selectors";

const STATUS_TONE: Record<InspectionStatus, StatusTone> = {
  Scheduled: "neutral",
  Requested: "neutral",
  InProgress: "info",
  Completed: "success",
  AtRisk: "warning",
  Delayed: "warning",
  Unassigned: "danger",
};

const RISK_TONE: Record<string, StatusTone> = {
  "At risk": "warning",
  Delayed: "warning",
  Unassigned: "danger",
  "On track": "success",
};

export function ScheduleListView({
  rows,
  onRowClick,
}: {
  rows: ScheduleListRow[];
  onRowClick?: (inspectionId: string) => void;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-surface px-6 py-10 text-center">
        <p className="text-body-strong text-text-primary">No inspections match the current filters.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full min-w-[1160px] text-left">
        <thead>
          <tr className="h-9 border-b border-border text-metadata text-text-muted">
            <th className="px-3 font-semibold">Time</th>
            <th className="px-3 font-semibold">Permit / inspection</th>
            <th className="px-3 font-semibold">Address</th>
            <th className="px-3 font-semibold">City</th>
            <th className="px-3 font-semibold">Inspector</th>
            <th className="px-3 font-semibold">Window start</th>
            <th className="px-3 font-semibold">Window end</th>
            <th className="px-3 font-semibold">Duration</th>
            <th className="px-3 font-semibold">Priority</th>
            <th className="px-3 font-semibold">Status</th>
            <th className="px-3 font-semibold">Risk</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.inspectionId}
              onClick={() => onRowClick?.(row.inspectionId)}
              className={`h-12 border-b border-border last:border-b-0 hover:bg-surface-subtle ${onRowClick ? "cursor-pointer" : ""}`}
            >
              <td className="px-3 text-body text-text-secondary">{row.time}</td>
              <td className="px-3">
                <p className="text-body-strong text-text-primary">{row.inspectionTypeName}</p>
                <p className="text-metadata text-text-muted">{row.permitNumber}</p>
              </td>
              <td className="px-3 text-body text-text-secondary">{row.address}</td>
              <td className="px-3 text-body text-text-secondary">{DISTRICT_LABELS[row.district]}</td>
              <td className="px-3 text-body text-text-secondary">{row.inspectorName}</td>
              <td className="px-3 text-body text-text-secondary">{row.windowStartLabel}</td>
              <td className="px-3 text-body text-text-secondary">{row.windowEndLabel}</td>
              <td className="px-3 text-body text-text-secondary">{row.durationLabel}</td>
              <td className="px-3 text-body text-text-secondary">{row.priority}</td>
              <td className="px-3">
                <StatusBadge label={row.status} tone={STATUS_TONE[row.status]} />
              </td>
              <td className="px-3">
                <StatusBadge label={row.riskLabel} tone={RISK_TONE[row.riskLabel] ?? "neutral"} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
