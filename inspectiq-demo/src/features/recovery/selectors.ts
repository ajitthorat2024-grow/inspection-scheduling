import { INSPECTIONS } from "@/data/inspections";
import { INSPECTORS } from "@/data/inspectors";
import { getInspectionType } from "@/data/inspection-types";
import { DEMO_SCHEDULING_POLICY } from "@/data/scheduling-policy";
import type {
  AssignmentChange,
  DistrictId,
  Inspection,
  Inspector,
  Priority,
  RecoveryStrategy,
  ScoreBreakdown,
} from "@/types";
import { calculateInspectorEligibility } from "@/lib/eligibility/calculate-inspector-eligibility";
import { calculateAssignmentScore } from "@/lib/scoring/calculate-assignment-score";
import { calculateTravelTime } from "@/lib/routing/calculate-travel-time";
import { detectServiceWindowRisk } from "@/lib/scheduling/detect-service-window-risk";
import { generateRecoveryStrategies } from "@/lib/scheduling/generate-recovery-strategies";
import { calculateStrategyImpact } from "@/lib/scheduling/calculate-strategy-impact";
import { estimateArrivalIso } from "@/lib/scheduling/estimate-arrival-time";

export const DISRUPTED_INSPECTOR_ID = "inspector-michael-rodriguez";

const STRATEGY_SHORT_LABELS: Record<string, string> = {
  "strategy-a": "Strategy A",
  "strategy-b": "Strategy B",
  "strategy-c": "Strategy C",
};

export function getStrategyShortLabel(strategyId: string): string {
  return STRATEGY_SHORT_LABELS[strategyId] ?? strategyId;
}
const OVERTIME_ALLOWANCE_STRATEGY_C = 60;

export function getDisruptedInspector(): Inspector {
  const inspector = INSPECTORS.find((i) => i.id === DISRUPTED_INSPECTOR_ID);
  if (!inspector) throw new Error("Disrupted inspector not found.");
  return inspector;
}

export function getAffectedInspections(): Inspection[] {
  return INSPECTIONS.filter(
    (i) =>
      i.assignedInspector === DISRUPTED_INSPECTOR_ID &&
      i.status !== "Completed" &&
      i.status !== "InProgress",
  ).sort((a, b) => Date.parse(a.serviceWindowStart) - Date.parse(b.serviceWindowStart));
}

function formatClockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function formatDuration(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  return `${hours}h ${minutes}m`;
}

export interface ImpactSummary {
  affectedCount: number;
  workRemainingLabel: string;
  workRemainingMinutes: number;
  existingTravelMinutes: number;
  windowsAtRiskCount: number;
  highPriorityCount: number;
  distinctTypeCount: number;
  distinctWindowCount: number;
}

export function getImpactSummary(): ImpactSummary {
  const inspector = getDisruptedInspector();
  const affected = getAffectedInspections();

  const workRemainingMinutes = affected.reduce((sum, i) => sum + i.estimatedDuration, 0);
  const windowsAtRiskCount = affected.filter(
    (i) => i.status === "AtRisk" || i.status === "Delayed",
  ).length;
  const highPriorityCount = affected.filter((i) => i.priority === "P1" || i.priority === "P2").length;
  const distinctTypeCount = new Set(affected.map((i) => i.inspectionType)).size;
  const distinctWindowCount = new Set(
    affected.map((i) => `${i.serviceWindowStart}-${i.serviceWindowEnd}`),
  ).size;

  return {
    affectedCount: affected.length,
    workRemainingLabel: formatDuration(workRemainingMinutes),
    workRemainingMinutes,
    existingTravelMinutes: inspector.travelMinutes,
    windowsAtRiskCount,
    highPriorityCount,
    distinctTypeCount,
    distinctWindowCount,
  };
}

export interface AffectedInspectionRow {
  id: string;
  priority: Priority;
  permitNumber: string;
  typeName: string;
  address: string;
  district: DistrictId;
  windowLabel: string;
  durationMinutes: number;
  risk: "At risk" | "Unassigned" | "On track";
  latitude: number;
  longitude: number;
}

