import { createHash } from "node:crypto";
import { ESTIMATED_TRAVEL_LABEL, TRAVEL_TYPE_LABELS } from "@/features/p2/travel-labels";
import type { P2Inspection, P2TravelSimulationConfig, P2TravelType } from "@/types/p2";

export { TRAVEL_TYPE_LABELS };

/**
 * POC travel-time simulator. A simulation only: no routing, GPS, maps, road
 * distance, or traffic. It answers "how many minutes does this trip take" for
 * one movement the agent asks about; it never chooses an inspector, an order,
 * a day, or a time.
 *
 * - Remote / LRI inspection: 0 minutes.
 * - Consecutive physical inspections of the same inspector on the same day at
 *   the same non-empty ParcelNumber: 0 minutes.
 * - Every other physical trip (including the first of the day): a value from a
 *   normal distribution (mean 20) truncated to 5–45 minutes, drawn from a hash
 *   of the movement, so the same movement always gets the same value.
 */

export const P2_TRAVEL_SIMULATION: P2TravelSimulationConfig = {
  version: "poc-travel-sim-v1",
  remoteLriMinutes: 0,
  sameParcelConsecutiveMinutes: 0,
  minPhysicalMinutes: 5,
  maxPhysicalMinutes: 45,
  meanMinutes: 20,
  standardDeviationMinutes: 8,
};

/** The one factual test for remote / LRI: the inspection's own type text says so. */
export function isRemoteInspection(inspection: Pick<P2Inspection, "inspectionType" | "recordTypeAlias"> | null | undefined): boolean {
  if (!inspection) return false;
  return /\bLRI\b|remote|virtual/i.test(`${inspection.inspectionType ?? ""} ${inspection.recordTypeAlias ?? ""}`);
}

export interface TravelMovement {
  inspectorId: string;
  scheduleDate: string;
  /** Previous physical stop's InspectionNo; null for the first physical inspection of the day. */
  fromInspectionNo: string | null;
  toInspectionNo: string;
  fromParcelNumber: string | null;
  toParcelNumber: string | null;
  /** The destination inspection is remote / LRI. */
  toIsRemote: boolean;
}

export interface SimulatedTravel {
  travelType: P2TravelType;
  travelMinutes: number;
  reason: string;
  configVersion: string;
}

const hasParcel = (p: string | null | undefined): p is string => typeof p === "string" && p.trim() !== "";

/** Deterministic uniform numbers in (0, 1) for a movement key. */
function uniforms(key: string, round: number): [number, number] {
  const digest = createHash("sha256").update(`${key}#${round}`).digest();
  const u = (offset: number) => (digest.readUInt32BE(offset) + 1) / 4_294_967_297;
  return [u(0), u(4)];
}

/** Stable truncated-normal draw for one movement (Box–Muller; out-of-range draws are redrawn, never clamped). */
export function simulatedMinutes(key: string, config: P2TravelSimulationConfig = P2_TRAVEL_SIMULATION): number {
  for (let round = 0; round < 64; round += 1) {
    const [u1, u2] = uniforms(key, round);
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    const minutes = Math.round(config.meanMinutes + config.standardDeviationMinutes * z);
    if (minutes >= config.minPhysicalMinutes && minutes <= config.maxPhysicalMinutes) return minutes;
  }
  return Math.round(config.meanMinutes);
}

export function movementKey(m: Pick<TravelMovement, "inspectorId" | "scheduleDate" | "fromInspectionNo" | "toInspectionNo">): string {
  return [m.inspectorId, m.scheduleDate, m.fromInspectionNo ?? "START", m.toInspectionNo].join("|");
}

export function simulateTravel(m: TravelMovement, config: P2TravelSimulationConfig = P2_TRAVEL_SIMULATION): SimulatedTravel {
  if (m.toIsRemote) {
    return { travelType: "remote_lri", travelMinutes: config.remoteLriMinutes, reason: TRAVEL_TYPE_LABELS.remote_lri, configVersion: config.version };
  }
  // Both parcel numbers must be present and equal: two blanks are never "the same parcel".
  if (m.fromInspectionNo && hasParcel(m.fromParcelNumber) && hasParcel(m.toParcelNumber) && m.fromParcelNumber.trim() === m.toParcelNumber.trim()) {
    return {
      travelType: "same_parcel",
      travelMinutes: config.sameParcelConsecutiveMinutes,
      reason: TRAVEL_TYPE_LABELS.same_parcel,
      configVersion: config.version,
    };
  }
  return {
    travelType: "simulated",
    travelMinutes: simulatedMinutes(movementKey(m), config),
    reason: m.fromInspectionNo ? ESTIMATED_TRAVEL_LABEL : `${ESTIMATED_TRAVEL_LABEL} (first inspection of the day)`,
    configVersion: config.version,
  };
}
