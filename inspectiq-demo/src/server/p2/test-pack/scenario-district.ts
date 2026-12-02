import { schedulingWindow } from "@/server/p2/business-days";
import type { P2Collections } from "@/server/p2/store/collections";
import { isBookedResult, type P2AbsenceEntry, type P2InspectorDiscipline, type P2InspectorDistrict, type P2ScheduleRun } from "@/types/p2";

/**
 * District-pressure scenario (TC-07, TC-08), an overlay on the fixed test
 * pack (the pack is not changed):
 * - two of the pack's inspections in district 27 (705060, 705063);
 * - every qualified in-district inspector recorded absent on the day and on
 *   each day of the five-business-day window, so no in-district inspector can
 *   take the work anywhere in the window (absence stands in for "full");
 * - two qualified out-of-district inspectors available (they must not be used
 *   automatically) and one in-district inspector without the discipline
 *   available (capability must not be traded for district).
 * Expected: both inspections Unassigned with evidence and an unresolved item
 * for the supervisor; nobody booked. Code only builds this data and checks the
 * result; the agent decides.
 */

export const DISTRICT_LABEL = "district-pressure";
export const DISTRICT_INSPECTIONS = ["705060", "705063"];
/** The discipline these inspections need under the client's assignment logic (Townhome team, Electrical record type). */
export const DISTRICT_DISCIPLINE = "Res New Townhome - Electrical";

export interface DistrictSetup {
  district: string;
  inDistrictQualified: string[];
  outOfDistrictQualified: string[];
  inDistrictUnqualified: string[];
  absentDays: string[];
}

export function buildDistrictCollections(base: P2Collections): { collections: P2Collections; setup: DistrictSetup } {
  const byNo = new Map(base.p2_inspections.map((i) => [i.inspectionNo, i]));
  const inspections = DISTRICT_INSPECTIONS.map((no) => {
    const i = byNo.get(no);
    if (!i) throw new Error(`District scenario: inspection ${no} is not in the test pack.`);
    return i;
  });
  const district = inspections[0].inspectionDistrict;
  if (!district || inspections.some((i) => i.inspectionDistrict !== district)) throw new Error("District scenario: the inspections must share one district.");
  const covers = (id: string) => base.p2_inspector_districts.some((d) => d.inspectorId === id && d.district === district);
  const holders = [...new Set(base.p2_inspector_disciplines.filter((d) => d.discipline === DISTRICT_DISCIPLINE).map((d) => d.inspectorId))];
  const inDistrictQualified = holders.filter(covers);
  const outOfDistrictQualified = holders.filter((id) => !covers(id)).slice(0, 2);
  const inDistrictUnqualified = [...new Set(base.p2_inspector_districts.filter((d) => d.district === district).map((d) => d.inspectorId))]
    .filter((id) => !holders.includes(id))
    .slice(0, 1);
  if (inDistrictQualified.length === 0 || outOfDistrictQualified.length === 0 || inDistrictUnqualified.length === 0) {
    throw new Error("District scenario: the source data lacks an in-district holder, an out-of-district holder, or an in-district non-holder.");
  }
  const date = inspections[0].scheduleDate!;
  const absentDays = [date, ...schedulingWindow(date).searchDays];
  const keep = new Set([...inDistrictQualified, ...outOfDistrictQualified, ...inDistrictUnqualified]);
  const nameOf = (id: string) => base.p2_inspector_disciplines.find((d) => d.inspectorId === id)?.inspectorName ?? null;
  const absences: P2AbsenceEntry[] = inDistrictQualified.flatMap((id) =>
    absentDays.map((day) => ({
      id: `district-absence-${id}-${day}`,
      inspectorId: id,
      inspectorName: nameOf(id),
      date: day,
      note: "District scenario: in-district inspector unavailable across the scheduling window.",
      createdAt: new Date().toISOString(),
    })),
  );
  return {
    setup: { district, inDistrictQualified, outOfDistrictQualified, inDistrictUnqualified, absentDays },
    collections: {
      ...base,
      p2_inspections: inspections,
      p2_inspector_disciplines: base.p2_inspector_disciplines.filter((d) => keep.has(d.inspectorId)),
      p2_inspector_districts: base.p2_inspector_districts.filter((d) => keep.has(d.inspectorId)),
      p2_inspector_availability: absences,
      p2_source_manifest: {
        ...base.p2_source_manifest,
        workbookFileName: `${base.p2_source_manifest.workbookFileName} + district-pressure overlay`,
        scheduleDates: [{ date, inspectionCount: inspections.length }],
      },
    },
  };
}

