import { buildInterventionQueue, dashboardCounts, openInterventionCount } from "@/features/p2/interventions";
import { InterventionLink } from "@/features/p2/InterventionLink";
import { P2WorkspaceScreen } from "@/features/p2/P2WorkspaceScreen";
import { ScopeSummary } from "@/features/p2/ScopeSummary";
import { getP2Repository } from "@/server/p2/repository";
import { loadP2ViewContext, type P2SearchParams } from "@/server/p2/view-context";

// Reads the local P2 collections on every request — never baked in at build time.
export const dynamic = "force-dynamic";

export default async function P2WorkspacePage({ searchParams }: { searchParams: Promise<P2SearchParams> }) {
  const repository = getP2Repository();
  const [summary, ctx] = await Promise.all([
    repository.getSourceSummary(),
    searchParams.then((params) => loadP2ViewContext(repository, params)),
  ]);

  const items = ctx.run?.proposal ? buildInterventionQueue(await repository.interventionFacts(ctx.run)) : null;
  return (
    <P2WorkspaceScreen
      summary={summary}
      picker={items && ctx.run ? <InterventionLink active={openInterventionCount(items)} date={ctx.run.scheduleDate} runId={ctx.run.runId} /> : null}
      scopeCards={
        summary && ctx.date ? (
          <ScopeSummary
            scope={ctx.scope}
            proposal={ctx.run?.proposal ?? null}
            lookup={ctx.lookup}
            counts={items && ctx.run?.proposal ? dashboardCounts(ctx.run.proposal.assignments, items, ctx.decisions[0]?.decision === "approved") : undefined}
          />
        ) : null
      }
    />
  );
}