export function getAffectedInspectionRows(): AffectedInspectionRow[] {
  return getAffectedInspections().map((i) => {
    const type = getInspectionType(i.inspectionType);
    const risk = i.status === "AtRisk" ? "At risk" : i.status === "Unassigned" ? "Unassigned" : "On track";
    return {
      id: i.id,
      priority: i.priority,
      permitNumber: i.permitNumber,
      typeName: type.name,
      address: i.address,
      district: i.district,
      windowLabel: `${formatClockTime(i.serviceWindowStart)}–${formatClockTime(i.serviceWindowEnd)}`,
      durationMinutes: i.estimatedDuration,
      risk,
      latitude: i.latitude,
      longitude: i.longitude,
    };
  });
}

function eligibleCandidatePool(): Inspector[] {
  return INSPECTORS.filter(
    (i) => i.id !== DISRUPTED_INSPECTOR_ID && i.status !== "OffDuty" && i.status !== "Absent",
  );
}

export function getNearestQualifiedInspectorNames(): string[] {
  const affected = getAffectedInspections();
  const candidates = eligibleCandidatePool();
  const baseTrack = new Map<string, Inspection[]>();
  for (const inspector of candidates) {
    baseTrack.set(
      inspector.id,
      INSPECTIONS.filter((i) => i.assignedInspector === inspector.id),
    );
  }

  const qualified = new Set<string>();
  for (const inspection of affected) {
    const type = getInspectionType(inspection.inspectionType);
    for (const inspector of candidates) {
      const result = calculateInspectorEligibility(inspector, inspection, type, {
        currentAssignments: baseTrack.get(inspector.id) ?? [],
      });
      if (result.eligible) qualified.add(inspector.name);
    }
  }
  return Array.from(qualified).sort();
}

export function getDistrictCapacityReductionPercent(): number {
  const inspector = getDisruptedInspector();
  const districtPeers = INSPECTORS.filter(
    (i) => i.homeDistrict === inspector.homeDistrict && i.status !== "OffDuty",
  );
  const totalDistrictMinutes = districtPeers.reduce((sum, i) => sum + i.assignedMinutes, 0);
  if (totalDistrictMinutes === 0) return 0;
  return Math.round((inspector.assignedMinutes / totalDistrictMinutes) * 100);
}

export function getRecoveryStrategies(): [RecoveryStrategy, RecoveryStrategy, RecoveryStrategy] {
  return generateRecoveryStrategies({
    disruptedInspectorId: DISRUPTED_INSPECTOR_ID,
    inspectors: INSPECTORS,
    inspections: INSPECTIONS,
    policy: DEMO_SCHEDULING_POLICY,
  });
}

export interface ComparisonRow {
  metric: string;
  values: [string, string, string];
  higherIsBetter: boolean | null;
  rawValues: [number, number, number];
}

type RiskLabel = "Low" | "Medium" | "Medium-high" | "High";

function slaRiskLabel(strategy: RecoveryStrategy): RiskLabel {
  if (strategy.impact.unresolved > 0) return "High";
  if (strategy.impact.overtimeRiskCount > 0) return "Medium-high";
  if (strategy.impact.rescheduled > 0) return "Medium";
  return "Low";
}

function applicantImpactLabel(strategy: RecoveryStrategy): RiskLabel {
  const disrupted = strategy.impact.rescheduled + strategy.impact.unresolved;
  if (disrupted === 0) return "Low";
  if (disrupted <= 1) return "Medium";
  if (disrupted <= 3) return "Medium-high";
  return "High";
}

