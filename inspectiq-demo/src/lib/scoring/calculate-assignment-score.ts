import type {
  DemoSchedulingPolicy,
  Inspection,
  InspectionType,
  Inspector,
  ScoreBreakdown,
} from "@/types";
import { calculateTravelTime } from "@/lib/routing/calculate-travel-time";
import { detectServiceWindowRisk } from "@/lib/scheduling/detect-service-window-risk";
import { estimateArrivalIso } from "@/lib/scheduling/estimate-arrival-time";

export interface ScoringContext {
  currentAssignments: Inspection[];
}

/** Utilization (0-100) above which available-capacity scoring starts dropping toward 0. */
const CAPACITY_SATURATION_UTILIZATION = 100;
/** Travel minutes at/above which travel-proximity scoring bottoms out at 0. */
const MAX_REASONABLE_TRAVEL_MINUTES = 45;

function nearestAssignmentLocation(
  inspector: Inspector,
  target: Inspection,
  currentAssignments: Inspection[],
): { latitude: number; longitude: number } {
  if (currentAssignments.length === 0) {
    return inspector.currentLocation;
  }
  const targetTime = Date.parse(target.serviceWindowStart);
  const nearest = [...currentAssignments].sort(
    (a, b) =>
      Math.abs(Date.parse(a.serviceWindowStart) - targetTime) -
      Math.abs(Date.parse(b.serviceWindowStart) - targetTime),
  )[0];
  return { latitude: nearest.latitude, longitude: nearest.longitude };
}

/**
 * Deterministic soft-constraint ranking score (MASTER_BUILD_PROMPT.md §22).
 * Every sub-score is scaled directly by the corresponding configurable
 * policy weight, so the weights genuinely control ranking, not just labels.
 * This never gates assignment — only calculateInspectorEligibility does.
 */
export function calculateAssignmentScore(
  inspector: Inspector,
  inspection: Inspection,
  inspectionType: InspectionType,
  context: ScoringContext,
  policy: DemoSchedulingPolicy,
): ScoreBreakdown {
  const w = policy.weights;

  const skillCompatibility =
    inspector.skills.length > 0
      ? Math.min(
          w.skillCompatibility,
          Math.round((inspectionType.requiredSkills.length / inspector.skills.length) * w.skillCompatibility),
        )
      : 0;

  const districtPreference =
    inspection.district === inspector.homeDistrict ? w.districtPreference : Math.round(w.districtPreference * 0.5);

  const workingMinutes =
    context.currentAssignments.reduce((sum, i) => sum + i.estimatedDuration, 0) +
    inspection.estimatedDuration;
  const resultingUtilization = Math.min(
    CAPACITY_SATURATION_UTILIZATION,
    (workingMinutes / inspector.maxDailyMinutes) * 100,
  );
  const availableCapacity = Math.round(
    w.availableCapacity * (1 - resultingUtilization / CAPACITY_SATURATION_UTILIZATION),
  );

  const fromLocation = nearestAssignmentLocation(inspector, inspection, context.currentAssignments);
  const travel = calculateTravelTime(fromLocation, {
    latitude: inspection.latitude,
    longitude: inspection.longitude,
  });
  const travelProximity = Math.max(
    0,
    Math.round(w.travelProximity * (1 - travel.minutes / MAX_REASONABLE_TRAVEL_MINUTES)),
  );

  const estimatedArrival = estimateArrivalIso(inspector, inspection, context.currentAssignments);
  const risk = detectServiceWindowRisk(inspection, estimatedArrival);
  const serviceWindowCompatibility = risk.atRisk ? 0 : w.serviceWindowCompatibility;

  const continuity = context.currentAssignments.some((i) => i.district === inspection.district)
    ? w.continuity
    : 0;

  const total =
    skillCompatibility +
    districtPreference +
    availableCapacity +
    travelProximity +
    serviceWindowCompatibility +
    continuity;

  return {
    skillCompatibility,
    districtPreference,
    availableCapacity,
    travelProximity,
    serviceWindowCompatibility,
    continuity,
    total,
  };
}
