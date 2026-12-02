import type {
  AssignmentChange,
  DemoSchedulingPolicy,
  Inspection,
  Inspector,
  RecoveryStrategy,
} from "@/types";
import { getInspectionType } from "@/data/inspection-types";
import { calculateInspectorEligibility } from "@/lib/eligibility/calculate-inspector-eligibility";
import { calculateAssignmentScore } from "@/lib/scoring/calculate-assignment-score";
import { calculateTravelTime } from "@/lib/routing/calculate-travel-time";
import { detectServiceWindowRisk } from "@/lib/scheduling/detect-service-window-risk";
import { estimateArrivalIso } from "@/lib/scheduling/estimate-arrival-time";
import {
  calculateStrategyImpact,
  type InspectorLoadSnapshot,
} from "@/lib/scheduling/calculate-strategy-impact";

export interface GenerateRecoveryStrategiesInput {
  disruptedInspectorId: string;
  inspectors: Inspector[];
  inspections: Inspection[];
  policy: DemoSchedulingPolicy;
}

/** MASTER_BUILD_PROMPT.md §20: the bounded "allowed override threshold." */
const STRATEGY_C_OVERTIME_ALLOWANCE_MINUTES = 60;

function eligibleCandidates(
  candidates: Inspector[],
  inspection: Inspection,
  track: Map<string, Inspection[]>,
  overtimeAllowanceMinutes: number,
) {
  const type = getInspectionType(inspection.inspectionType);
  return candidates
    .map((inspector) => ({
      inspector,
      result: calculateInspectorEligibility(inspector, inspection, type, {
        currentAssignments: track.get(inspector.id) ?? [],
        overtimeAllowanceMinutes,
      }),
    }))
    .filter((c) => c.result.eligible)
    .map((c) => c.inspector);
}

function nearestLocation(
  inspector: Inspector,
  target: Inspection,
  current: Inspection[],
): { latitude: number; longitude: number } {
  if (current.length === 0) return inspector.currentLocation;
  const targetTime = Date.parse(target.serviceWindowStart);
  const nearest = [...current].sort(
    (a, b) =>
      Math.abs(Date.parse(a.serviceWindowStart) - targetTime) -
      Math.abs(Date.parse(b.serviceWindowStart) - targetTime),
  )[0];
  return { latitude: nearest.latitude, longitude: nearest.longitude };
}

function buildReasons(
  inspector: Inspector,
  inspection: Inspection,
  addedTravelMinutes: number,
  windowPreserved: boolean,
): string[] {
  const type = getInspectionType(inspection.inspectionType);
  const reasons = [
    `Certified for ${type.requiredSkills.join(", ") || type.trade}.`,
    inspection.district === inspector.homeDistrict
      ? `Serves ${inspector.homeDistrict} district as home territory.`
      : `Approved to work in the ${inspection.district} district.`,
    `Adds an estimated ${addedTravelMinutes} minutes of travel.`,
  ];
  reasons.push(
    windowPreserved
      ? "No appointment conflict; original service window is preserved."
      : "Original service window could not be preserved; applicant will be notified of a new window.",
  );
  return reasons;
}

/** Deterministic tie-break so repeated runs always pick the same candidate. */
function byIdThenScore<T extends { inspector: Inspector; total: number }>(a: T, b: T): number {
  if (b.total !== a.total) return b.total - a.total;
  return a.inspector.id.localeCompare(b.inspector.id);
}

function pickBestByScore(
  candidates: Inspector[],
  inspection: Inspection,
  track: Map<string, Inspection[]>,
  policy: DemoSchedulingPolicy,
) {
  const type = getInspectionType(inspection.inspectionType);
  const scored = candidates.map((inspector) => ({
    inspector,
    breakdown: calculateAssignmentScore(
      inspector,
      inspection,
      type,
      { currentAssignments: track.get(inspector.id) ?? [] },
      policy,
    ),
    total: 0,
  }));
  scored.forEach((s) => (s.total = s.breakdown.total));
  scored.sort(byIdThenScore);
  return scored[0] ?? null;
}

