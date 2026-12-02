import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { StatusBadge } from "@/components/StatusBadge";
import { viewQuery } from "@/features/p2/ProposalOutcome";
import { countResults, formatDateTime, runModeLabel } from "@/features/p2/proposal-view";
import { isTechnicalTestDecision, type P2ScheduleRun, type P2SupervisorDecision } from "@/types/p2";

interface HistoryScreenProps {
  runs: P2ScheduleRun[];
  selected: P2ScheduleRun | null;
  decisions: P2SupervisorDecision[];
  picker: ReactNode;
  /** The clicked run's proposal, shown right under its row. */
  details: ReactNode;
}

function DecisionBadge({ decision }: { decision: P2SupervisorDecision | undefined }) {
  if (!decision) return <StatusBadge label="Awaiting supervisor" tone="neutral" />;
  if (isTechnicalTestDecision(decision)) {
    return <StatusBadge label={decision.decision === "approved" ? "Technical test approval" : "Technical test rejection"} tone="info" />;
  }
  return decision.decision === "approved" ? <StatusBadge label="Approved" tone="success" /> : <StatusBadge label="Rejected" tone="danger" />;
}

export function Outcome({ run }: { run: P2ScheduleRun }) {
  if (!run.proposal) return <span className="text-text-muted">{run.state === "error" ? (run.errorMessage ?? "No proposal") : "—"}</span>;
  const c = countResults(run.proposal);
  return (
    <span>
      {c.assigned} assigned{c.rescheduled_next_available ? ` · ${c.rescheduled_next_available} next business days` : ""} · {c.unassigned} supervisor decision ·{" "}
      {c.needs_clarification} client input
    </span>
  );
}

export function HistoryScreen({ runs, selected, decisions, picker, details }: HistoryScreenProps) {
  const latestFor = (runId: string) => decisions.find((d) => d.runId === runId);

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-5">
      <div>
        <h1 className="text-page-title text-text-primary">Proposal History and Approval</h1>
        <p className="mt-1 text-body text-text-secondary">
          Every agent run is saved with the assumptions and absences it was given. Only a supervisor can approve or reject a proposal.
        </p>
      </div>
      {picker}

      <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-[var(--shadow-card)]">
        <table className="w-full text-left">
          <thead className="bg-surface-subtle">
            <tr className="text-table-header text-text-muted">
              <th className="px-3 py-2">Saved</th>
              <th className="px-3 py-2">Run</th>
              <th className="px-3 py-2">Absences used</th>
              <th className="px-3 py-2">Outcome</th>
              <th className="px-3 py-2">Supervisor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {runs.map((r) => (
              <Fragment key={r.runId}>
                <tr className={`align-top text-table-cell text-text-primary ${r.runId === selected?.runId ? "bg-surface-selected" : ""}`}>
                  <td className="whitespace-nowrap px-3 py-2">
                    {/* Opens this run's proposal right under the row; clicking the open row closes it. */}
                    <Link
                      href={r.runId === selected?.runId ? `/p2/history${viewQuery(r.scheduleDate, null)}` : `/p2/history${viewQuery(r.scheduleDate, r.runId)}#run-details`}
                      aria-expanded={r.runId === selected?.runId}
                      className="font-semibold text-primary hover:underline"
                    >
                      {formatDateTime(r.createdAt)}
                    </Link>
                  </td>
                  <td className="px-3 py-2">
                    {runModeLabel(r.mode)}
                    <div className="font-mono text-metadata text-text-muted">{r.runId}</div>
                  </td>
                  <td className="px-3 py-2">
                    {r.absenceEntries.length === 0 ? "None" : r.absenceEntries.map((a) => a.inspectorName ?? a.inspectorId).join(", ")}
                  </td>
                  <td className="px-3 py-2">
                    <Outcome run={r} />
                  </td>
                  <td className="px-3 py-2">{r.proposal ? <DecisionBadge decision={latestFor(r.runId)} /> : "—"}</td>
                </tr>
                {r.runId === selected?.runId && (
                  <tr>
                    <td colSpan={5} id="run-details" className="scroll-mt-4 bg-surface-subtle p-3">
                      {details}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {runs.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-text-muted">
                  No proposals saved for this date.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
