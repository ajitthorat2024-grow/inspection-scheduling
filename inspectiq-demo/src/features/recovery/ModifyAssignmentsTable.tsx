"use client";

import { useState } from "react";
import {
  buildDraftAssignmentsByInspector,
  getEligibleInspectorOptions,
  recalculateAssignment,
} from "@/features/recovery/selectors";
import { getInspection } from "@/data/inspections";
import { getInspectionType } from "@/data/inspection-types";
import type { AssignmentChange } from "@/types";

interface ModifyAssignmentsTableProps {
  assignments: AssignmentChange[];
  onChange: (assignments: AssignmentChange[]) => void;
}

export function ModifyAssignmentsTable({ assignments, onChange }: ModifyAssignmentsTableProps) {
  const [showIneligible, setShowIneligible] = useState(false);

  function handleSelect(inspectionId: string, newInspectorId: string | null) {
    const track = buildDraftAssignmentsByInspector(assignments, inspectionId);
    const updated = recalculateAssignment(inspectionId, newInspectorId, track);
    onChange(assignments.map((a) => (a.inspectionId === inspectionId ? updated : a)));
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-body text-text-secondary">
          Eligible inspectors are shown first. Ineligible options are disabled with the exact reason.
        </p>
        <label className="flex items-center gap-2 text-body text-text-secondary">
          <input
            type="checkbox"
            checked={showIneligible}
            onChange={(e) => setShowIneligible(e.target.checked)}
            className="h-4 w-4 rounded border-border-strong text-primary"
          />
          Show ineligible inspectors
        </label>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-left">
          <thead className="bg-surface-subtle">
            <tr className="text-table-header text-text-muted">
              <th className="px-3 py-2">Inspection</th>
              <th className="px-3 py-2">Proposed inspector</th>
              <th className="px-3 py-2">Added travel</th>
              <th className="px-3 py-2">Window result</th>
              <th className="px-3 py-2">Notice</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {assignments.map((change) => {
              const inspection = getInspection(change.inspectionId)!;
              const type = getInspectionType(inspection.inspectionType);
              const track = buildDraftAssignmentsByInspector(assignments, change.inspectionId);
              const options = getEligibleInspectorOptions(change.inspectionId, track, false);
              const visibleOptions = showIneligible ? options : options.filter((o) => o.eligible);

              return (
                <tr key={change.inspectionId} className="text-table-cell text-text-primary">
                  <td className="px-3 py-2">
                    <div>{inspection.permitNumber}</div>
                    <div className="text-metadata text-text-muted">{type.name}</div>
                  </td>
                  <td className="px-3 py-2">
                    <select
                      value={change.newInspectorId ?? ""}
                      onChange={(e) => handleSelect(change.inspectionId, e.target.value || null)}
                      className="h-9 w-full rounded-md border border-border-strong bg-surface px-2 text-[13px]"
                    >
                      <option value="">Unresolved</option>
                      {visibleOptions.map((option) => (
                        <option
                          key={option.inspectorId}
                          value={option.inspectorId}
                          disabled={!option.eligible}
                        >
                          {option.name}
                          {!option.eligible ? ` — ${option.reasons[0]}` : ""}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2">{change.addedTravelMinutes} min</td>
                  <td className="px-3 py-2">
                    <span className={change.windowPreserved ? "text-success" : "text-warning"}>
                      {change.windowPreserved ? "Preserved" : "Rescheduled"}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-metadata">
                    {change.newInspectorId ? (
                      (() => {
                        const chosen = options.find((o) => o.inspectorId === change.newInspectorId);
                        if (chosen && chosen.resultingUtilization >= 85) {
                          return (
                            <span className="text-warning">
                              Places {chosen.name} at {chosen.resultingUtilization}% utilization, above
                              the preferred 85% threshold.
                            </span>
                          );
                        }
                        return <span className="text-info-text">Plan remains valid.</span>;
                      })()
                    ) : (
                      <span className="text-danger">Unresolved — no inspector assigned.</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