function pickLowestTravel(
  candidates: Inspector[],
  inspection: Inspection,
  track: Map<string, Inspection[]>,
) {
  const withTravel = candidates.map((inspector) => {
    const from = nearestLocation(inspector, inspection, track.get(inspector.id) ?? []);
    const travel = calculateTravelTime(from, {
      latitude: inspection.latitude,
      longitude: inspection.longitude,
    });
    return { inspector, minutes: travel.minutes };
  });
  withTravel.sort((a, b) => a.minutes - b.minutes || a.inspector.id.localeCompare(b.inspector.id));
  return withTravel[0] ?? null;
}

function assign(
  inspection: Inspection,
  chosen: Inspector,
  track: Map<string, Inspection[]>,
  policy: DemoSchedulingPolicy,
): AssignmentChange {
  const priorAssignments = track.get(chosen.id) ?? [];
  const from = nearestLocation(chosen, inspection, priorAssignments);
  const travel = calculateTravelTime(from, {
    latitude: inspection.latitude,
    longitude: inspection.longitude,
  });
  const estimatedArrival = estimateArrivalIso(chosen, inspection, priorAssignments);
  const risk = detectServiceWindowRisk(inspection, estimatedArrival);
  const windowPreserved = !risk.atRisk;

  track.set(chosen.id, [...priorAssignments, inspection]);

  const type = getInspectionType(inspection.inspectionType);
  const breakdown = calculateAssignmentScore(
    chosen,
    inspection,
    type,
    { currentAssignments: priorAssignments },
    policy,
  );

  return {
    inspectionId: inspection.id,
    previousInspectorId: inspection.assignedInspector,
    newInspectorId: chosen.id,
    windowPreserved,
    addedTravelMinutes: travel.minutes,
    addedTravelMiles: travel.miles,
    score: breakdown,
    reasons: buildReasons(chosen, inspection, travel.minutes, windowPreserved),
  };
}

function unresolved(inspection: Inspection): AssignmentChange {
  return {
    inspectionId: inspection.id,
    previousInspectorId: inspection.assignedInspector,
    newInspectorId: null,
    windowPreserved: false,
    addedTravelMinutes: 0,
    addedTravelMiles: 0,
    score: null,
    reasons: ["No eligible inspector was found within hard constraints."],
  };
}

function buildLoadSnapshots(
  candidates: Inspector[],
  track: Map<string, Inspection[]>,
): InspectorLoadSnapshot[] {
  return candidates
    .filter((inspector) => (track.get(inspector.id) ?? []).length > 0)
    .map((inspector) => ({
      inspectorId: inspector.id,
      workingMinutes: (track.get(inspector.id) ?? []).reduce(
        (sum, i) => sum + i.estimatedDuration,
        0,
      ),
      maxDailyMinutes: inspector.maxDailyMinutes,
    }));
}

function baselineTrack(candidates: Inspector[], inspections: Inspection[]): Map<string, Inspection[]> {
  const track = new Map<string, Inspection[]>();
  for (const inspector of candidates) {
    track.set(
      inspector.id,
      inspections.filter((i) => i.assignedInspector === inspector.id),
    );
  }
  return track;
}

function affectedInspections(
  disruptedInspectorId: string,
  inspections: Inspection[],
): Inspection[] {
  return inspections
    .filter(
      (i) =>
        i.assignedInspector === disruptedInspectorId &&
        i.status !== "Completed" &&
        i.status !== "InProgress",
    )
    .sort((a, b) => Date.parse(a.serviceWindowStart) - Date.parse(b.serviceWindowStart));
}

function eligibleCandidatePool(
  inspectors: Inspector[],
  disruptedInspectorId: string,
): Inspector[] {
  return inspectors.filter(
    (i) => i.id !== disruptedInspectorId && i.status !== "OffDuty" && i.status !== "Absent",
  );
}

