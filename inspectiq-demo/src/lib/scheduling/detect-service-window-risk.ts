import type { Inspection } from "@/types";

export interface ServiceWindowRiskResult {
  atRisk: boolean;
  minutesLate: number;
  reason: string | null;
}

/**
 * Checks whether a proposed arrival time falls within an inspection's
 * promised service window. Pure — does not consult live/current status;
 * callers who want the already-flagged AtRisk seed data can just read
 * inspection.status directly.
 */
export function detectServiceWindowRisk(
  inspection: Inspection,
  proposedArrivalIso: string,
): ServiceWindowRiskResult {
  const windowStart = Date.parse(inspection.serviceWindowStart);
  const windowEnd = Date.parse(inspection.serviceWindowEnd);
  const proposed = Date.parse(proposedArrivalIso);

  if (proposed > windowEnd) {
    const minutesLate = Math.round((proposed - windowEnd) / 60000);
    return {
      atRisk: true,
      minutesLate,
      reason: `Proposed arrival is ${minutesLate} minute${minutesLate === 1 ? "" : "s"} after the promised window ends.`,
    };
  }

  if (proposed < windowStart) {
    const minutesEarly = Math.round((windowStart - proposed) / 60000);
    return {
      atRisk: true,
      minutesLate: -minutesEarly,
      reason: `Proposed arrival is ${minutesEarly} minute${minutesEarly === 1 ? "" : "s"} before the promised window opens.`,
    };
  }

  return { atRisk: false, minutesLate: 0, reason: null };
}
