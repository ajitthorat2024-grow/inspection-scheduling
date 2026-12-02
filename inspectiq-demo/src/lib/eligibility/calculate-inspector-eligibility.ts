import type { Inspection, InspectionType, Inspector } from "@/types";
import { isAssignmentEligible } from "@/lib/eligibility/is-assignment-eligible";
import { doWindowsOverlap } from "@/lib/scheduling/schedule-conflicts";

export interface EligibilityContext {
  /** The inspector's other inspections today — excludes the one being evaluated. */
  currentAssignments: Inspection[];
  /**
   * MASTER_BUILD_PROMPT.md §20: "daily working-time maximum would be violated
   * beyond allowed override threshold." Zero unless a strategy explicitly
   * allows a bounded overtime override (see generate-recovery-strategies.ts).
   */
  overtimeAllowanceMinutes?: number;
}

export interface InspectorEligibilityResult {
  eligible: boolean;
  reasons: string[];
}

/**
 * Full hard-constraint pass/fail for the recovery engine: reuses
 * isAssignmentEligible's per-pair checks (skills, certifications, active
 * status, allowed district) and adds the two checks that require knowing the
 * inspector's *current* schedule — overlap and daily-capacity — which are
 * out of scope for a pure per-pair function. AI/scoring never overrides any
 * of these; see calculate-assignment-score.ts for the separate soft ranking.
 */
export function calculateInspectorEligibility(
  inspector: Inspector,
  inspection: Inspection,
  inspectionType: InspectionType,
  context: EligibilityContext,
): InspectorEligibilityResult {
  const reasons: string[] = [];

  const base = isAssignmentEligible(inspector, inspection, inspectionType);
  reasons.push(...base.reasons);

  const conflicting = context.currentAssignments.filter((existing) =>
    doWindowsOverlap(existing, inspection),
  );
  if (conflicting.length > 0) {
    reasons.push(
      `${inspector.name} already has an appointment (${conflicting[0].permitNumber}) during this service window.`,
    );
  }

  const overtimeAllowance = context.overtimeAllowanceMinutes ?? 0;
  const workingMinutes =
    context.currentAssignments.reduce((sum, i) => sum + i.estimatedDuration, 0) +
    inspection.estimatedDuration;
  const dailyLimit = inspector.maxDailyMinutes + overtimeAllowance;
  if (workingMinutes > dailyLimit) {
    reasons.push(
      `Assigning this inspection would give ${inspector.name} ${workingMinutes} minutes of work, exceeding the ${dailyLimit}-minute daily maximum.`,
    );
  }

  return { eligible: reasons.length === 0, reasons };
}
