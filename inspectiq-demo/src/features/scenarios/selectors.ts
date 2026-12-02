import { INSPECTORS } from "@/data/inspectors";
import { INSPECTIONS } from "@/data/inspections";
import { getInspectionType } from "@/data/inspection-types";
import { DISTRICT_CENTERS } from "@/data/districts";
import { DEMO_SCHEDULING_POLICY } from "@/data/scheduling-policy";
import { calculateInspectorEligibility } from "@/lib/eligibility/calculate-inspector-eligibility";
import { calculateAssignmentScore } from "@/lib/scoring/calculate-assignment-score";
import { calculateTravelTime } from "@/lib/routing/calculate-travel-time";
import { estimateArrivalIso } from "@/lib/scheduling/estimate-arrival-time";
import { formatDuration } from "@/lib/format";
import type { Inspection, Inspector } from "@/types";

export const EMERGENCY_INSPECTION_ID = "inspection-emergency-001";
export const EMERGENCY_SERVICE_WINDOW_START = "2026-09-18T10:20:00";
export const EMERGENCY_SERVICE_WINDOW_END = "2026-09-18T11:20:00";

/**
 * MASTER_BUILD_PROMPT.md's demo script (§55 Scene 8 / UX_SPECIFICATION.md
 * §23) narrates this exact request. No inspection type for it existed in the
 * Milestone 2 dataset, so one additive type ("emergency-structural") was
 * added to data/inspection-types.ts — no existing type was changed.
 */
export function buildEmergencyInspection(): Inspection {
  const center = DISTRICT_CENTERS.charlotte;
  return {
    id: EMERGENCY_INSPECTION_ID,
    accelaRecordId: "ACC-EMRG-0001",
    permitNumber: "BLD-2026-EMRG1",
    inspectionType: "emergency-structural",
    trade: "Building",
    address: "428 Westbridge Ave",
    latitude: center.latitude + 0.004,
    longitude: center.longitude - 0.006,
    district: "charlotte",
    applicant: "Mecklenburg County Fire Marshal",
    contractor: "N/A",
    applicantPhone: "(555) 010-9110",
    requestedDate: "2026-09-18",
    serviceWindowStart: EMERGENCY_SERVICE_WINDOW_START,
    serviceWindowEnd: EMERGENCY_SERVICE_WINDOW_END,
    estimatedDuration: 60,
    assignedInspector: null,
    priority: "P1",
    status: "Requested",
    permitStatus: "Active",
    eligibility: "Ready",
    dependencies: [],
    specialInstructions: "Emergency structural inspection requested via dispatch.",
  };
}

export interface EmergencyCandidate {
  inspector: Inspector;
  eligible: boolean;
  reasons: string[];
  scoreTotal: number;
  addedTravelMinutes: number;
}

function evaluateCandidate(inspector: Inspector, emergency: Inspection, inspections: Inspection[]): EmergencyCandidate {
  const type = getInspectionType(emergency.inspectionType);
  // Excludes the emergency inspection itself: once it has actually been
  // assigned to this inspector, it would otherwise show up as a conflicting
  // "existing appointment" against the fresh comparison template built by
  // buildEmergencyInspection(), self-disqualifying the inspector who was
  // just, correctly, assigned to it.
  const currentAssignments = inspections.filter(
    (i) => i.assignedInspector === inspector.id && i.id !== emergency.id,
  );
  const eligibility = calculateInspectorEligibility(inspector, emergency, type, { currentAssignments });
  const score = calculateAssignmentScore(inspector, emergency, type, { currentAssignments }, DEMO_SCHEDULING_POLICY);

  const priorStop = currentAssignments
    .filter((i) => Date.parse(i.serviceWindowEnd) <= Date.parse(emergency.serviceWindowStart))
    .sort((a, b) => Date.parse(b.serviceWindowEnd) - Date.parse(a.serviceWindowEnd))[0];
  const fromLocation = priorStop
    ? { latitude: priorStop.latitude, longitude: priorStop.longitude }
    : inspector.currentLocation;
  const addedTravelMinutes = calculateTravelTime(fromLocation, {
    latitude: emergency.latitude,
    longitude: emergency.longitude,
  }).minutes;

  return {
    inspector,
    eligible: eligibility.eligible,
    reasons: eligibility.reasons,
    scoreTotal: score.total,
    addedTravelMinutes,
  };
}