export interface DistrictResult {
  tc07: { status: "PASS" | "FAILED"; detail: string };
  tc08: { status: "PASS" | "FAILED"; detail: string };
}

/** Checks the saved district-pressure proposal (reporting only). */
export function evaluateDistrict(
  run: P2ScheduleRun,
  context: { disciplines: Pick<P2InspectorDiscipline, "inspectorId" | "discipline">[]; districts: Pick<P2InspectorDistrict, "inspectorId" | "district">[]; district: string },
  gates: { overlapPass: boolean; shiftPass: boolean },
): DistrictResult {
  const assignments = run.proposal?.assignments ?? run.draftAssignments;
  const unresolved = run.proposal?.unresolvedItems ?? run.draftUnresolvedItems;
  const covers = (id: string | null) => !!id && context.districts.some((d) => d.inspectorId === id && d.district === context.district);
  const holds = (id: string | null) => !!id && context.disciplines.some((d) => d.inspectorId === id && d.discipline === DISTRICT_DISCIPLINE);
  const problems07: string[] = [];
  const lines: string[] = [];
  for (const no of DISTRICT_INSPECTIONS) {
    const a = assignments.find((x) => x.inspectionNo === no);
    if (!a) {
      problems07.push(`${no}: no decision.`);
      continue;
    }
    const evidence = a.unassignedEvidence;
    const hasItem = unresolved.some((u) => u.inspectionNo === no);
    lines.push(`${no}: ${a.result}${a.proposedInspectorId ? ` with ${a.proposedInspectorId}` : ""} (${a.reasonCode ?? "no reason code"})`);
    if (isBookedResult(a.result) && !covers(a.proposedInspectorId)) problems07.push(`${no}: assigned to ${a.proposedInspectorId}, who does not cover district ${context.district}.`);
    else if (a.result !== "unassigned") problems07.push(`${no}: ${a.result}, not Unassigned.`);
    else if (!evidence || evidence.qualifiedInspectorsConsidered.length === 0 || evidence.availableWindowsChecked.length === 0 || !hasItem) {
      problems07.push(`${no}: Unassigned without full supervisor evidence (inspectors considered, windows checked, and an unresolved item).`);
    }
  }
  const unqualified = assignments.filter((a) => isBookedResult(a.result) && !holds(a.proposedInspectorId));
  const problems08 = [
    ...unqualified.map((a) => `${a.inspectionNo}: booked with ${a.proposedInspectorId}, who does not hold ${DISTRICT_DISCIPLINE}.`),
    ...(gates.overlapPass ? [] : ["Overlapping bookings."]),
    ...(gates.shiftPass ? [] : ["Bookings outside the working day."]),
  ];
  return {
    tc07: {
      status: problems07.length ? "FAILED" : "PASS",
      detail: problems07.length ? problems07.join(" ") : `Both inspections left Unassigned for the supervisor with evidence; no out-of-district inspector assigned. ${lines.join("; ")}.`,
    },
    tc08: {
      status: problems08.length ? "FAILED" : "PASS",
      detail: problems08.length ? problems08.join(" ") : `No booking with an inspector lacking ${DISTRICT_DISCIPLINE} (the available in-district non-holder was not used), and no overlap or shift breach.`,
    },
  };
}