function buildStrategyA(input: GenerateRecoveryStrategiesInput, affected: Inspection[]): RecoveryStrategy {
  const candidates = eligibleCandidatePool(input.inspectors, input.disruptedInspectorId);
  const track = baselineTrack(candidates, input.inspections);
  const assignments: AssignmentChange[] = [];

  for (const inspection of affected) {
    const eligible = eligibleCandidates(candidates, inspection, track, 0);
    const preservingEligible = eligible.filter((inspector) => {
      const estimatedArrival = estimateArrivalIso(
        inspector,
        inspection,
        track.get(inspector.id) ?? [],
      );
      return !detectServiceWindowRisk(inspection, estimatedArrival).atRisk;
    });
    const pool = preservingEligible.length > 0 ? preservingEligible : eligible;

    if (pool.length === 0) {
      assignments.push(unresolved(inspection));
      continue;
    }
    const best = pickBestByScore(pool, inspection, track, input.policy);
    assignments.push(assign(inspection, best!.inspector, track, input.policy));
  }

  const impact = calculateStrategyImpact(assignments, buildLoadSnapshots(candidates, track));
  return {
    id: "strategy-a",
    label: "Minimum applicant disruption",
    objective: "Preserve existing appointment and service windows wherever hard constraints allow.",
    assignments,
    impact,
  };
}

function buildStrategyB(input: GenerateRecoveryStrategiesInput, affected: Inspection[]): RecoveryStrategy {
  const candidates = eligibleCandidatePool(input.inspectors, input.disruptedInspectorId);
  const track = baselineTrack(candidates, input.inspections);
  const assignments: AssignmentChange[] = [];

  for (const inspection of affected) {
    const eligible = eligibleCandidates(candidates, inspection, track, 0);
    if (eligible.length === 0) {
      assignments.push(unresolved(inspection));
      continue;
    }
    const best = pickLowestTravel(eligible, inspection, track);
    assignments.push(assign(inspection, best!.inspector, track, input.policy));
  }

  const impact = calculateStrategyImpact(assignments, buildLoadSnapshots(candidates, track));
  return {
    id: "strategy-b",
    label: "Minimum travel",
    objective: "Reduce total added travel across the affected inspections.",
    assignments,
    impact,
  };
}

function buildStrategyC(input: GenerateRecoveryStrategiesInput, affected: Inspection[]): RecoveryStrategy {
  const candidates = eligibleCandidatePool(input.inspectors, input.disruptedInspectorId);
  const track = baselineTrack(candidates, input.inspections);
  const assignments: AssignmentChange[] = [];

  for (const inspection of affected) {
    let eligible = eligibleCandidates(candidates, inspection, track, 0);
    if (eligible.length === 0) {
      eligible = eligibleCandidates(candidates, inspection, track, STRATEGY_C_OVERTIME_ALLOWANCE_MINUTES);
    }
    if (eligible.length === 0) {
      assignments.push(unresolved(inspection));
      continue;
    }
    const best = pickBestByScore(eligible, inspection, track, input.policy);
    assignments.push(assign(inspection, best!.inspector, track, input.policy));
  }

  const impact = calculateStrategyImpact(assignments, buildLoadSnapshots(candidates, track));
  return {
    id: "strategy-c",
    label: "Maximum same-day completion",
    objective: "Complete as many affected inspections today as hard constraints allow, within a bounded overtime allowance.",
    assignments,
    impact,
  };
}

/**
 * Generates exactly the three strategies MASTER_BUILD_PROMPT.md §17 requires.
 * Pure function: never mutates inputs, and — because every selection step is
 * deterministic (score/travel comparisons with id-based tie-breaks) — always
 * returns identical output for identical input.
 */
export function generateRecoveryStrategies(
  input: GenerateRecoveryStrategiesInput,
): [RecoveryStrategy, RecoveryStrategy, RecoveryStrategy] {
  const affected = affectedInspections(input.disruptedInspectorId, input.inspections);

  return [
    buildStrategyA(input, affected),
    buildStrategyB(input, affected),
    buildStrategyC(input, affected),
  ];
}
