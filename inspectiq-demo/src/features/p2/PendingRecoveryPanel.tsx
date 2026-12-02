import Link from "next/link";
import { P2DecisionForm } from "@/features/p2/P2DecisionForm";
import { viewQuery } from "@/features/p2/ProposalOutcome";
import { formatDateTime } from "@/features/p2/proposal-view";
import { RunResultSection } from "@/features/p2/RunResultSection";
import type { P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

/**
 * Bottom of the Schedule page, only while a finished absence recovery awaits
 * the supervisor: what it changed, and Approve / Reject. It disappears as soon
 * as the supervisor decides (the page reloads its data). Display only.
 */
export function PendingRecoveryPanel({
  run,
  inspectorNames,
  baselineAssignments,
  openInterventions = 0,
  blockedMessage = null,
}: {
  run: P2ScheduleRun;
  inspectorNames: Record<string, string | null>;
  baselineAssignments?: P2ProposedAssignment[];
  /** Open Intervention Required items (approval is blocked while any are open). */
  openInterventions?: number;
  /** Why approval is blocked, by category. */
  blockedMessage?: string | null;
}) {
  const scope = run.revisionScope;
  const affected = new Set(scope?.affectedInspectionNos ?? []);
  const decided = (run.proposal?.assignments ?? []).filter((a) => affected.has(a.inspectionNo));
  const count = (...results: P2ProposedAssignment["result"][]) => decided.filter((a) => results.includes(a.result)).length;
  const absent = run.absenceEntries
    .filter((a) => scope?.absentInspectorIds.includes(a.inspectorId))
    .map((a) => a.inspectorName ?? inspectorNames[a.inspectorId] ?? a.inspectorId);
  const stats: [string, string | number][] = [
    ["Absent inspector", [...new Set(absent)].join(", ") || "—"],
    ["Affected inspections", affected.size],
    ["Reassigned", count("assigned")],
    ["Moved to next business day", count("rescheduled_next_available")],
    ["Needs clarification", count("needs_clarification", "unassigned")],
    ["Proposal created", formatDateTime(run.createdAt)],
  ];

  return (
    <section aria-label="Pending Absence Recovery Proposal" className="rounded-xl border-2 border-warning/50 bg-surface p-5 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-section-title text-nav-bg">Pending Absence Recovery Proposal</h2>
          <span className="rounded-full bg-warning-bg px-2.5 py-0.5 text-[12px] font-semibold text-warning">Supervisor approval required</span>
        </div>
        <Link href={`/p2/history${viewQuery(run.scheduleDate, run.runId)}#run-details`} className="text-table-cell font-semibold text-primary hover:underline">
          View full proposal details
        </Link>
      </div>
      <dl className="mt-4 grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-lg border border-border bg-surface-subtle px-3 py-2">
            <dt className="text-metadata text-text-secondary">{label}</dt>
            <dd className="mt-0.5 text-[15px] font-semibold text-text-primary">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-metadata text-text-muted">
        Proposal <span className="font-mono">{run.runId}</span>. Nothing is sent to Accela or applicants; it takes effect only once you approve it.
      </p>
      <div className="mt-3 max-w-xl">
        <P2DecisionForm runId={run.runId} openInterventions={openInterventions} date={run.scheduleDate} blockedMessage={blockedMessage} />
      </div>
      <div className="mt-5">
        <RunResultSection run={run} inspectorNames={inspectorNames} baselineAssignments={baselineAssignments} />
      </div>
    </section>
  );
}
