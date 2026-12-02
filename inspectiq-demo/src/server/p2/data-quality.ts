import type { P2Inspection, P2ProposedAssignment, P2UnresolvedItem } from "@/types/p2";

/**
 * Data-quality gate applied before inspections reach the scheduling agent.
 * Deterministic INPUT VALIDATION only: it decides, field by field, whether a
 * record is complete and known enough to be scheduled at all. It never
 * chooses an inspector, order, date or time and never corrects or invents a
 * value. Whether any inspector holds or is available for the required
 * discipline is NOT checked here — that is availability, decided by the
 * agent (UNASSIGNED_NO_QUALIFIED_INSPECTOR). An invalid record is kept out
 * of the agent's tools and receives a "needs_clarification" decision with
 * the exact field, the value received and a supervisor action.
 *
 * Known values follow the client's current inspector-assignment script
 * (Inspection Team + the record type's structure → discipline).
 */

/** Inspection Teams the client's assignment script handles, with the record category each applies to. */
export const P2_KNOWN_INSPECTION_TEAMS: Record<string, { category: "Residential" | "Commercial" | "Fire"; prefix: string }> = {
  "Ren/Add/Garages 0 -40K Inspection Team": { category: "Residential", prefix: "Res Reno <40K" },
  "Ren/Add/Garages 40K+ Inspection Team": { category: "Residential", prefix: "Res Reno >40K" },
  "SFR New - 0-175K Inspection Team": { category: "Residential", prefix: "Res SFH New <175K" },
  "SFH New 175K+ - Inspection Team": { category: "Residential", prefix: "Res SFH New >175K" },
  "SFR- New - Townhome Inspection Team": { category: "Residential", prefix: "Res New Townhome" },
  "SPT Inspection Team": { category: "Commercial", prefix: "SPT" },
  "MMF Inspection Team": { category: "Commercial", prefix: "MMF" },
  "High Rise Inspection Team": { category: "Commercial", prefix: "High Rise" },
  "Commercial Inspection Team": { category: "Commercial", prefix: "Commercial" },
  "City Fire Inspection Team": { category: "Fire", prefix: "City Fire Inspection Team" },
};
const TRADES = ["Electrical", "Mechanical", "Plumbing"];

/**
 * Configured patterns (POC configuration; replace when the client supplies its own).
 * Identifiers: letters and digits, optionally joined by hyphens (e.g. 705103, RES-ALT-26-002188).
 * District: a numeric district code (e.g. 49). A valid code that no inspector covers is still
 * valid input: that is an availability question for the agent, not a data-quality failure.
 */
export const P2_IDENTIFIER_PATTERN = /^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/;
export const P2_DISTRICT_CODE_PATTERN = /^\d{1,4}$/;

/** One field that failed validation: the exact source field, the value received, and why. */
export interface DataQualityIssue {
  field: string;
  /** The value as supplied — missing, blank, spaces only, or the quoted value. Never corrected. */
  received: string;
  problem: string;
}

export interface DataQualityResult {
  inspectionNo: string;
  ok: boolean;
  fields: DataQualityIssue[];
  /** One plain statement per failed field: `<field>: received <value> — <problem>`. */
  issues: string[];
  /** What the supervisor must do before the inspection can be scheduled. */
  supervisorAction: string;
}

/** Blank, spaces only, or special characters only (no letter or digit). */
export function isUnusableText(value: string | null | undefined): boolean {
  if (value === null || value === undefined) return true;
  const text = value.trim();
  return text === "" || !/[A-Za-z0-9]/.test(text);
}

const shown = (v: string | null | undefined) => (v === null || v === undefined ? "missing" : v === "" ? "blank" : v.trim() === "" ? "spaces only" : `"${v}"`);

/**
 * The discipline the client's script would set for this record type and team,
 * or the field that makes it impossible (validation only; the discipline is
 * not given to the agent). It does not ask whether anyone holds the discipline.
 */
export function derivableDiscipline(recordType: string | null, team: string | null): { discipline: string | null; problem: DataQualityIssue | null } {
  const levels = (recordType ?? "").split("/");
  const [level0, level1, level2, level3] = levels;
  if (level2 === "Fire") {
    return { discipline: team === "City Fire Inspection Team" ? "City Fire Inspection Team" : "County Fire Inspection Team", problem: null };
  }
  const known = team ? P2_KNOWN_INSPECTION_TEAMS[team] : undefined;
  if (!known || known.category === "Fire") return { discipline: null, problem: { field: "Inspection Team", received: shown(team), problem: "not a configured Inspection Team" } };
  if (levels.length !== 4 || level0 !== "Building" || (level1 !== "Residential" && level1 !== "Commercial") || !level2) {
    return { discipline: null, problem: { field: "RecordType", received: shown(recordType), problem: "not a configured record type (Building/Residential|Commercial/<type>/NA)" } };
  }
  if (level1 !== known.category) return { discipline: null, problem: { field: "RecordType", received: shown(recordType), problem: `a ${level1} record type cannot use Inspection Team "${team}"` } };
  if (!TRADES.includes(level2)) return { discipline: `${known.prefix} - Building`, problem: null };
  if (level3 !== "NA") return { discipline: null, problem: { field: "RecordType", received: shown(recordType), problem: "not a configured record type for its trade" } };
  return { discipline: `${known.prefix} - ${level2}`, problem: null };
}

