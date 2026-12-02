import type { P2ProposalStatus, P2RunMode, P2RunState, P2ScheduleRun } from "@/types/p2";

/** List-row view of a run, without the (large) assignment arrays. */
export interface P2RunSummary {
  runId: string;
  scheduleDate: string;
  createdAt: string;
  updatedAt: string;
  state: P2RunState;
  errorMessage: string | null;
  mode: P2RunMode;
  previousRunId: string | null;
  proposalStatus: P2ProposalStatus | null;
  totalInspections: number;
  decidedInspections: number;
  absenceCount: number;
  /** Scoped runs (absence recovery): how many inspections were reopened, and how many of those the agent has re-decided. */
  reopenedInspections: number | null;
  redecidedInspections: number | null;
  lastLogMessage: string | null;
  /** When processing started (trace start, else creation) and finished (null while running). */
  startedAt: string;
  finishedAt: string | null;
}

export function toRunSummary(run: P2ScheduleRun): P2RunSummary {
  return {
    runId: run.runId,
    scheduleDate: run.scheduleDate,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
    state: run.state,
    errorMessage: run.errorMessage,
    mode: run.mode ?? "initial",
    previousRunId: run.previousRunId,
    proposalStatus: run.proposal?.status ?? null,
    totalInspections: run.totalInspections,
    decidedInspections: new Set(run.draftAssignments.map((a) => a.inspectionNo)).size,
    absenceCount: run.absenceEntries.length,
    reopenedInspections: run.revisionScope ? run.revisionScope.affectedInspectionNos.length : null,
    redecidedInspections: run.revisionScope
      ? (() => {
          const reopened = new Set(run.revisionScope!.affectedInspectionNos);
          return new Set(run.draftAssignments.filter((a) => reopened.has(a.inspectionNo)).map((a) => a.inspectionNo)).size;
        })()
      : null,
    lastLogMessage: run.log.at(-1)?.message ?? null,
    startedAt: run.trace?.startedAt ?? run.createdAt,
    finishedAt:
      run.state === "preparing_source_data" || run.state === "agent_reviewing" ? null : (run.trace?.finishedAt ?? run.updatedAt),
  };
}