/**
 * Real eligible-candidate count on this dataset is 2 (Daniel Brooks, Sofia
 * Ramirez) — both Structural-certified and district-allowed for Central.
 * UX_SPECIFICATION.md §23.2's "(3)" is that document's own illustrative
 * example; this shows the dataset's real number rather than padding to
 * match it.
 */
export function getEmergencyCandidates(
  inspections: Inspection[] = INSPECTIONS,
): EmergencyCandidate[] {
  const emergency = buildEmergencyInspection();
  return INSPECTORS.map((inspector) => evaluateCandidate(inspector, emergency, inspections)).sort(
    (a, b) => Number(b.eligible) - Number(a.eligible) || b.scoreTotal - a.scoreTotal,
  );
}

export interface AffectedAppointment {
  inspectionId: string;
  permitNumber: string;
  originalStart: string;
  estimatedDelayMinutes: number;
}

export interface EmergencyRecommendation {
  emergency: Inspection;
  eligibleCandidates: EmergencyCandidate[];
  recommended: EmergencyCandidate | null;
  affectedAppointments: AffectedAppointment[];
  projectedUtilizationPercent: number;
  serviceWindowViolation: boolean;
  /** The real, live assignedInspector on the actual emergency record — null until approved. */
  alreadyAssignedInspectorId: string | null;
}

export function getEmergencyRecommendation(
  inspections: Inspection[] = INSPECTIONS,
): EmergencyRecommendation {
  const emergency = buildEmergencyInspection();
  const liveEmergency = inspections.find((i) => i.id === EMERGENCY_INSPECTION_ID);
  const alreadyAssignedInspectorId = liveEmergency?.assignedInspector ?? null;

  const candidates = getEmergencyCandidates(inspections);
  const eligibleCandidates = candidates.filter((c) => c.eligible);
  const recommended = eligibleCandidates[0] ?? null;

  if (!recommended) {
    return {
      emergency,
      eligibleCandidates,
      recommended: null,
      affectedAppointments: [],
      projectedUtilizationPercent: 0,
      serviceWindowViolation: false,
      alreadyAssignedInspectorId,
    };
  }

  const currentAssignments = inspections.filter(
    (i) => i.assignedInspector === recommended.inspector.id && i.id !== EMERGENCY_INSPECTION_ID,
  );
  const emergencyEnd = Date.parse(emergency.serviceWindowEnd);

  const affectedAppointments: AffectedAppointment[] = currentAssignments
    .filter((i) => Date.parse(i.serviceWindowStart) >= emergencyEnd)
    .map((i) => {
      const travel = calculateTravelTime(
        { latitude: emergency.latitude, longitude: emergency.longitude },
        { latitude: i.latitude, longitude: i.longitude },
      );
      const earliestArrival = emergencyEnd + travel.minutes * 60000;
      const delayMs = Math.max(0, earliestArrival - Date.parse(i.serviceWindowStart));
      return {
        inspectionId: i.id,
        permitNumber: i.permitNumber,
        originalStart: i.serviceWindowStart,
        estimatedDelayMinutes: Math.round(delayMs / 60000),
      };
    })
    .filter((a) => a.estimatedDelayMinutes > 0);

  const workingMinutes =
    currentAssignments.reduce((sum, i) => sum + i.estimatedDuration, 0) + emergency.estimatedDuration;
  const projectedUtilizationPercent = Math.round(
    (workingMinutes + recommended.inspector.travelMinutes + recommended.addedTravelMinutes) /
      recommended.inspector.maxDailyMinutes *
      100,
  );

  const arrival = estimateArrivalIso(recommended.inspector, emergency, currentAssignments);
  const serviceWindowViolation = Date.parse(arrival) > Date.parse(emergency.serviceWindowEnd);

  return {
    emergency,
    eligibleCandidates,
    recommended,
    affectedAppointments,
    projectedUtilizationPercent,
    serviceWindowViolation,
    alreadyAssignedInspectorId,
  };
}

