import type { ApplicantImpactRow } from "@/features/recovery/selectors";

interface ApplicantImpactTabProps {
  rows: ApplicantImpactRow[];
}

export function ApplicantImpactTab({ rows }: ApplicantImpactTabProps) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left">
        <thead className="bg-surface-subtle">
          <tr className="text-table-header text-text-muted">
            <th className="px-3 py-2">Applicant / contractor</th>
            <th className="px-3 py-2">Inspection</th>
            <th className="px-3 py-2">Original window</th>
            <th className="px-3 py-2">Proposed window</th>
            <th className="px-3 py-2">Change</th>
            <th className="px-3 py-2">Notification</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.inspectionId} className="text-table-cell text-text-primary">
              <td className="px-3 py-2">{row.applicant}</td>
              <td className="px-3 py-2">{row.permitNumber}</td>
              <td className="px-3 py-2">{row.originalWindowLabel}</td>
              <td className="px-3 py-2">{row.proposedWindowLabel}</td>
              <td className="px-3 py-2">
                <span
                  className={
                    row.change === "Preserved"
                      ? "text-success"
                      : row.change === "Rescheduled"
                        ? "text-warning"
                        : "text-danger"
                  }
                >
                  {row.change}
                </span>
              </td>
              <td className="px-3 py-2 text-text-secondary">{row.notification}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