const IDENTIFIER_PROBLEM = "does not match the identifier pattern (letters and digits, optionally joined by hyphens)";

/**
 * Field-level validation of one inspection, by field type:
 * - identifier fields: InspectionNo (required); RecordId and ParcelNumber when supplied — identifier pattern;
 * - configuration fields: RecordType, Inspection Team, InspectionType, InspectionDistrict — present, not
 *   blank or spaces only, not special characters only, and a configured value;
 * - ScheduleDate must be a usable date; a supplied ScheduledStartTime must be a usable time;
 * - free-text fields (site address, city) are not validated: normal punctuation such as # / - & is fine.
 */
export function checkInspectionDataQuality(inspection: P2Inspection): DataQualityResult {
  const fields: DataQualityIssue[] = [];
  const add = (field: string, value: string | null | undefined, problem: string) => fields.push({ field, received: shown(value), problem });
  const present = (field: string, value: string | null | undefined): value is string => {
    if (value === null || value === undefined) add(field, value, "required value is missing");
    else if (value.trim() === "") add(field, value, value === "" ? "required value is blank" : "spaces only");
    else if (!/[A-Za-z0-9]/.test(value)) add(field, value, "special characters only; not a configured value");
    else return true;
    return false;
  };

  if (present("InspectionNo", inspection.inspectionNo) && !P2_IDENTIFIER_PATTERN.test(inspection.inspectionNo.trim())) add("InspectionNo", inspection.inspectionNo, IDENTIFIER_PROBLEM);
  for (const [field, value] of [["RecordId", inspection.recordId], ["ParcelNumber", inspection.parcelNumber]] as const) {
    if (value === null || value === undefined || value === "") continue;
    if (value.trim() === "") add(field, value, "spaces only");
    else if (!P2_IDENTIFIER_PATTERN.test(value.trim())) add(field, value, IDENTIFIER_PROBLEM);
  }
  const recordTypeOk = present("RecordType", inspection.recordType);
  const teamOk = present("Inspection Team", inspection.inspectionTeam);
  if (recordTypeOk && teamOk) {
    const { problem } = derivableDiscipline(inspection.recordType, inspection.inspectionTeam);
    if (problem) fields.push(problem);
  } else if (teamOk && !P2_KNOWN_INSPECTION_TEAMS[inspection.inspectionTeam!]) {
    add("Inspection Team", inspection.inspectionTeam, "not a configured Inspection Team");
  }
  present("InspectionType", inspection.inspectionType);
  if (present("InspectionDistrict", inspection.inspectionDistrict) && !P2_DISTRICT_CODE_PATTERN.test(inspection.inspectionDistrict.trim())) {
    add("InspectionDistrict", inspection.inspectionDistrict, "not a valid configured district code (digits)");
  }
  if (!inspection.scheduleDate) add("ScheduleDate", inspection.scheduleDateRaw, "not a usable date");
  if (inspection.scheduledStartTime === null && inspection.scheduledStartTimeRaw !== null && inspection.scheduledStartTimeRaw.trim() !== "") {
    add("ScheduledStartTime", inspection.scheduledStartTimeRaw, "not a usable time");
  }
  return {
    inspectionNo: inspection.inspectionNo,
    ok: fields.length === 0,
    fields,
    issues: fields.map((f) => `${f.field}: received ${f.received} — ${f.problem}`),
    supervisorAction: fields.length ? `Correct the source record before scheduling: ${fields.map((f) => `supply a valid ${f.field} (received ${f.received})`).join("; ")}.` : "",
  };
}

/** The decision and supervisor item recorded for an invalid record (it is never offered to the agent). */
export function dataQualityDecision(inspection: P2Inspection, result: DataQualityResult): { assignment: P2ProposedAssignment; unresolved: P2UnresolvedItem } {
  return {
    assignment: {
      inspectionNo: inspection.inspectionNo,
      result: "needs_clarification",
      originalDate: inspection.scheduleDate ?? undefined,
      proposedDate: null,
      proposedInspectorId: null,
      startTime: null,
      endTime: null,
      travelMinutesBefore: 0,
      requiredDiscipline: "unresolved",
      reasonCode: "NEEDS_SOURCE_CLARIFICATION",
      sourceRefs: [`INSP:${inspection.inspectionNo}`],
      comparisonWithCurrentAssignment: "not_comparable",
      changeFromPreviousProposal: null,
      changeNote: null,
      unassignedEvidence: null,
    },
    unresolved: {
      inspectionNo: inspection.inspectionNo,
      issue: `Data quality: ${result.issues.join("; ")}. Not sent to the scheduling agent.`,
      requiredClientInput: `Supervisor action: ${result.supervisorAction}`,
    },
  };
}
