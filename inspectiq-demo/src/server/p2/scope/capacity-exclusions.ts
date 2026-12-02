import type { P2Inspection, P2ScheduleRun, P2ScopeExclusion, P2ScopeManifest } from "@/types/p2";

export const CAPACITY_EXCEPTION_REASON =
  "No safe qualified-inspector window exists within the current POC shift, travel, and duration assumptions.";

/**
 * Builds the POC scope manifest body from a validated, finalised proposal: its
 * "unassigned" decisions — the agent's own capacity conclusions — become
 * capacity-exception exclusions, copied verbatim with their evidence. This is
 * a fixed scope selection recorded for the POC, not a scheduling decision:
 * nothing is re-evaluated, and `needs_clarification` items stay in scope.
 *
 * Throws if an excluded InspectionNo is not in the current source data.
 */
export function buildCapacityScope(
  run: P2ScheduleRun,
  source: { inspections: P2Inspection[]; workbookSha256: string },
  fromWorkbookSha256: string | null,
  excludedAt: string,
): Omit<P2ScopeManifest, "version" | "createdAt"> {
  const proposal = run.proposal;
  if (!proposal || run.state !== "completed") throw new Error(`Run ${run.runId} has no finalised proposal.`);
  const byNo = new Map(source.inspections.map((i) => [i.inspectionNo, i]));
  const unassigned = proposal.assignments.filter((a) => a.result === "unassigned");
  const missing = unassigned.filter((a) => !byNo.has(a.inspectionNo)).map((a) => a.inspectionNo);
  if (missing.length) throw new Error(`These inspections are not in the current source data: ${missing.join(", ")}.`);

  const exclusions: P2ScopeExclusion[] = unassigned.map((a) => {
    const src = byNo.get(a.inspectionNo)!;
    const item = proposal.unresolvedItems.find((u) => u.inspectionNo === a.inspectionNo);
    return {
      inspectionNo: a.inspectionNo,
      category: "capacity_exception",
      reason: CAPACITY_EXCEPTION_REASON,
      originalRunId: run.runId,
      originalScheduleDate: run.scheduleDate,
      excludedAt,
      sourceEvidence: {
        sourceRow: `${src.sourceRef.sheet} row ${src.sourceRef.row}`,
        requiredDiscipline: a.requiredDiscipline,
        qualifiedInspectorsConsidered: a.unassignedEvidence?.qualifiedInspectorsConsidered ?? [],
        availableWindowsChecked: a.unassignedEvidence?.availableWindowsChecked ?? [],
        agentReason: a.reason ?? item?.issue ?? a.reasonCode ?? null,
        agentReferences: a.sourceRefs ?? a.evidence ?? [],
      },
    };
  });

  const count = (result: string) => proposal.assignments.filter((a) => a.result === result).length;
  return {
    note: `Capacity exceptions excluded from future POC scheduling runs: the agent's "unassigned" decisions in validated run ${run.runId}. Source records are unchanged.`,
    sourceWorkbookSha256: source.workbookSha256,
    sourceInspectionCount: source.inspections.length,
    exclusions,
    derivedFrom: {
      runId: run.runId,
      scheduleDate: run.scheduleDate,
      workbookSha256: fromWorkbookSha256,
      assigned: count("assigned"),
      unassigned: count("unassigned"),
      needsClarification: count("needs_clarification"),
    },
  };
}
