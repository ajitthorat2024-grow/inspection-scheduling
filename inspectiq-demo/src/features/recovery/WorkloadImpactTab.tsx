import { UtilizationBar } from "@/components/UtilizationBar";
import { DISTRICT_LABELS } from "@/types";
import type { WorkloadImpactRow } from "@/features/recovery/selectors";

interface WorkloadImpactTabProps {
  rows: WorkloadImpactRow[];
}

const RISK_TEXT_CLASS: Record<WorkloadImpactRow["risk"], string> = {
  Low: "text-success",
  Medium: "text-warning",
  High: "text-danger",
};

export function WorkloadImpactTab({ rows }: WorkloadImpactTabProps) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left">
        <thead className="bg-surface-subtle">
          <tr className="text-table-header text-text-muted">
            <th className="px-3 py-2">Inspector</th>
            <th className="px-3 py-2">City</th>
            <th className="px-3 py-2">Before workload</th>
            <th className="px-3 py-2">Added work</th>
            <th className="px-3 py-2">New utilization</th>
            <th className="px-3 py-2">Travel change</th>
            <th className="px-3 py-2">Risk</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.inspectorId} className="text-table-cell text-text-primary">
              <td className="px-3 py-2">{row.name}</td>
              <td className="px-3 py-2">{DISTRICT_LABELS[row.district]}</td>
              <td className="px-3 py-2">{row.beforeUtilization}%</td>
              <td className="px-3 py-2">{row.addedMinutes} min</td>
              <td className="px-3 py-2">
                <div className="flex items-center gap-2">
                  <UtilizationBar utilization={row.newUtilization} widthPx={80} />
                  <span>{row.newUtilization}%</span>
                </div>
              </td>
              <td className="px-3 py-2">+{row.travelChangeMinutes} min</td>
              <td className={`px-3 py-2 ${RISK_TEXT_CLASS[row.risk]}`}>{row.risk}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
