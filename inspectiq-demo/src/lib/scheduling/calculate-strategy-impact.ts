import type { AssignmentChange, StrategyImpact } from "@/types";

export interface InspectorLoadSnapshot {
  inspectorId: string;
  /** Total assigned working minutes after this strategy is applied. */
  workingMinutes: number;
  maxDailyMinutes: number;
}

/** Utilization (%) above which an inspector counts as "nearing capacity." */
export const PREFERRED_UTILIZATION_THRESHOLD = 85;

/**
 * Pure aggregation: every number here is derived by summing/counting the
 * given assignments and load snapshots — never a separate guess. That is
 * what lets a test prove "strategy totals reconcile with their assignments."
 */
export function calculateStrategyImpact(
  assignments: AssignmentChange[],
  loads: InspectorLoadSnapshot[],
): StrategyImpact {
  const resolved = assignments.filter((a) => a.newInspectorId !== null);
  const windowsPreserved = assignments.filter((a) => a.windowPreserved).length;
  const rescheduled = resolved.filter((a) => !a.windowPreserved).length;
  const unresolved = assignments.length - resolved.length;
  const totalAddedTravelMinutes = assignments.reduce((sum, a) => sum + a.addedTravelMinutes, 0);
  const totalAddedTravelMiles =
    Math.round(assignments.reduce((sum, a) => sum + a.addedTravelMiles, 0) * 10) / 10;
  const inspectorsChanged = new Set(resolved.map((a) => a.newInspectorId)).size;

  const inspectorsAboveUtilizationThreshold = loads.filter(
    (load) => (load.workingMinutes / load.maxDailyMinutes) * 100 >= PREFERRED_UTILIZATION_THRESHOLD,
  ).length;
  const overtimeRiskCount = loads.filter((load) => load.workingMinutes > load.maxDailyMinutes).length;

  return {
    sameDayCompleted: resolved.length,
    totalAffected: assignments.length,
    windowsPreserved,
    rescheduled,
    unresolved,
    totalAddedTravelMinutes,
    totalAddedTravelMiles,
    inspectorsChanged,
    inspectorsAboveUtilizationThreshold,
    overtimeRiskCount,
  };
}
