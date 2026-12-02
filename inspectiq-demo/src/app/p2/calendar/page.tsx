import { CheckCircle2, Download } from "lucide-react";
import { buildDayCalendar } from "@/features/p2/calendar";
import { DayCalendar } from "@/features/p2/DayCalendar";
import {
  applyInterventions,
  buildInterventionQueue,
  describeIntervention,
  INTERVENTION_PAGE_ENABLED,
  INTERVENTION_STATUS,
  openInterventionCount,
} from "@/features/p2/interventions";
import { InterventionLink } from "@/features/p2/InterventionLink";
import { NoProposal } from "@/features/p2/ProposalOutcome";
import { scheduleViewLabel } from "@/features/p2/proposal-view";
import { getP2Repository } from "@/server/p2/repository";
import { loadProposalStatusContext } from "@/server/p2/schedule-export";
import { loadP2ViewContext, type P2SearchParams } from "@/server/p2/view-context";

export const dynamic = "force-dynamic";

/** "Wednesday, September 23, 2026" */
function longDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** Day calendar of the current proposal: bookings, travel, free time, absences, and the five-business-day window. */
export default async function P2CalendarPage({ searchParams }: { searchParams: Promise<P2SearchParams> }) {
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
  const repository = getP2Repository();
  const ctx = await loadP2ViewContext(repository, params);
  if (!ctx.run?.proposal) {
    return (
      <div className="mx-auto flex max-w-[1280px] flex-col gap-5">
        <NoProposal date={ctx.date} runState={ctx.run?.state} />
      </div>
    );
  }
  const [absences, approval] = await Promise.all([repository.listAbsences(), loadProposalStatusContext(repository, ctx.run)]);
  const viewLabel = scheduleViewLabel(ctx.decisions[0]?.decision);
  // Supervisor actions are shown on top of the agent's proposal (display only; the stored proposal is unchanged).
  const facts = await repository.interventionFacts(ctx.run);
  const items = buildInterventionQueue(facts);
  const overlay = applyInterventions(ctx.run, facts.interventions);
  const supervisorOverrides = Object.fromEntries(
    [...overlay.overrides.values()]
      .filter((x) => x.action === "assign_manually" || x.action === "reschedule_manually")
      .map((x) => [x.inspectionNo, { exception: x.exception, text: `${describeIntervention(x)} — ${x.reason}` }]),
  );
  const model = buildDayCalendar({
    interventionOpen: INTERVENTION_PAGE_ENABLED ? items.filter((i) => i.status === INTERVENTION_STATUS.open).map((i) => i.inspectionNo) : [],
    supervisorOverrides,
    run: overlay.run,
    day: one(params.day),
    selectedInspectionNo: one(params.sel),
    lookup: ctx.lookup,
    absences,
    ...approval,
  });
  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-surface px-6 py-5 shadow-[var(--shadow-card)]">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-page-title text-nav-bg">Inspection Schedule</h1>
            {/* Always say which schedule this is: approved, pending the supervisor, or (opened from History) rejected. */}
            <span
              aria-label="Schedule status"
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                viewLabel.tone === "success" ? "bg-success-bg text-success" : viewLabel.tone === "danger" ? "bg-danger-bg text-danger" : "bg-warning-bg text-warning"
              }`}
            >
              {viewLabel.tone === "success" && <CheckCircle2 size={13} strokeWidth={2.25} />}
              {viewLabel.label}
            </span>
          </div>
          <p className="mt-1 text-body text-text-secondary">{longDate(model.day)}</p>
        </div>
        <a
          href={`/api/p2/runs/${encodeURIComponent(ctx.run.runId)}/export`}
          download
          className="flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-[14px] font-semibold text-white shadow-sm hover:bg-primary-hover"
        >
          <Download size={18} strokeWidth={2} />
          Export Schedule (Excel)
        </a>
      </header>
      <InterventionLink active={openInterventionCount(items)} date={ctx.run.scheduleDate} runId={ctx.run.runId} />
      <DayCalendar model={model} base={{ date: ctx.run.scheduleDate, run: ctx.run.runId }} />
    </div>
  );
}
