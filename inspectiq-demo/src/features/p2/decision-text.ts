import { formatDay } from "@/server/p2/business-days";
import type { P2ProposedAssignment, P2ReasonCode } from "@/types/p2";

/**
 * Display-only text for a saved agent decision. Built from the saved fields
 * (inspector, time, discipline, travel, reason code) and source lookups for
 * names — no model call. It never infers eligibility, recommends anything, or
 * alters the decision.
 */

export interface P2InspectionDisplay {
  recordId: string | null;
  inspectionType: string | null;
  inspectionTeam: string | null;
  inspectionDistrict: string | null;
  sourceRow: string;
  currentInspectorName: string | null;
  /** The source ScheduledStartTime when the inspection has a fixed appointment time. */
  scheduledStartTime?: string | null;
}

/** Source lookups for display: inspector names by ID and inspection fields by InspectionNo. */
export interface P2DisplayLookup {
  inspectors: Record<string, string | null>;
  inspections: Record<string, P2InspectionDisplay>;
}

export const REASON_CODE_LABELS: Record<P2ReasonCode, string> = {
  QUALIFIED_FREE_WINDOW: "Qualified inspector with a free window",
  FIXED_TIME_QUALIFIED_ASSIGNMENT: "Fixed start time kept",
  IN_DISTRICT_ASSIGNMENT: "In-district inspector",
  OUT_OF_DISTRICT_FALLBACK: "Out-of-district cover (no safe in-district option)",
  ABSENCE_RECOVERY_REASSIGNMENT: "Reassigned after an absence",
  NEXT_AVAILABLE_BUSINESS_DAY: "Earliest safe slot in the next five business days",
  UNASSIGNED_NO_SAFE_WINDOW: "No safe qualified-inspector window",
  UNASSIGNED_NO_QUALIFIED_INSPECTOR: "No qualified inspector is available for the required discipline",
  NEEDS_SOURCE_CLARIFICATION: "Source data needs clarification",
};

/** "14:00" → "2:00 PM". */
export function formatClock(hhmm: string | null): string {
  if (!hhmm) return "—";
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export function inspectorLabel(id: string | null, lookup: P2DisplayLookup, fallback?: string | null): string {
  if (!id) return "—";
  return lookup.inspectors[id] ?? fallback ?? id;
}

/** One or two short sentences describing the saved decision, e.g. "Assigned to Pete McCann at 2:00 PM. Required discipline: …" */
export function describeDecision(a: P2ProposedAssignment, lookup: P2DisplayLookup): string {
  const discipline = a.requiredDiscipline === "unresolved" ? "not established from the source" : a.requiredDiscipline;
  const code = a.reasonCode ? ` ${REASON_CODE_LABELS[a.reasonCode]}.` : "";

  if (a.result === "assigned") {
    const travel = a.travelMinutesBefore === 0 ? "No travel before this stop." : `${a.travelMinutesBefore} min travel before.`;
    return `Assigned to ${inspectorLabel(a.proposedInspectorId, lookup, a.proposedInspectorName)} at ${formatClock(a.startTime)}. Required discipline: ${discipline}. ${travel}${code}`;
  }
  if (a.result === "rescheduled_next_available") {
    const moved = a.originalDate ? ` No safe eligible slot on ${formatDay(a.originalDate)}.` : "";
    return `Proposed for ${a.proposedDate ? formatDay(a.proposedDate) : "a later business day"} at ${formatClock(a.startTime)} with ${inspectorLabel(a.proposedInspectorId, lookup)} — POC proposed availability, pending supervisor approval.${moved} Required discipline: ${discipline}.`;
  }
  if (a.result === "unassigned") {
    const checked = a.unassignedEvidence?.qualifiedInspectorsConsidered.length;
    return `Not scheduled: no qualified inspector has a safe in-shift window${a.proposedDate === null && a.originalDate ? " today or in the next five business days" : ""}${checked ? ` (${checked} qualified inspector${checked === 1 ? "" : "s"} checked)` : ""}. Required discipline: ${discipline}.`;
  }
  return `Needs source clarification before it can be scheduled. Required discipline: ${discipline}.`;
}
