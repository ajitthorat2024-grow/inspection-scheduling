import Link from "next/link";
import { HistoryScreen, Outcome } from "@/features/p2/HistoryScreen";
import { P2DecisionForm } from "@/features/p2/P2DecisionForm";
import { approvalBlockSummary, buildInterventionQueue, INTERVENTION_PAGE_ENABLED, openInterventionCount } from "@/features/p2/interventions";
import { InterventionLink } from "@/features/p2/InterventionLink";
import { viewQuery } from "@/features/p2/ProposalOutcome";
import { RunResultSection } from "@/features/p2/RunResultSection";
import { SupervisorOverrides } from "@/features/p2/SupervisorOverrides";
import { getP2Repository } from "@/server/p2/repository";
import { loadP2ViewContext, type P2SearchParams } from "@/server/p2/view-context";

export const dynamic = "force-dynamic";

export default async function P2HistoryPage({ searchParams }: { searchParams: Promise<P2SearchParams> }) {
  const repository = getP2Repository();
  const params = await searchParams;
  const ctx = await loadP2ViewContext(repository, params);
  const [runs, decisions] = await Promise.all([ctx.date ? repository.listRuns(ctx.date) : [], repository.listDecisions()]);
  // Only the run the supervisor clicked opens, showing the proposal they reviewed.
  const selected = params.run ? ctx.run : null;
  const decision = selected ? (decisions.find((d) => d.runId === selected.runId) ?? null) : null;
  // For an absence recovery: the proposal it started from.
  const baseline = selected?.revisionScope ? (await repository.getRun(selected.revisionScope.baselineRunId))?.proposal : null;

  // Open Intervention Required items of the selected proposal: approval is blocked while any are open.
  const items = selected?.proposal ? buildInterventionQueue(await repository.interventionFacts(selected)) : [];
  const openInterventions = openInterventionCount(items);

  let details = null;
  if (selected && !selected.proposal) {
    details = <p className="text-table-cell text-text-secondary">This run did not finish a proposal, so there was nothing to approve.</p>;
  } else if (selected?.proposal) {
    details = (
      <div className="flex flex-col gap-3">
        {selected.revisionScope ? (
          <RunResultSection
            run={selected}
            inspectorNames={ctx.lookup.inspectors}
            baselineAssignments={baseline?.assignments}
            decision={decision}
          />
        ) : (
          <p className="text-table-cell text-text-primary">
            Initial schedule of the whole day: <Outcome run={selected} />.{" "}
            <Link href={`/p2/calendar${viewQuery(selected.scheduleDate, selected.runId)}`} className="text-primary hover:underline">
              See it on the calendar
            </Link>
          </p>
        )}
        <SupervisorOverrides items={items} approved={decision?.decision === "approved"} />
        {selected.state === "completed" && decision?.decision !== "approved" && (
          <div className="rounded-md border border-border bg-surface p-3">
            <P2DecisionForm
              runId={selected.runId}
              openInterventions={INTERVENTION_PAGE_ENABLED ? openInterventions : 0}
              date={selected.scheduleDate}
              blockedMessage={INTERVENTION_PAGE_ENABLED ? (approvalBlockSummary(items)?.message ?? null) : null}
            />
          </div>
        )}
      </div>
    );
  }

  // The current proposal's queue (or the selected one's, when a proposal is opened).
  const linkRun = selected?.proposal ? selected : ctx.run?.proposal ? ctx.run : null;
  const linkItems = linkRun === selected ? items : linkRun ? buildInterventionQueue(await repository.interventionFacts(linkRun)) : [];
  return (
    <HistoryScreen
      runs={runs}
      selected={selected}
      decisions={decisions}
      picker={linkRun ? <InterventionLink active={openInterventionCount(linkItems)} date={linkRun.scheduleDate} runId={linkRun.runId} /> : null}
      details={details}
    />
  );
}