export function getStrategyComparisonRows(
  strategies: [RecoveryStrategy, RecoveryStrategy, RecoveryStrategy],
): ComparisonRow[] {
  const [a, b, c] = strategies;
  const row = (
    metric: string,
    getValue: (s: RecoveryStrategy) => number,
    format: (n: number) => string,
    higherIsBetter: boolean | null,
  ): ComparisonRow => ({
    metric,
    values: [format(getValue(a)), format(getValue(b)), format(getValue(c))],
    rawValues: [getValue(a), getValue(b), getValue(c)],
    higherIsBetter,
  });

  return [
    row(
      "Same-day completion",
      (s) => s.impact.sameDayCompleted,
      (n) => `${n}/${a.impact.totalAffected}`,
      true,
    ),
    row("Windows preserved", (s) => s.impact.windowsPreserved, String, true),
    row("Rescheduled", (s) => s.impact.rescheduled, String, false),
    row("Total travel", (s) => s.impact.totalAddedTravelMinutes, (n) => `${n} min`, false),
    row("Travel distance", (s) => s.impact.totalAddedTravelMiles, (n) => `${n} mi`, false),
    row("Inspectors changed", (s) => s.impact.inspectorsChanged, String, null),
    row(
      "Above 85% utilization",
      (s) => s.impact.inspectorsAboveUtilizationThreshold,
      String,
      false,
    ),
    {
      metric: "Overtime risk",
      values: [a, b, c].map((s) => (s.impact.overtimeRiskCount > 0 ? `${s.impact.overtimeRiskCount} inspector${s.impact.overtimeRiskCount === 1 ? "" : "s"}` : "None")) as [
        string,
        string,
        string,
      ],
      rawValues: [a, b, c].map((s) => s.impact.overtimeRiskCount) as [number, number, number],
      higherIsBetter: false,
    },
    {
      metric: "SLA risk",
      values: [a, b, c].map(slaRiskLabel) as [string, string, string],
      rawValues: [0, 0, 0],
      higherIsBetter: null,
    },
    {
      metric: "Applicant impact",
      values: [a, b, c].map(applicantImpactLabel) as [string, string, string],
      rawValues: [0, 0, 0],
      higherIsBetter: null,
    },
  ];
}

export interface AssignmentChangeRow {
  inspectionId: string;
  permitNumber: string;
  typeName: string;
  windowLabel: string;
  previousInspectorName: string;
  proposedInspectorName: string;
  newEtaLabel: string;
  impactLabel: string;
  topReason: string;
  reasons: string[];
}

export function getAssignmentChangeRows(assignments: AssignmentChange[]): AssignmentChangeRow[] {
  const disrupted = getDisruptedInspector();

  return assignments.map((change) => {
    const inspection = INSPECTIONS.find((i) => i.id === change.inspectionId)!;
    const type = getInspectionType(inspection.inspectionType);
    const proposedInspector = change.newInspectorId
      ? INSPECTORS.find((i) => i.id === change.newInspectorId)
      : null;

    let etaLabel = "Unresolved";
    let impactLabel = "Reschedule required";
    if (proposedInspector) {
      const priorAssignments = INSPECTIONS.filter(
        (i) => i.assignedInspector === proposedInspector.id,
      );
      const eta = estimateArrivalIso(proposedInspector, inspection, priorAssignments);
      etaLabel = formatClockTime(eta);
      impactLabel = change.windowPreserved ? "On time" : `+${change.addedTravelMinutes} min`;
    }

    return {
      inspectionId: inspection.id,
      permitNumber: inspection.permitNumber,
      typeName: type.name,
      windowLabel: `${formatClockTime(inspection.serviceWindowStart)}–${formatClockTime(inspection.serviceWindowEnd)}`,
      previousInspectorName: disrupted.name,
      proposedInspectorName: proposedInspector?.name ?? "Unresolved",
      newEtaLabel: etaLabel,
      impactLabel,
      topReason: change.reasons[0] ?? "",
      reasons: change.reasons,
    };
  });
}

export interface WorkloadImpactRow {
  inspectorId: string;
  name: string;
  district: DistrictId;
  beforeUtilization: number;
  addedMinutes: number;
  newUtilization: number;
  travelChangeMinutes: number;
  risk: "Low" | "Medium" | "High";
}

