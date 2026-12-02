import type { GeoPoint } from "@/types";
import { calculateTravelTime } from "@/lib/routing/calculate-travel-time";

export interface RouteStop {
  id: string;
  location: GeoPoint;
}

export interface OptimizedRoute {
  orderedStopIds: string[];
  totalMiles: number;
  totalMinutes: number;
}

/**
 * Deterministic nearest-neighbor route ordering (MASTER_BUILD_PROMPT.md §23).
 * Not a true TSP solver — a demo-appropriate, always-reproducible heuristic.
 * Ties are broken by the stop's original input order, so results never vary
 * between runs on the same input.
 */
export function optimizeRoute(start: GeoPoint, stops: RouteStop[]): OptimizedRoute {
  const remaining = [...stops];
  const orderedStopIds: string[] = [];
  let totalMiles = 0;
  let totalMinutes = 0;
  let current = start;

  while (remaining.length > 0) {
    let nearestIndex = 0;
    let nearestEstimate = calculateTravelTime(current, remaining[0].location);

    for (let i = 1; i < remaining.length; i += 1) {
      const estimate = calculateTravelTime(current, remaining[i].location);
      if (estimate.miles < nearestEstimate.miles) {
        nearestIndex = i;
        nearestEstimate = estimate;
      }
    }

    const [next] = remaining.splice(nearestIndex, 1);
    orderedStopIds.push(next.id);
    totalMiles += nearestEstimate.miles;
    totalMinutes += nearestEstimate.minutes;
    current = next.location;
  }

  return {
    orderedStopIds,
    totalMiles: Math.round(totalMiles * 10) / 10,
    totalMinutes,
  };
}
