import { reconcileInterruptedRuns } from "@/server/p2/agent/scheduling-agent";
import type { P2Repository } from "@/server/p2/repository";
import { toRunSummary, type P2RunSummary } from "@/server/p2/run-summary";
import type { P2DisplayLookup } from "@/features/p2/decision-text";
import type { P2ScheduleRun, P2ScopeManifest, P2SupervisorDecision } from "@/types/p2";

export interface P2ViewContext {
  /** Schedule dates present in the imported source data. */
  dates: { date: string; inspectionCount: number }[];
  date: string | null;
  /** Runs for the selected date, newest first. */
  runs: P2RunSummary[];
  /** The run shown on the screen: the requested one, else the newest finalised proposal, else the newest run. */
  run: P2ScheduleRun | null;
  /** Supervisor decisions on the selected run, newest first. */
  decisions: P2SupervisorDecision[];
  /** Inspector names and inspection source fields for display (templates join these to the agent's IDs). */
  lookup: P2DisplayLookup;
  /** Active POC scope manifest, or null when none is recorded. */
  scope: P2ScopeManifest | null;
  /** Source inspections due on the selected date. */
  sourceInspectionCount: number;
}

export type P2SearchParams = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Resolves the date and run a P2 screen shows from its `?date=` and `?run=` query. Read-only. */
export async function loadP2ViewContext(repository: P2Repository, searchParams: P2SearchParams): Promise<P2ViewContext> {
  const manifest = await repository.getSourceManifest();
  const dates = manifest?.scheduleDates ?? [];
  const requestedDate = one(searchParams.date);
  const date = dates.find((d) => d.date === requestedDate)?.date ?? dates[0]?.date ?? null;
  const [known, scope] = await Promise.all([repository.getKnownInspectors(), repository.getActivePocScope()]);
  const inspectors = Object.fromEntries(known.map((k) => [k.inspectorId, k.inspectorName]));
  if (!date) return { dates, date: null, runs: [], run: null, decisions: [], lookup: { inspectors, inspections: {} }, scope, sourceInspectionCount: 0 };
  const dateInspections = await repository.getInspectionsForDate(date);
  const lookup: P2DisplayLookup = {
    inspectors,
    inspections: Object.fromEntries(
      dateInspections.map((i) => [
        i.inspectionNo,
        {
          recordId: i.recordId,
          inspectionType: i.inspectionType,
          inspectionTeam: i.inspectionTeam,
          inspectionDistrict: i.inspectionDistrict,
          sourceRow: `${i.sourceRef.sheet} row ${i.sourceRef.row}`,
          currentInspectorName: i.currentInspectorName,
          scheduledStartTime: i.scheduledStartTime,
        },
      ]),
    ),
  };

  await reconcileInterruptedRuns(repository, date);
  const runs = await repository.listRuns(date);
  const requestedRun = one(searchParams.run);
  // A run named in the URL, else the current proposal (newest finalised, not rejected), else the newest run.
  const current = await repository.getCurrentProposalRun(date);
  const run = runs.find((r) => r.runId === requestedRun) ?? current ?? runs[0] ?? null;
  return {
    dates,
    date,
    runs: runs.map(toRunSummary),
    run,
    decisions: run ? await repository.listDecisions(run.runId) : [],
    lookup,
    scope,
    sourceInspectionCount: dateInspections.length,
  };
}
