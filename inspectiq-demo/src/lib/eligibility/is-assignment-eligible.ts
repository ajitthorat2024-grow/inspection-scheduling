import { DISTRICT_LABELS } from "@/types";
import type { Inspection, InspectionType, Inspector } from "@/types";

export interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
}

/**
 * Pure hard-constraint check (MASTER_BUILD_PROMPT.md §20). Does not consider
 * schedule overlap or daily-capacity totals — those are dataset-wide checks,
 * see lib/scheduling/schedule-conflicts.ts and lib/scheduling/capacity.ts.
 * This is not the recovery/scoring engine: it only answers pass/fail.
 */
export function isAssignmentEligible(
  inspector: Inspector,
  inspection: Inspection,
  inspectionType: InspectionType,
): EligibilityResult {
  const reasons: string[] = [];

  if (inspector.status === "Absent") {
    reasons.push(`${inspector.name} is absent.`);
  }
  if (inspector.status === "OffDuty") {
    reasons.push(`${inspector.name} is off duty.`);
  }

  const missingSkills = inspectionType.requiredSkills.filter(
    (skill) => !inspector.skills.includes(skill),
  );
  if (missingSkills.length > 0) {
    reasons.push(
      `${inspector.name} is missing required skill(s): ${missingSkills.join(", ")}.`,
    );
  }

  const missingCertifications = inspectionType.requiredCertifications.filter(
    (certification) => !inspector.certifications.includes(certification),
  );
  if (missingCertifications.length > 0) {
    reasons.push(
      `${inspector.name} is missing required certification(s): ${missingCertifications.join(", ")}.`,
    );
  }

  if (!inspector.allowedDistricts.includes(inspection.district)) {
    reasons.push(
      `${inspector.name} is not permitted to work in ${DISTRICT_LABELS[inspection.district]}.`,
    );
  }

  return { eligible: reasons.length === 0, reasons };
}
