import type { GeoPoint, Inspection, Inspector } from "@/types";
import { calculateTravelTime } from "@/lib/routing/calculate-travel-time";

/**
 * Estimates when an inspector would realistically arrive at `target`, given
 * whichever of their other assignments today ends closest before it. This is
 * what lets detectServiceWindowRisk mean something real — checking a window
 * against itself is a tautology, so scoring/strategy code must feed this
 * estimate in, not the target's own promised start time.
 *
 * If the inspector has no prior assignment that day, the promised start time
 * is returned as-is (nothing else constrains their arrival).
 */
export function estimateArrivalIso(
  inspector: Inspector,
  target: Inspection,
  currentAssignments: Inspection[],
): string {
  const targetStart = Date.parse(target.serviceWindowStart);

  const priorAssignments = currentAssignments.filter(
    (i) => Date.parse(i.serviceWindowEnd) <= targetStart,
  );

  if (priorAssignments.length === 0) {
    return target.serviceWindowStart;
  }

  const immediatelyPrior = priorAssignments.reduce((latest, candidate) =>
    Date.parse(candidate.serviceWindowEnd) > Date.parse(latest.serviceWindowEnd)
      ? candidate
      : latest,
  );

  const priorLocation: GeoPoint = {
    latitude: immediatelyPrior.latitude,
    longitude: immediatelyPrior.longitude,
  };
  const targetLocation: GeoPoint = { latitude: target.latitude, longitude: target.longitude };
  const travel = calculateTravelTime(priorLocation, targetLocation);

  const earliestPossibleArrival = Date.parse(immediatelyPrior.serviceWindowEnd) + travel.minutes * 60000;

  // Keep the original string (and its format) when nothing pushes the arrival
  // later — only construct a new timestamp when genuinely delayed, so callers
  // comparing against the promised start don't see a spurious format change.
  if (earliestPossibleArrival <= targetStart) {
    return target.serviceWindowStart;
  }
  return new Date(earliestPossibleArrival).toISOString();
}
