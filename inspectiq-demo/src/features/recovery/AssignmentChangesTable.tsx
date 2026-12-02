"use client";

import { useState } from "react";
import type { AssignmentChangeRow } from "@/features/recovery/selectors";

interface AssignmentChangesTableProps {
  rows: AssignmentChangeRow[];
}

export function AssignmentChangesTable({ rows }: AssignmentChangesTableProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left">
        <thead className="bg-surface-subtle">
          <tr className="text-table-header text-text-muted">
            <th className="px-3 py-2">Inspection</th>
            <th className="px-3 py-2">Time window</th>
            <th className="px-3 py-2">Previous</th>
            <th className="px-3 py-2">Proposed</th>
            <th className="px-3 py-2">New ETA</th>
            <th className="px-3 py-2">Impact</th>
            <th className="px-3 py-2">Reason</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => {
            const isRescheduled = row.impactLabel !== "On time";
            const expanded = expandedId === row.inspectionId;
            return (
              <tr
                key={row.inspectionId}
                className={`text-table-cell text-text-primary ${isRescheduled ? "border-l-[3px] border-l-warning" : ""}`}
              >
                <td className="px-3 py-2">
                  <div>{row.permitNumber}</div>
                  <div className="text-metadata text-text-muted">{row.typeName}</div>
                </td>
                <td className="px-3 py-2">{row.windowLabel}</td>
                <td className="px-3 py-2">{row.previousInspectorName}</td>
                <td className="px-3 py-2">{row.proposedInspectorName}</td>
                <td className="px-3 py-2">{row.newEtaLabel}</td>
                <td className="px-3 py-2">
                  <span className={isRescheduled ? "text-warning" : "text-success"}>{row.impactLabel}</span>
                </td>
                <td className="px-3 py-2">
                  <div>{row.topReason}</div>
                  {row.reasons.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : row.inspectionId)}
                      className="text-metadata text-primary hover:underline"
                    >
                      {expanded ? "Hide reasoning" : "View reasoning"}
                    </button>
                  )}
                  {expanded && (
                    <ul className="mt-1 list-inside list-disc text-metadata text-text-secondary">
                      {row.reasons.map((reason, i) => (
                        <li key={i}>{reason}</li>
                      ))}
                    </ul>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
