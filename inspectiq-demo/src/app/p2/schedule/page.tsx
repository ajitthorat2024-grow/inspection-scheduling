import { InterventionLink } from "@/features/p2/InterventionLink";
import { approvalBlockSummary, buildInterventionQueue, INTERVENTION_PAGE_ENABLED, openInterventionCount } from "@/features/p2/interventions";
import { NoProposal } from "@/features/p2/ProposalOutcome";
import { SupervisorOverrides } from "@/features/p2/SupervisorOverrides";
import { PendingRecoveryPanel } from "@/features/p2/PendingRecoveryPanel";
import { getP2Repository } from "@/server/p2/repository";
import { loadP2ViewContext, type P2SearchParams } from "@/server/p2/view-context";
import { ScheduleRunControls } from "@/app/p2/schedule/run-controls";

export const dynamic = "force-dynamic";

/** Schedule: the scheduling-agent actions (initial schedule, absence recovery, Stop, approval, absences). */
export default async function P2SchedulePage({ searchParams }: { searchParams: Promise<P2SearchParams> }) {
  const repository = getP2Repository();
  const ctx = await loadP2ViewContext(repository, await searchParams);
  // A finished absence recovery that the supervisor has not decided yet (whatever run the URL names).
  const current = ctx.date ? await repository.getCurrentProposalRun(ctx.date) : null;
  const pending =
    current?.mode === "absence_revision" && current.proposal && (await repository.listDecisions(current.runId)).length === 0 ? current : null;
  const baseline = pending?.revisionScope ? (await repository.getRun(pending.revisionScope.baselineRunId))?.proposal : null;
  // Intervention Required items of the shown proposal (approval is blocked while any are open).
  const facts = ctx.run?.proposal ? await repository.interventionFacts(ctx.run) : null;
  const items = facts ? buildInterventionQueue(facts) : [];
  const approved = ctx.decisions[0]?.decision === "approved";
  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-5">
      {ctx.run?.proposal && <InterventionLink active={openInterventionCount(items)} date={ctx.run.scheduleDate} runId={ctx.run.runId} />}
      <ScheduleRunControls ctx={ctx} approvalShownBelow={pending !== null} />
      {!ctx.run?.proposal && <NoProposal date={ctx.date} runState={ctx.run?.state} onSchedulePage />}
      {pending && (
        <PendingRecoveryPanel
          run={pending}
          inspectorNames={ctx.lookup.inspectors}
          baselineAssignments={baseline?.assignments}
          {...(await (async () => {
            const pf = pending.runId === ctx.run?.runId && facts ? facts : await repository.interventionFacts(pending);
            const pi = pending.runId === ctx.run?.runId ? items : buildInterventionQueue(pf);
            // While the Intervention Required page is hidden, open items do not block approval.
            return INTERVENTION_PAGE_ENABLED
              ? { openInterventions: openInterventionCount(pi), blockedMessage: approvalBlockSummary(pi)?.message ?? null }
              : { openInterventions: 0, blockedMessage: null };
          })())}
        />
      )}
      <SupervisorOverrides items={items} approved={approved} />
    </div>
  );
}