export function getWorkloadImpactRows(assignments: AssignmentChange[]): WorkloadImpactRow[] {
  const byInspector = new Map<string, AssignmentChange[]>();
  for (const change of assignments) {
    if (!change.newInspectorId) continue;
    const list = byInspector.get(change.newInspectorId) ?? [];
    list.push(change);
    byInspector.set(change.newInspectorId, list);
  }

  return Array.from(byInspector.entries()).map(([inspectorId, changes]) => {
    const inspector = INSPECTORS.find((i) => i.id === inspectorId)!;
    const addedMinutes = changes.reduce((sum, c) => {
      const inspection = INSPECTIONS.find((i) => i.id === c.inspectionId)!;
      return sum + inspection.estimatedDuration;
    }, 0);
    const travelChangeMinutes = changes.reduce((sum, c) => sum + c.addedTravelMinutes, 0);
    const newBusyMinutes = inspector.assignedMinutes + inspector.travelMinutes + addedMinutes + travelChangeMinutes;
    const newUtilization = Math.round((newBusyMinutes / inspector.maxDailyMinutes) * 100);

    const risk: WorkloadImpactRow["risk"] =
      newUtilization > 100 ? "High" : newUtilization >= 85 ? "Medium" : "Low";

    return {
      inspectorId,
      name: inspector.name,
      district: inspector.homeDistrict,
      beforeUtilization: inspector.utilization,
      addedMinutes,
      newUtilization,
      travelChangeMinutes,
      risk,
    };
  });
}

export interface ApplicantImpactRow {
  applicant: string;
  inspectionId: string;
  permitNumber: string;
  originalWindowLabel: string;
  proposedWindowLabel: string;
  change: "Preserved" | "Rescheduled" | "Unresolved";
  notification: "Will notify on approval" | "None";
}

export function getApplicantImpactRows(assignments: AssignmentChange[]): ApplicantImpactRow[] {
  return assignments.map((change) => {
    const inspection = INSPECTIONS.find((i) => i.id === change.inspectionId)!;
    const windowLabel = `${formatClockTime(inspection.serviceWindowStart)}–${formatClockTime(inspection.serviceWindowEnd)}`;
    const changeLabel: ApplicantImpactRow["change"] = !change.newInspectorId
      ? "Unresolved"
      : change.windowPreserved
        ? "Preserved"
        : "Rescheduled";

    return {
      applicant: inspection.applicant,
      inspectionId: inspection.id,
      permitNumber: inspection.permitNumber,
      originalWindowLabel: windowLabel,
      proposedWindowLabel: change.newInspectorId ? windowLabel : "TBD",
      change: changeLabel,
      notification: change.newInspectorId ? "Will notify on approval" : "None",
    };
  });
}

export interface ReviewSummary {
  strategyLabel: string;
  assignmentsChanged: number;
  rescheduled: number;
  unresolved: number;
  notificationsPrepared: number;
  accelaUpdatesPrepared: number;
  riskLabel: RiskLabel;
}

export function getReviewSummary(strategy: RecoveryStrategy, assignments: AssignmentChange[]): ReviewSummary {
  const resolved = assignments.filter((a) => a.newInspectorId !== null).length;
  const rescheduled = assignments.filter((a) => a.newInspectorId && !a.windowPreserved).length;
  const unresolved = assignments.filter((a) => !a.newInspectorId).length;

  return {
    strategyLabel: strategy.label,
    assignmentsChanged: resolved,
    rescheduled,
    unresolved,
    notificationsPrepared: resolved,
    accelaUpdatesPrepared: assignments.length,
    riskLabel: unresolved > 0 ? "High" : rescheduled > 0 ? "Medium" : "Low",
  };
}

export interface EligibleInspectorOption {
  inspectorId: string;
  name: string;
  district: DistrictId;
  eligible: boolean;
  reasons: string[];
  resultingUtilization: number;
  addedTravelMinutes: number;
  scoreTotal: number;
}

/** Powers Modify Assignments mode's inspector selector, including "Show ineligible inspectors." */
export function getEligibleInspectorOptions(
  inspectionId: string,
  currentAssignmentsByInspector: Map<string, Inspection[]>,
  allowOvertimeForStrategyC: boolean,
): EligibleInspectorOption[] {
  const inspection = INSPECTIONS.find((i) => i.id === inspectionId)!;
  const type = getInspectionType(inspection.inspectionType);

  return eligibleCandidatePool()
    .map((inspector) => {
      const currentAssignments = currentAssignmentsByInspector.get(inspector.id) ?? [];
      const result = calculateInspectorEligibility(inspector, inspection, type, {
        currentAssignments,
        overtimeAllowanceMinutes: allowOvertimeForStrategyC ? OVERTIME_ALLOWANCE_STRATEGY_C : 0,
      });
      const breakdown: ScoreBreakdown = calculateAssignmentScore(
        inspector,
        inspection,
        type,
        { currentAssignments },
        DEMO_SCHEDULING_POLICY,
      );
      const workingMinutes =
        currentAssignments.reduce((sum, i) => sum + i.estimatedDuration, 0) + inspection.estimatedDuration;
      const resultingUtilization = Math.round((workingMinutes / inspector.maxDailyMinutes) * 100);

      return {
        inspectorId: inspector.id,
        name: inspector.name,
        district: inspector.homeDistrict,
        eligible: result.eligible,
        reasons: result.reasons,
        resultingUtilization,
        addedTravelMinutes: 0,
        scoreTotal: breakdown.total,
      };
    })
    .sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.scoreTotal - a.scoreTotal);
}

