import { KpiCard } from "@/components/KpiCard";
import type { DashboardCounts } from "@/features/p2/interventions";
import { countResults } from "@/features/p2/proposal-view";
import type { P2DisplayLookup } from "@/features/p2/decision-text";
import type { P2ScheduleProposal, P2ScopeManifest, P2ScopeExclusion } from "@/types/p2";

/** The scope exclusions that belong to the selected date's source inspections. */
export function exclusionsForDate(scope: P2ScopeManifest | null, lookup: P2DisplayLookup): P2ScopeExclusion[] {
  return (scope?.exclusions ?? []).filter((e) => lookup.inspections[e.inspectionNo] !== undefined);
}

/**
 * POC scope banner and cards. Counts come from the stored scope manifest and
 * the selected proposal; when no proposal is selected, the scheduled and
 * clarification counts come from the validated run the manifest records.
 */
export function ScopeSummary({
  scope,
  proposal,
  interventionOpen = null,
  interventionHref,
  counts,
  futureHref,
}: {
  scope: P2ScopeManifest | null;
  proposal: P2ScheduleProposal | null;
  /** Open Intervention Required items (supervisor decisions needed) of the shown proposal. */
  interventionOpen?: number | null;
  /** The Intervention Required page for this proposal (the whole card links there). */
  interventionHref?: string;
  /** Counts in which each inspection is counted once (from the intervention queue); overrides the raw result counts. */
  counts?: DashboardCounts;
  /** Intervention Required filtered to the later-day moves (the future-days card links there). */
  futureHref?: string;
  /** Kept for callers; the dashboard cards no longer need source lookups. */
  lookup?: P2DisplayLookup;
}) {
  const results = proposal ? countResults(proposal) : null;
  const scheduled = counts?.scheduledToday ?? results?.assigned ?? scope?.derivedFrom.assigned ?? null;
  const clarification = results?.needs_clarification ?? scope?.derivedFrom.needsClarification ?? null;
  const rescheduled = counts?.futureDays ?? results?.rescheduled_next_available ?? 0;
  const intervention = counts?.interventionOpen ?? interventionOpen ?? clarification;
  const interventionCaption =
    counts && counts.interventionOpen !== counts.interventionTotal ? `${counts.interventionTotal - counts.interventionOpen} of ${counts.interventionTotal} resolved` : undefined;
  const fromManifest = !results && scope;

  return (
    <section className="flex flex-col gap-3">
      <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${rescheduled > 0 ? "xl:grid-cols-3" : "xl:grid-cols-2"}`}>
        <KpiCard size="lg" label="Scheduled today" value={scheduled ?? "—"} />
        {rescheduled > 0 && <KpiCard size="lg" label="Scheduled for future days" value={rescheduled} caption={counts?.futureCaption} href={futureHref} />}
        <KpiCard size="lg" label="Intervention required" value={intervention ?? "—"} caption={interventionCaption} href={interventionHref} />
      </div>
      {fromManifest && (
        <p className="text-metadata text-text-muted">
          Scheduled and clarification counts are from validated run {scope.derivedFrom.runId} ({scope.derivedFrom.scheduleDate}); no proposal is
          selected for this date.
        </p>
      )}
    </section>
  );
}