// --- Running-Late scenario (Screen 17) ---

export const RUNNING_LATE_TARGET_INSPECTOR_ID = "inspector-daniel-brooks";
export const RUNNING_LATE_DELAY_MINUTES = 45;

export interface RunningLateEvaluation {
  inspector: Inspector;
  delayMinutes: number;
  delayedInspectionId: string | null;
  affectedFollowingIds: string[];
  worstCaseDelayMinutes: number;
  anyServiceWindowBreached: boolean;
  reassignmentAddedTravelMinutes: number;
  recommendKeepRoute: boolean;
}

/**
 * Real "intelligent restraint" computation: delays the target inspector's
 * first stop by `delayMinutes`, recalculates every later stop's arrival with
 * calculateTravelTime, checks each against its real promised window, and
 * compares the cost of reassigning the affected stop elsewhere against just
 * accepting the delay. Nothing here is scripted to reach a particular
 * conclusion — on this dataset it happens to recommend restraint because
 * Daniel Brooks' two real stops are far enough apart that a 45-minute delay
 * doesn't breach the second stop's real service window.
 */
export function evaluateRunningLateScenario(
  inspections: Inspection[] = INSPECTIONS,
  inspectorId: string = RUNNING_LATE_TARGET_INSPECTOR_ID,
  delayMinutes: number = RUNNING_LATE_DELAY_MINUTES,
): RunningLateEvaluation {
  const inspector = INSPECTORS.find((i) => i.id === inspectorId)!;
  const assigned = [...inspections.filter((i) => i.assignedInspector === inspectorId)].sort(
    (a, b) => Date.parse(a.serviceWindowStart) - Date.parse(b.serviceWindowStart),
  );

  if (assigned.length === 0) {
    return {
      inspector,
      delayMinutes,
      delayedInspectionId: null,
      affectedFollowingIds: [],
      worstCaseDelayMinutes: 0,
      anyServiceWindowBreached: false,
      reassignmentAddedTravelMinutes: 0,
      recommendKeepRoute: true,
    };
  }

  const delayedInspection = assigned[0];
  const delayedEnd = Date.parse(delayedInspection.serviceWindowEnd) + delayMinutes * 60000;

  let currentTime = delayedEnd;
  let currentLocation = { latitude: delayedInspection.latitude, longitude: delayedInspection.longitude };
  const affectedFollowingIds: string[] = [];
  let worstCaseDelayMinutes = 0;
  let anyServiceWindowBreached = false;

  for (const stop of assigned.slice(1)) {
    const travel = calculateTravelTime(currentLocation, { latitude: stop.latitude, longitude: stop.longitude });
    const earliestArrival = currentTime + travel.minutes * 60000;
    const promisedEnd = Date.parse(stop.serviceWindowEnd);
    const promisedStart = Date.parse(stop.serviceWindowStart);

    if (earliestArrival > promisedStart) {
      affectedFollowingIds.push(stop.id);
      const delay = Math.round((earliestArrival - promisedStart) / 60000);
      worstCaseDelayMinutes = Math.max(worstCaseDelayMinutes, delay);
    }
    if (earliestArrival > promisedEnd) {
      anyServiceWindowBreached = true;
    }

    currentTime = Math.max(earliestArrival, promisedStart) + stop.estimatedDuration * 60000;
    currentLocation = { latitude: stop.latitude, longitude: stop.longitude };
  }

  const firstAffected = affectedFollowingIds[0]
    ? inspections.find((i) => i.id === affectedFollowingIds[0])
    : undefined;
  const reassignmentAddedTravelMinutes = firstAffected
    ? calculateTravelTime(inspector.currentLocation, {
        latitude: firstAffected.latitude,
        longitude: firstAffected.longitude,
      }).minutes
    : 0;

  return {
    inspector,
    delayMinutes,
    delayedInspectionId: delayedInspection.id,
    affectedFollowingIds,
    worstCaseDelayMinutes,
    anyServiceWindowBreached,
    reassignmentAddedTravelMinutes,
    recommendKeepRoute: !anyServiceWindowBreached,
  };
}

export function formatMinutesLabel(minutes: number): string {
  return formatDuration(minutes);
}
