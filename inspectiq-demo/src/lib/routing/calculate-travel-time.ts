import type { GeoPoint } from "@/types";

/**
 * MASTER_BUILD_PROMPT.md §23: "coordinate distance + deterministic synthetic
 * drive-time multiplier." No external routing API — straight-line (haversine)
 * distance scaled by a fixed average speed, plus a small fixed per-stop
 * overhead for parking/walk-up. Both constants are demo-policy values,
 * exported so they stay configurable rather than buried inline.
 */
export const AVERAGE_DRIVE_SPEED_MPH = 28;
export const PER_STOP_OVERHEAD_MINUTES = 4;

const EARTH_RADIUS_MILES = 3958.8;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function calculateDistanceMiles(from: GeoPoint, to: GeoPoint): number {
  const dLat = toRadians(to.latitude - from.latitude);
  const dLng = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);

  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS_MILES * c;
}

export interface TravelEstimate {
  miles: number;
  minutes: number;
}

export function calculateTravelTime(from: GeoPoint, to: GeoPoint): TravelEstimate {
  const miles = calculateDistanceMiles(from, to);
  const driveMinutes = (miles / AVERAGE_DRIVE_SPEED_MPH) * 60;
  const minutes = Math.round(driveMinutes + PER_STOP_OVERHEAD_MINUTES);

  return { miles: Math.round(miles * 10) / 10, minutes };
}