/**
 * Builds each candidate's "current assignments" for Modify mode: their
 * original seeded workload plus whatever other draft rows (excluding the one
 * being edited) currently point to them — so re-scoring one row reflects the
 * live state of the whole in-progress edit, not just the original dataset.
 */
export function buildDraftAssignmentsByInspector(
  draft: AssignmentChange[],
  excludeInspectionId: string,
): Map<string, Inspection[]> {
  const byInspector = new Map<string, Inspection[]>();
  for (const inspector of INSPECTORS) {
    byInspector.set(
      inspector.id,
      INSPECTIONS.filter((i) => i.assignedInspector === inspector.id),
    );
  }
  for (const change of draft) {
    if (change.inspectionId === excludeInspectionId || !change.newInspectorId) continue;
    const inspection = INSPECTIONS.find((i) => i.id === change.inspectionId)!;
    const list = byInspector.get(change.newInspectorId) ?? [];
    byInspector.set(change.newInspectorId, [...list, inspection]);
  }
  return byInspector;
}

/**
 * Recomputes one AssignmentChange after the supervisor picks a different
 * inspector in Modify mode — same shape/logic as the engine's own `assign()`
 * step, reused here so no calculation logic is duplicated in a component.
 */
export function recalculateAssignment(
  inspectionId: string,
  newInspectorId: string | null,
  currentAssignmentsByInspector: Map<string, Inspection[]>,
): AssignmentChange {
  const inspection = INSPECTIONS.find((i) => i.id === inspectionId)!;

  if (!newInspectorId) {
    return {
      inspectionId,
      previousInspectorId: DISRUPTED_INSPECTOR_ID,
      newInspectorId: null,
      windowPreserved: false,
      addedTravelMinutes: 0,
      addedTravelMiles: 0,
      score: null,
      reasons: ["No eligible inspector was found within hard constraints."],
    };
  }

  const inspector = INSPECTORS.find((i) => i.id === newInspectorId)!;
  const type = getInspectionType(inspection.inspectionType);
  const priorAssignments = currentAssignmentsByInspector.get(newInspectorId) ?? [];

  const fromLocation =
    priorAssignments.length > 0
      ? { latitude: priorAssignments[0].latitude, longitude: priorAssignments[0].longitude }
      : inspector.currentLocation;
  const travel = calculateTravelTime(fromLocation, {
    latitude: inspection.latitude,
    longitude: inspection.longitude,
  });

  const estimatedArrival = estimateArrivalIso(inspector, inspection, priorAssignments);
  const windowPreserved = !detectServiceWindowRisk(inspection, estimatedArrival).atRisk;

  const breakdown = calculateAssignmentScore(
    inspector,
    inspection,
    type,
    { currentAssignments: priorAssignments },
    DEMO_SCHEDULING_POLICY,
  );

  return {
    inspectionId,
    previousInspectorId: DISRUPTED_INSPECTOR_ID,
    newInspectorId,
    windowPreserved,
    addedTravelMinutes: travel.minutes,
    addedTravelMiles: travel.miles,
    score: breakdown,
    reasons: [
      `Certified for ${type.requiredSkills.join(", ") || type.trade}.`,
      inspection.district === inspector.homeDistrict
        ? `Serves ${inspection.district} district as home territory.`
        : `Approved to work in the ${inspection.district} district.`,
      `Adds an estimated ${travel.minutes} minutes of travel.`,
      windowPreserved
        ? "No appointment conflict; original service window is preserved."
        : "Original service window could not be preserved; applicant will be notified of a new window.",
    ],
  };
}

export { calculateStrategyImpact };
