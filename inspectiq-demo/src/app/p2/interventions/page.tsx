import { InterventionQueue } from "@/features/p2/InterventionQueue";
import { notFound } from "next/navigation";
import { approvalBlockSummary, buildInterventionQueue, INTERVENTION_PAGE_ENABLED, openInterventionCount } from "@/features/p2/interventions";
import { NoProposal } from "@/features/p2/ProposalOutcome";
import { P2_INTERVENTION_CATEGORIES } from "@/types/p2";
import { getP2Repository } from "@/server/p2/repository";
import { loadP2ViewContext, type P2SearchParams } from "@/server/p2/view-context";

export const dynamic = "force-dynamic";

/** Intervention Required: items of the shown proposal that need a supervisor decision. */
export default async function P2InterventionsPage({ searchParams }: { searchParams: Promise<P2SearchParams> }) {
  if (!INTERVENTION_PAGE_ENABLED) notFound();
  const repository = getP2Repository();
  const params = await searchParams;
  const ctx = await loadP2ViewContext(repository, params);
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const category = one(params.category);
  const status = one(params.status);
  if (!ctx.run?.proposal) {
    return (
      <div className="mx-auto flex max-w-[1280px] flex-col gap-5">
        <h1 className="text-page-title text-text-primary">Intervention Required</h1>
        <NoProposal date={ctx.date} runState={ctx.run?.state} />
      </div>
    );
  }
  const facts = await repository.interventionFacts(ctx.run);
  const items = buildInterventionQueue(facts);
  const decision = ctx.decisions[0]?.decision ?? null;
  const active = openInterventionCount(items);
  const blocked = approvalBlockSummary(items);
  const inspectors = (await repository.getKnownInspectors()).map((k) => ({ inspectorId: k.inspectorId, inspectorName: k.inspectorName }));
  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
      <h1 className="flex items-center gap-3 text-page-title text-text-primary">
        Intervention Required
        <span data-testid="active-count" className={`rounded-full px-2.5 py-0.5 text-[14px] font-bold ${active > 0 ? "bg-danger text-white" : "bg-success-bg text-success"}`}>
          {active} active
        </span>
      </h1>
      {blocked && decision === null && <p className="rounded-md border border-danger/50 bg-danger-bg px-3 py-2 text-table-cell font-semibold text-danger">{blocked.message}</p>}
      {decision && (
        <p className="rounded-md bg-neutral-bg px-3 py-2 text-table-cell text-text-secondary">
          This proposal is {decision}. Only source data can be corrected; the agent then re-schedules that inspection in a new proposal.
        </p>
      )}
      <InterventionQueue runId={ctx.run.runId} scheduleDate={ctx.run.scheduleDate} items={items} inspectors={inspectors} actionsAllowed={decision === null}
        initialCategory={category && (P2_INTERVENTION_CATEGORIES as readonly string[]).includes(category) ? category : "all"}
        initialStatus={status === "all" || status === "resolved" || status === "open" ? status : items.some((i) => i.group !== null) ? "all" : "open"}
      />
    </div>
  );
}
