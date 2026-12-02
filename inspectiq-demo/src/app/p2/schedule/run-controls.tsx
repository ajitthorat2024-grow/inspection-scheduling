import { P2RunControls } from "@/features/p2/P2RunControls";
import { getAbsenceRecoveryStatus, getExistingProposal } from "@/server/p2/absence-recovery";
import { schedulingWindow } from "@/server/p2/business-days";
import { getP2Repository } from "@/server/p2/repository";
import type { P2ViewContext } from "@/server/p2/view-context";

/** Scheduling-agent actions for the Proposed Schedule page: initial schedule, absence recovery, and absences. */
export async function ScheduleRunControls({ ctx, approvalShownBelow = false }: { ctx: P2ViewContext; approvalShownBelow?: boolean }) {
  if (!ctx.date) return null;
  const repository = getP2Repository();
  // The schedule date plus its five-business-day search window: absences on any of these days affect a run.
  const windowDays = [ctx.date, ...schedulingWindow(ctx.date).searchDays];
  const [allAbsences, inspectors, recovery, existingProposal] = await Promise.all([
    repository.listAbsences(),
    repository.getKnownInspectors(),
    getAbsenceRecoveryStatus(repository, ctx.date),
    getExistingProposal(repository, ctx.date),
  ]);
  const absences = allAbsences.filter((a) => windowDays.includes(a.date));
  const excludedToday = (ctx.scope?.exclusions ?? []).filter((e) => ctx.lookup.inspections[e.inspectionNo] !== undefined).length;
  const activeRun = ctx.runs.find((r) => r.state === "preparing_source_data" || r.state === "agent_reviewing") ?? null;

  return (
    <P2RunControls
      key={`${activeRun?.runId ?? "idle"}|${recovery.affectedInspectionNos.length}|${absences.length}`}
      date={ctx.date}
      dates={windowDays}
      activeRun={activeRun}
      absences={absences}
      inspectors={inspectors}
      recovery={recovery}
      inScopeCount={ctx.sourceInspectionCount - excludedToday}
      existingProposal={existingProposal}
      lastRun={ctx.runs[0] ?? null}
      approvalShownBelow={approvalShownBelow}
    />
  );
}
