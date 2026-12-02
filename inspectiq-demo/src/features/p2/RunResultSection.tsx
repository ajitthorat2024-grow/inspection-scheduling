import { Fragment } from "react";
import { formatDuration } from "@/features/p2/duration";
import { formatDateTime } from "@/features/p2/proposal-view";
import { WhyButton } from "@/features/p2/WhyButton";
import type { P2ProposedAssignment, P2ScheduleRun, P2SupervisorDecision } from "@/types/p2";

const RESULT_TEXT: Record<P2ProposedAssignment["result"], string> = {
  assigned: "Reassigned today",
  rescheduled_next_available: "Proposed for a later business day",
  unassigned: "Requires supervisor decision",
  needs_clarification: "Needs client input",
};

/**
 * Display only: replaces INSPECTOR_IDs the agent wrote in its note with the
 * inspectors' full names. The saved note is not changed.
 */
export function withInspectorNames(text: string, names: Record<string, string | null>): string {
  return text.replace(/\b[A-Z][A-Z0-9]{3,}\b/g, (token) => names[token] ?? token);
}

/**
 * Result of the latest absence recovery, shown at the bottom of the Propose
 * Schedule page: what happened to each affected inspection, grouped by the
 * absent inspector who held it. Reads the saved proposals only.
 */
export function RunResultSection({
  run,
  inspectorNames,
  baselineAssignments = [],
  decision = null,
}: {
  run: P2ScheduleRun;
  inspectorNames: Record<string, string | null>;
  /** The proposal the recovery started from: who held each affected inspection, and when. */
  baselineAssignments?: P2ProposedAssignment[];
  /** The supervisor's decision on this proposal, when shown after review (History & approval). */
  decision?: Pick<P2SupervisorDecision, "decision" | "decidedAt"> | null;
}) {
  const decided = decision ? `${decision.decision === "approved" ? "Approved" : "Rejected"} by the supervisor on ${formatDateTime(decision.decidedAt)}` : null;
  const reopened = run.revisionScope?.affectedInspectionNos ?? [];
  const before = new Map(baselineAssignments.map((a) => [a.inspectionNo, a]));
  const slot = (a: P2ProposedAssignment | undefined) => (a?.startTime ? `${a.proposedDate ?? run.scheduleDate} ${a.startTime}–${a.endTime}` : "—");
  const changed = (run.proposal?.assignments ?? []).filter((a) => reopened.includes(a.inspectionNo));
  const count = (...results: P2ProposedAssignment["result"][]) => changed.filter((a) => results.includes(a.result)).length;
  const name = (id: string | null) => (id ? (inspectorNames[id] ?? id) : "—");
  const started = run.trace?.startedAt ?? run.createdAt;
  const finished = run.trace?.finishedAt ?? run.updatedAt;
  const absent = run.absenceEntries.filter((a) => run.revisionScope?.absentInspectorIds.includes(a.inspectorId));

  // Group by the absent inspector who held each inspection before the recovery.
  const groups = new Map<string, P2ProposedAssignment[]>();
  for (const a of changed) {
    const key = before.get(a.inspectionNo)?.proposedInspectorId ?? "";
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }

  return (
    <section aria-label="Absence recovery result" className="rounded-lg border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
      <h2 className="text-section-title text-text-primary">Absence recovery result</h2>
      <p className="mt-1 text-table-cell text-text-primary">
        A <strong>new proposal</strong> is saved (<span className="font-mono">{run.runId}</span>) · took{" "}
        {formatDuration(Date.parse(finished) - Date.parse(started))}.
        {absent.length > 0 && ` Absent: ${absent.map((a) => a.inspectorName ?? a.inspectorId).join(", ")}.`} Only the {reopened.length} affected inspections
        were re-decided; the rest are unchanged.{" "}
        {decided
          ? `${decided}. Nothing is sent to Accela or applicants.`
          : "Nothing is sent to Accela or applicants — it takes effect only once you approve it."}
      </p>
      <h3 className="mt-3 text-label text-text-secondary">
        What happened to the {reopened.length} affected inspections: {count("assigned")} reassigned today · {count("rescheduled_next_available")} later business
        day · {count("unassigned", "needs_clarification")} unresolved
      </h3>
      <div className="mt-2 overflow-x-auto rounded-md border border-border">
        <table className="w-full text-left text-table-cell">
          <thead className="bg-surface-subtle">
            <tr className="text-table-header text-text-muted">
              <th className="w-12 px-2 py-1.5">S.No.</th>
              <th className="px-2 py-1.5">Inspection</th>
              <th className="px-2 py-1.5">Outcome</th>
              <th className="px-2 py-1.5">Suggested Inspector</th>
              <th className="px-2 py-1.5">Current schedule</th>
              <th className="px-2 py-1.5">Suggested schedule</th>
              <th className="px-2 py-1.5">
                Suggestion by agent (
                {decided
                  ? `${decision!.decision === "approved" ? "Approved" : "Rejected"} by the supervisor`
                  : "Not yet approved, supervisor approval is required."}
                )
              </th>
            </tr>
          </thead>
          <tbody>
            {[...groups].map(([absentId, rows]) => (
              <Fragment key={absentId || "unknown"}>
                <tr className="bg-neutral-bg">
                  <th colSpan={7} scope="rowgroup" className="px-2 py-1.5 text-left font-semibold text-text-primary">
                    Absent inspector: {absentId ? name(absentId) : "Not recorded"} · {rows.length} inspection{rows.length === 1 ? "" : "s"}
                  </th>
                </tr>
                {rows.map((a, i) => (
                  <tr key={a.inspectionNo} className="border-t border-border align-top">
                    <td className="px-2 py-1.5 tabular-nums">{i + 1}</td>
                    <td className="px-2 py-1.5 font-mono">{a.inspectionNo}</td>
                    <td className="px-2 py-1.5">{RESULT_TEXT[a.result]}</td>
                    <td className="px-2 py-1.5">{name(a.proposedInspectorId)}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-text-secondary">{slot(before.get(a.inspectionNo))}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 font-semibold">{slot(a)}</td>
                    <td className="min-w-[220px] px-2 py-1.5 text-text-secondary">
                      {withInspectorNames(a.changeFromPreviousProposal ?? a.changeNote ?? "—", inspectorNames)}
                      <WhyButton runId={run.runId} inspectionNo={a.inspectionNo} question="Why this decision?" />
                    </td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
