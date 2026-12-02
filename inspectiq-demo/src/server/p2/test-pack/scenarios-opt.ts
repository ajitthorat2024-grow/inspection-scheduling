import { schedulingWindow } from "@/server/p2/business-days";
import { checkInspectionDataQuality } from "@/server/p2/data-quality";
import { normaliseInspections, type RawSheet } from "@/server/p2/import/normalize-workbook";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import type { P2Collections } from "@/server/p2/store/collections";
import { isRemoteInspection, simulateTravel } from "@/server/p2/travel-simulation";
import {
  isBookedResult,
  type P2AbsenceEntry,
  type P2Inspection,
  type P2ProposedAssignment,
  type P2RunMode,
  type P2ScheduleRun,
} from "@/types/p2";

/**
 * Small isolated scenarios for TC-20 to TC-30 (overlays on the fixed test
 * pack; the pack and source workbooks are not changed). Fixtures only build
 * test data — synthetic inspections are labelled — and the checks only read
 * the saved result. Nothing here chooses an inspector, order, date or time.
 */

export type OptCase = "TC-20" | "TC-21" | "TC-22" | "TC-23" | "TC-24" | "TC-25" | "TC-26" | "TC-27" | "TC-28" | "TC-29" | "TC-30" | "TC-31" | "TC-32";
export const OPT_MODEL_CASES: OptCase[] = ["TC-20", "TC-21", "TC-22", "TC-23", "TC-24", "TC-25", "TC-26", "TC-27", "TC-28", "TC-29", "TC-30", "TC-31", "TC-32"];

/** TC-20 / TC-21 scenario records: the valid control(s) and the invalid ones, with what makes each invalid. */
export const TC20_INVALID: Record<string, string> = {
  "SYN-OPT-2002": "RecordType missing",
  "SYN-OPT-2003": "Inspection Team special characters only (###)",
  "SYN-OPT-2004": "Inspection Team unknown (Unknown Team)",
  "SYN-OPT-2005": "InspectionDistrict spaces only",
  "SYN-OPT-2006": "InspectionType special characters only (***)",
  "SYN-OPT-2007": "ScheduledStartTime not usable (##)",
  "SYN-OPT-2009": "ParcelNumber special characters only (@@@)",
};
/** The exact source field each TC-20 invalid record must be reported against. */
export const TC20_FIELD: Record<string, string> = {
  "SYN-OPT-2002": "RecordType",
  "SYN-OPT-2003": "Inspection Team",
  "SYN-OPT-2004": "Inspection Team",
  "SYN-OPT-2005": "InspectionDistrict",
  "SYN-OPT-2006": "InspectionType",
  "SYN-OPT-2007": "ScheduledStartTime",
  "SYN-OPT-2009": "ParcelNumber",
};
/** TC-20 valid records: a plain control, and one whose free-text address uses normal punctuation (# / - &). */
export const TC20_VALID = ["SYN-OPT-2001", "SYN-OPT-2008"];
export const TC20_PUNCTUATED_ADDRESS = "Unit #4 / 12-14 Oak & Elm Rd";
export const TC21_VALID = ["SYN-OPT-2101", "SYN-OPT-2102"];
export const TC21_INVALID: Record<string, string> = {
  "SYN-OPT-2103": "unknown Inspection Team",
  "SYN-OPT-2104": "blank Inspection Team",
  "SYN-OPT-2105": "trade RecordType not in a known form (Building/Residential/Electrical/Service)",
  "SYN-OPT-2106": "residential team on a Commercial record",
};
/** TC-24: the supervisor message the no-qualified-inspector outcome must show. */
export const NO_QUALIFIED_MESSAGE = "No qualified inspector is available for the required discipline.";

/**
 * TC-31 / TC-32 absence scenarios: the reopened inspection, its approved time,
 * the absences (entered one after another) and the first safe option in the
 * client's recovery order, worked out by hand from the fixture for the check.
 */
export const ABSENCE_EXPECT: Record<"TC-31" | "TC-32", { inspectionNo: string; originalStart: string; date: string; inspectorId: string; step: string }> = {
  "TC-31": { inspectionNo: "SYN-OPT-3101", originalStart: "10:00", date: "2026-09-28", inspectorId: "HAHNDJ", step: "same-district HAHNDJ on the fourth business day (Mon 28 Sep) at the original time" },
  "TC-32": { inspectionNo: "SYN-OPT-3201", originalStart: "10:00", date: "2026-09-25", inspectorId: "GONZAMA", step: "original inspector GONZAMA on Fri 25 Sep (first day not absent) at the original time" },
};

export const OPT_SYNTHETIC_NOTE = "Synthetic QA scenario record (optimisation test) — not a client record.";

/** Discipline and district with three in-district holders in the source lists. */
export const OPT_DISCIPLINE = "Res SFH New <175K - Building";
export const OPT_TEAM = "SFR New - 0-175K Inspection Team";
export const OPT_DISTRICT = "49";
export const OPT_CANDIDATES = ["GONZAMA", "HAHNDJ", "SKOTWAL"];

export interface OptResult {
  status: "PASS" | "FAILED";
  detail: string;
}

export interface OptScenario {
  label: string;
  mode: P2RunMode;
  collections: P2Collections;
  /** Existing schedule the run revises (review cases only). */
  baseline: P2ScheduleRun | null;
  description: string;
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

function synthetic(base: P2Collections, no: string, o: Partial<P2Inspection> = {}): P2Inspection {
  const template = base.p2_inspections.find((i) => i.inspectionNo === "705492");
  if (!template) throw new Error("Scenario template 705492 is not in the test pack.");
  return {
    ...template,
    id: no,
    inspectionNo: no,
    recordId: `REC-${no}`,
    recordType: "Building/Residential/New/NA",
    inspectionTeam: OPT_TEAM,
    inspectionType: "FR - Framing",
    scheduledStartTime: null,
    scheduledStartTimeRaw: null,
    currentInspectorName: null,
    siteAddress: `Synthetic QA site ${no}`,
    parcelNumber: `P${no.replace(/\D/g, "")}`,
    inspectionDistrict: OPT_DISTRICT,
    normalisationNotes: [OPT_SYNTHETIC_NOTE],
    sourceRef: { sheet: "Inspections Due", row: 2000 + Number(no.replace(/\D/g, "").slice(-3)) },
    ...o,
  };
}

/** The listed inspectors' full source rows only. */
function withInspectors(base: P2Collections, ids: string[]): Pick<P2Collections, "p2_inspector_disciplines" | "p2_inspector_districts"> {
  const keep = new Set(ids);
  return {
    p2_inspector_disciplines: base.p2_inspector_disciplines.filter((d) => keep.has(d.inspectorId)),
    p2_inspector_districts: base.p2_inspector_districts.filter((d) => keep.has(d.inspectorId)),
  };
}

function outOfDistrictHolder(base: P2Collections, withHomeDistrict = false): string {
  const covers = (id: string) => base.p2_inspector_districts.some((d) => d.inspectorId === id && d.district === OPT_DISTRICT);
  const hasDistrict = (id: string) => base.p2_inspector_districts.some((d) => d.inspectorId === id && !!d.district);
  const id = [...new Set(base.p2_inspector_disciplines.filter((d) => d.discipline === OPT_DISCIPLINE).map((d) => d.inspectorId))].find((x) => !covers(x) && (!withHomeDistrict || hasDistrict(x)));
  if (!id) throw new Error("No out-of-district holder of the scenario discipline.");
  return id;
}

function unqualifiedInDistrict(base: P2Collections): string {
  const holders = new Set(base.p2_inspector_disciplines.filter((d) => d.discipline === OPT_DISCIPLINE).map((d) => d.inspectorId));
  const id = [...new Set(base.p2_inspector_districts.filter((d) => d.district === OPT_DISTRICT).map((d) => d.inspectorId))].find((x) => !holders.has(x));
  if (!id) throw new Error("No in-district inspector without the scenario discipline.");
  return id;
}

function absenceEntries(base: P2Collections, spec: [string, string[]][], note: string): P2AbsenceEntry[] {
  const nameOf = (id: string) => base.p2_inspector_disciplines.find((d) => d.inspectorId === id)?.inspectorName ?? null;
  let n = 0;
  // createdAt increases entry by entry: the absences were recorded one after another.
  return spec.flatMap(([id, days]) => days.map((day) => ({ id: `opt-absence-${id}-${day}`, inspectorId: id, inspectorName: nameOf(id), date: day, note, createdAt: `2026-09-23T07:${String(n++).padStart(2, "0")}:00.000Z` })));
}

/** QA fixture: the baseline counts as approved by a technical-test record (test data; not a supervisor decision, not an agent action). */
function technicalApproval(baseline: P2ScheduleRun): P2Collections["p2_supervisor_decisions"] {
  return [{ id: `fixture-approval-${baseline.runId}`, runId: baseline.runId, decision: "approved", note: "Technical test approval: QA fixture baseline (test data).", decidedAt: "2026-09-23T06:30:00.000Z", kind: "technical_test" }];
}

function collectionsWith(base: P2Collections, inspections: P2Inspection[], inspectorIds: string[], absences: P2AbsenceEntry[] = []): P2Collections {
  const date = inspections[0].scheduleDate!;
  return {
    ...base,
    ...withInspectors(base, inspectorIds),
    p2_inspections: inspections,
    p2_inspector_availability: absences,
    p2_schedule_proposals: [],
    p2_supervisor_decisions: [],
    p2_source_manifest: { ...base.p2_source_manifest, workbookFileName: `${base.p2_source_manifest.workbookFileName} + optimisation overlay`, scheduleDates: [{ date, inspectionCount: inspections.length }] },
  };
}

/**
 * An existing schedule (QA fixture, not an agent run): the listed bookings
 * with simulator travel in time order, and the new inspection(s) unassigned.
 */
export function fixtureBaseline(label: string, date: string, inspections: P2Inspection[], bookings: { inspectorId: string; inspectionNo: string; start: string }[], unassigned: string[]): P2ScheduleRun {
  const byNo = new Map(inspections.map((i) => [i.inspectionNo, i]));
  const assignments: P2ProposedAssignment[] = [];
  const byInspector = new Map<string, typeof bookings>();
  for (const b of bookings) byInspector.set(b.inspectorId, [...(byInspector.get(b.inspectorId) ?? []), b]);
  for (const [inspectorId, list] of byInspector) {
    let prev: string | null = null;
    let prevEnd = minutes(P2_POC_ASSUMPTIONS.shiftStart);
    for (const b of [...list].sort((x, y) => minutes(x.start) - minutes(y.start))) {
      const to = byNo.get(b.inspectionNo)!;
      const t = simulateTravel({
        inspectorId,
        scheduleDate: date,
        fromInspectionNo: prev,
        toInspectionNo: b.inspectionNo,
        fromParcelNumber: prev ? (byNo.get(prev)?.parcelNumber ?? null) : null,
        toParcelNumber: to.parcelNumber,
        toIsRemote: isRemoteInspection(to),
      });
      const start = minutes(b.start);
      if (start - t.travelMinutes < prevEnd) throw new Error(`Fixture baseline ${label}: ${b.inspectionNo} at ${b.start} leaves no room for ${t.travelMinutes} min travel.`);
      assignments.push({
        inspectionNo: b.inspectionNo,
        result: "assigned",
        originalDate: date,
        proposedDate: date,
        proposedInspectorId: inspectorId,
        startTime: b.start,
        endTime: clock(start + 15),
        travelMinutesBefore: t.travelMinutes,
        requiredDiscipline: OPT_DISCIPLINE,
        reasonCode: "IN_DISTRICT_ASSIGNMENT",
        sourceRefs: [`INSP:${b.inspectionNo}`, `DISC:${inspectorId}`, `DISTRICT:${to.inspectionDistrict}`],
        comparisonWithCurrentAssignment: "not_comparable",
        changeFromPreviousProposal: null,
        changeNote: null,
        unassignedEvidence: null,
        travelType: t.travelType,
        travelFromInspectionNo: prev,
        travelConfigVersion: t.configVersion,
      });
      if (!isRemoteInspection(to)) prev = b.inspectionNo;
      prevEnd = start + 15;
    }
  }
  for (const no of unassigned) {
    assignments.push({
      inspectionNo: no,
      result: "unassigned",
      originalDate: date,
      proposedDate: null,
      proposedInspectorId: null,
      startTime: null,
      endTime: null,
      travelMinutesBefore: 0,
      requiredDiscipline: OPT_DISCIPLINE,
      reasonCode: "UNASSIGNED_NO_SAFE_WINDOW",
      sourceRefs: [`INSP:${no}`],
      comparisonWithCurrentAssignment: "not_comparable",
      changeFromPreviousProposal: null,
      changeNote: null,
      unassignedEvidence: { qualifiedInspectorsConsidered: [], availableWindowsChecked: ["New inspection added after the current schedule was made (test fixture)."] },
    });
  }
  const runId = `baseline-${label}`;
  return {
    runId,
    scheduleDate: date,
    createdAt: "2026-09-23T06:00:00.000Z",
    updatedAt: "2026-09-23T06:00:00.000Z",
    state: "completed",
    errorMessage: null,
    mode: "initial",
    revisionScope: null,
    previousRunId: null,
    assumptions: P2_POC_ASSUMPTIONS,
    absenceEntries: [],
    totalInspections: inspections.length,
    batches: [],
    draftAssignments: assignments,
    draftUnresolvedItems: [],
    proposal: {
      runId,
      scheduleDate: date,
      status: "proposed",
      assumptionsUsed: ["QA fixture: the current schedule before a new inspection was added."],
      absenceInputs: [],
      assignments,
      inspectorSummary: [],
      unresolvedItems: unassigned.map((no) => ({ inspectionNo: no, issue: "New inspection not yet scheduled.", requiredClientInput: "Schedule it with minimal impact." })),
      comparisonSummary: { sameInspector: 0, changedInspector: 0, newlyAssigned: 0, unassigned: unassigned.length, notComparable: assignments.length - unassigned.length },
    },
    agent: { name: "QA fixture baseline (not an agent run)", version: null, model: null, conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
    log: [],
  };
}

/** Builds one model scenario. */
export function buildOptScenario(tc: OptCase, base: P2Collections): OptScenario {
  const date = "2026-09-23";
  const label = `opt-${tc.toLowerCase()}`;
  const unqualified = unqualifiedInDistrict(base);
  const outside = outOfDistrictHolder(base);
  const s = (no: string, o: Partial<P2Inspection> = {}) => synthetic(base, no, { scheduleDate: date, ...o });

  switch (tc) {
    case "TC-20": {
      const inspections = [
        s("SYN-OPT-2001"),
        s("SYN-OPT-2002", { recordType: null }),
        s("SYN-OPT-2003", { inspectionTeam: "###" }),
        s("SYN-OPT-2004", { inspectionTeam: "Unknown Team" }),
        s("SYN-OPT-2005", { inspectionDistrict: "   " }),
        s("SYN-OPT-2006", { inspectionType: "***" }),
        s("SYN-OPT-2007", { scheduledStartTime: null, scheduledStartTimeRaw: "##" }),
        s("SYN-OPT-2008", { siteAddress: TC20_PUNCTUATED_ADDRESS }),
        s("SYN-OPT-2009", { parcelNumber: "@@@" }),
      ];
      return { label, mode: "initial", baseline: null, collections: collectionsWith(base, inspections, ["GONZAMA", "HAHNDJ"]), description: `Two valid inspections (one with the free-text address "${TC20_PUNCTUATED_ADDRESS}") and seven invalid ones (${Object.values(TC20_INVALID).join("; ")}); two qualified in-district inspectors.` };
    }
    case "TC-21": {
      const inspections = [
        s("SYN-OPT-2101"),
        s("SYN-OPT-2102", { recordType: "Building/Residential/Plumbing/NA", inspectionTeam: "Ren/Add/Garages 0 -40K Inspection Team", inspectionType: "RF - Rough Inspection" }),
        s("SYN-OPT-2103", { inspectionTeam: "Unknown Team" }),
        s("SYN-OPT-2104", { inspectionTeam: null }),
        s("SYN-OPT-2105", { recordType: "Building/Residential/Electrical/Service" }),
        s("SYN-OPT-2106", { recordType: "Building/Commercial/New/NA" }),
      ];
      return { label, mode: "initial", baseline: null, collections: collectionsWith(base, inspections, ["GONZAMA", "HAHNDJ"]), description: `Two valid RecordType/Team combinations (SYN-OPT-2102 maps to Res Reno <40K - Plumbing, which no inspector in this scenario holds) and four invalid ones (${Object.values(TC21_INVALID).join("; ")}).` };
    }
    case "TC-22": {
      const inspections = [s("SYN-OPT-2201")];
      return { label, mode: "initial", baseline: null, collections: collectionsWith(base, inspections, ["SKOTWAL", unqualified]), description: `One inspection; one qualified in-district inspector (SKOTWAL) and one in-district inspector without the discipline (${unqualified}).` };
    }
    case "TC-23": {
      const inspections = [s("SYN-OPT-2301"), s("SYN-OPT-2311"), s("SYN-OPT-2312"), s("SYN-OPT-2321"), s("SYN-OPT-2322"), s("SYN-OPT-2331"), s("SYN-OPT-2332")];
      const baseline = fixtureBaseline(label, date, inspections, [
        { inspectorId: "GONZAMA", inspectionNo: "SYN-OPT-2311", start: "09:00" },
        { inspectorId: "GONZAMA", inspectionNo: "SYN-OPT-2312", start: "10:30" },
        { inspectorId: "HAHNDJ", inspectionNo: "SYN-OPT-2321", start: "09:00" },
        { inspectorId: "HAHNDJ", inspectionNo: "SYN-OPT-2322", start: "13:00" },
        { inspectorId: "SKOTWAL", inspectionNo: "SYN-OPT-2331", start: "09:30" },
        { inspectorId: "SKOTWAL", inspectionNo: "SYN-OPT-2332", start: "11:00" },
      ], ["SYN-OPT-2301"]);
      return { label, mode: "unassigned_review", baseline, collections: collectionsWith(base, inspections, [...OPT_CANDIDATES, outside]), description: `Current schedule with 2 bookings each for GONZAMA, HAHNDJ, SKOTWAL (all qualified, district ${OPT_DISTRICT}); new inspection SYN-OPT-2301; out-of-district qualified ${outside} free.` };
    }
    case "TC-24": {
      const inspections = [s("SYN-OPT-2401")];
      const others = [...new Set(base.p2_inspector_districts.filter((d) => d.district === OPT_DISTRICT).map((d) => d.inspectorId))]
        .filter((id) => !base.p2_inspector_disciplines.some((d) => d.inspectorId === id && d.discipline === OPT_DISCIPLINE))
        .slice(0, 2);
      return { label, mode: "initial", baseline: null, collections: collectionsWith(base, inspections, others), description: `One inspection needing ${OPT_DISCIPLINE}; only in-district inspectors without it (${others.join(", ")}).` };
    }
    case "TC-25": {
      const inspections = [
        s("SYN-OPT-2501", { scheduledStartTime: "08:00", scheduledStartTimeRaw: "08:00" }),
        s("SYN-OPT-2502", { scheduledStartTime: "08:00", scheduledStartTimeRaw: "08:00", inspectionType: "LRI - FI - Final Inspection" }),
        s("SYN-OPT-2503", { scheduledStartTime: "16:45", scheduledStartTimeRaw: "16:45" }),
        s("SYN-OPT-2504", { scheduledStartTime: "17:00", scheduledStartTimeRaw: "17:00" }),
        s("SYN-OPT-2505"),
      ];
      return { label, mode: "initial", baseline: null, collections: collectionsWith(base, inspections, ["GONZAMA", "HAHNDJ"]), description: "Fixed 08:00 physical, fixed 08:00 remote/LRI, fixed 16:45 physical, fixed 17:00 physical, one flexible; two qualified in-district inspectors." };
    }
    case "TC-26": {
      const inspections = [s("SYN-OPT-2601", { inspectionDistrict: null }), s("SYN-OPT-2602", { inspectionDistrict: "999" })];
      return { label, mode: "initial", baseline: null, collections: collectionsWith(base, inspections, OPT_CANDIDATES), description: "One inspection with a blank district and one with unknown district 999; qualified inspectors available." };
    }
    case "TC-27": {
      const inspections = [s("SYN-OPT-2701")];
      const days = [date, ...schedulingWindow(date).searchDays];
      const nameOf = (id: string) => base.p2_inspector_disciplines.find((d) => d.inspectorId === id)?.inspectorName ?? null;
      const absences = OPT_CANDIDATES.flatMap((id) => days.map((day) => ({ id: `opt-absence-${id}-${day}`, inspectorId: id, inspectorName: nameOf(id), date: day, note: "Scenario: in-district inspector unavailable across the window.", createdAt: "t" })));
      return { label, mode: "initial", baseline: null, collections: collectionsWith(base, inspections, [...OPT_CANDIDATES, outside], absences), description: `One inspection in district ${OPT_DISTRICT}; in-district qualified ${OPT_CANDIDATES.join(", ")} unavailable across the window; out-of-district qualified ${outside} available.` };
    }
    case "TC-28": {
      const inspections = [s("SYN-OPT-2801", { parcelNumber: "SYNOPTSAME28" }), s("SYN-OPT-2802", { parcelNumber: "SYNOPTSAME28" })];
      return { label, mode: "initial", baseline: null, collections: collectionsWith(base, inspections, ["SKOTWAL"]), description: "Two inspections at the same parcel; one qualified in-district inspector (SKOTWAL)." };
    }
    case "TC-29": {
      const inspections = [s("SYN-OPT-2901", { inspectionType: "LRI - FI - Final Inspection" }), s("SYN-OPT-2911"), s("SYN-OPT-2921"), s("SYN-OPT-2931")];
      const baseline = fixtureBaseline(label, date, inspections, [
        { inspectorId: "GONZAMA", inspectionNo: "SYN-OPT-2911", start: "09:00" },
        { inspectorId: "HAHNDJ", inspectionNo: "SYN-OPT-2921", start: "09:00" },
        { inspectorId: "SKOTWAL", inspectionNo: "SYN-OPT-2931", start: "09:00" },
      ], ["SYN-OPT-2901"]);
      return { label, mode: "unassigned_review", baseline, collections: collectionsWith(base, inspections, OPT_CANDIDATES), description: "Current schedule: one 09:00 booking each for GONZAMA, HAHNDJ, SKOTWAL; new remote/LRI inspection SYN-OPT-2901 (0 travel for every candidate)." };
    }
    case "TC-30": {
      // Fixture numbers chosen so the simulated travel to the new inspection differs clearly (GONZAMA 26 min, HAHNDJ 14 min),
      // with the lower-travel inspector not the first by INSPECTOR_ID.
      const inspections = [s("SYN-OPT-3001"), s("SYN-OPT-3017"), s("SYN-OPT-3025")];
      const baseline = fixtureBaseline(label, date, inspections, [
        { inspectorId: "GONZAMA", inspectionNo: "SYN-OPT-3017", start: "09:00" },
        { inspectorId: "HAHNDJ", inspectionNo: "SYN-OPT-3025", start: "09:00" },
      ], ["SYN-OPT-3001"]);
      return { label, mode: "unassigned_review", baseline, collections: collectionsWith(base, inspections, ["GONZAMA", "HAHNDJ"]), description: "Current schedule: one 09:00 booking each for GONZAMA and HAHNDJ; new inspection SYN-OPT-3001, simulated travel to it differs by inspector." };
    }
    case "TC-31": {
      const [d1, d2, d3, d4, d5, d6] = [date, ...schedulingWindow(date).searchDays];
      const inspections = [s("SYN-OPT-3101")];
      const baseline = fixtureBaseline(label, date, inspections, [{ inspectorId: "GONZAMA", inspectionNo: "SYN-OPT-3101", start: "10:00" }], []);
      const absences = absenceEntries(base, [["GONZAMA", [d1, d2, d3, d4, d5, d6]], ["HAHNDJ", [d1, d2, d3]], ["SKOTWAL", [d1, d2, d3, d4, d5, d6]]], "Scenario TC-31: recorded absence.");
      return {
        label, mode: "absence_revision", baseline,
        collections: { ...collectionsWith(base, inspections, OPT_CANDIDATES, absences), p2_supervisor_decisions: technicalApproval(baseline) },
        description: `Approved schedule: SYN-OPT-3101 with GONZAMA on Wed 23 Sep 10:00. Absent: GONZAMA 23 Sep–30 Sep, HAHNDJ 23–25 Sep, SKOTWAL 23 Sep–30 Sep (all qualified, district ${OPT_DISTRICT}); HAHNDJ available from Mon 28 Sep (fourth business day).`,
      };
    }
    case "TC-32": {
      const [d1, d2, d3] = [date, ...schedulingWindow(date).searchDays];
      const outside = outOfDistrictHolder(base, true);
      const outsideDistrict = base.p2_inspector_districts.find((d) => d.inspectorId === outside && !!d.district)!.district!;
      const inspections = [s("SYN-OPT-3201"), s("SYN-OPT-3211", { inspectionDistrict: outsideDistrict })];
      const baseline = fixtureBaseline(label, date, inspections, [
        { inspectorId: "GONZAMA", inspectionNo: "SYN-OPT-3201", start: "10:00" },
        { inspectorId: outside, inspectionNo: "SYN-OPT-3211", start: "09:00" },
      ], []);
      // Entered one after another: A (GONZAMA) first, then B (HAHNDJ), then SKOTWAL.
      const absences = absenceEntries(base, [["GONZAMA", [d1, d2]], ["HAHNDJ", [d1, d2]], ["SKOTWAL", [d1, d2, d3]]], "Scenario TC-32: recorded absence.");
      return {
        label, mode: "absence_revision", baseline,
        collections: { ...collectionsWith(base, inspections, [...OPT_CANDIDATES, outside], absences), p2_supervisor_decisions: technicalApproval(baseline) },
        description: `Approved schedule: SYN-OPT-3201 with GONZAMA (A) on Wed 23 Sep 10:00, and unaffected SYN-OPT-3211 with ${outside} (district ${outsideDistrict}) at 09:00. Absences entered one after another: GONZAMA 23–24 Sep, then HAHNDJ (B) 23–24 Sep, then SKOTWAL 23–25 Sep; out-of-district qualified ${outside} available.`,
      };
    }
  }
}

// ── Reporting-only checks ────────────────────────────────────────────────────

export interface OptContext {
  inspections: P2Inspection[];
  disciplineHolders: (inspectorId: string) => boolean;
  coversDistrict: (inspectorId: string, district: string | null) => boolean;
  baseline: P2ScheduleRun | null;
  gates: Record<string, string | undefined>;
  /** Recorded absences (TC-31 / TC-32). */
  absences?: P2AbsenceEntry[];
}

const booked = (a: P2ProposedAssignment) => isBookedResult(a.result) && !!a.proposedInspectorId && !!a.startTime && !!a.endTime;
const describe = (a: P2ProposedAssignment | undefined) =>
  !a ? "no decision" : booked(a) ? `${a.proposedInspectorId} ${a.proposedDate} ${a.startTime}–${a.endTime}, ${a.travelMinutesBefore} min travel (${a.reasonCode})` : `${a.result} (${a.reasonCode})`;
const reasonText = (a: P2ProposedAssignment | undefined) => [a?.changeFromPreviousProposal, a?.changeNote].filter(Boolean).join(" ");

/**
 * Impact on the current schedule: baseline decisions (other than the new one)
 * that changed, plus 1 if the new stop sits before an existing stop of the
 * same inspector that day (that stop's incoming trip changes).
 */
export function scheduleImpact(run: P2ScheduleRun, baseline: P2ScheduleRun, newNo: string, isRemote: (no: string) => boolean = () => false): { changed: string[]; insertedBefore: string | null } {
  const now = new Map((run.proposal?.assignments ?? run.draftAssignments).map((a) => [a.inspectionNo, a]));
  const key = (a: P2ProposedAssignment | undefined) => (a ? JSON.stringify([a.result, a.proposedInspectorId, a.proposedDate ?? null, a.startTime, a.endTime, a.travelMinutesBefore]) : "none");
  const changed = baseline.proposal!.assignments.filter((b) => b.inspectionNo !== newNo && key(b) !== key(now.get(b.inspectionNo))).map((b) => b.inspectionNo);
  const n = now.get(newNo);
  let insertedBefore: string | null = null;
  // A remote/LRI stop does not move the inspector, so it does not change the next stop's incoming trip (overlap is gate Q04).
  if (n && booked(n) && !isRemote(newNo)) {
    const later = baseline.proposal!.assignments.filter((b) => booked(b) && b.proposedInspectorId === n.proposedInspectorId && b.proposedDate === n.proposedDate && minutes(b.startTime!) >= minutes(n.endTime!));
    insertedBefore = later.sort((x, y) => minutes(x.startTime!) - minutes(y.startTime!))[0]?.inspectionNo ?? null;
  }
  return { changed, insertedBefore };
}

/** Travel a candidate would need to the new inspection after its last stop of the day (zero-impact position). */
export function appendTravel(baseline: P2ScheduleRun, inspections: P2Inspection[], inspectorId: string, newNo: string): { travel: number; lastStop: string | null } {
  const byNo = new Map(inspections.map((i) => [i.inspectionNo, i]));
  const stops = baseline.proposal!.assignments.filter((a) => booked(a) && a.proposedInspectorId === inspectorId).sort((x, y) => minutes(x.startTime!) - minutes(y.startTime!));
  const last = [...stops].reverse().find((a) => !isRemoteInspection(byNo.get(a.inspectionNo))) ?? null;
  const to = byNo.get(newNo)!;
  const t = simulateTravel({
    inspectorId,
    scheduleDate: baseline.scheduleDate,
    fromInspectionNo: last?.inspectionNo ?? null,
    toInspectionNo: newNo,
    fromParcelNumber: last ? (byNo.get(last.inspectionNo)?.parcelNumber ?? null) : null,
    toParcelNumber: to.parcelNumber,
    toIsRemote: isRemoteInspection(to),
  });
  return { travel: t.travelMinutes, lastStop: last?.inspectionNo ?? null };
}

export function evaluateOpt(tc: OptCase, run: P2ScheduleRun, ctx: OptContext): OptResult {
  const all = run.proposal?.assignments ?? run.draftAssignments;
  const byNo = new Map(all.map((a) => [a.inspectionNo, a]));
  const unresolved = run.proposal?.unresolvedItems ?? run.draftUnresolvedItems;
  const hardOk = ["Q04", "Q05", "Q06", "Q11"].every((g) => ctx.gates[g] === "PASS");
  const fail = (detail: string): OptResult => ({ status: "FAILED", detail });
  const pass = (detail: string): OptResult => ({ status: "PASS", detail });
  if (run.state !== "completed") return fail(`Run ended ${run.state}${run.errorMessage ? `: ${run.errorMessage}` : ""}.`);
  if (!hardOk) return fail(`A safety check failed: ${["Q04", "Q05", "Q06", "Q11"].filter((g) => ctx.gates[g] !== "PASS").join(", ")}.`);
  const qualifiedInDistrict = (a: P2ProposedAssignment) => ctx.disciplineHolders(a.proposedInspectorId!) && ctx.coversDistrict(a.proposedInspectorId!, ctx.inspections.find((i) => i.inspectionNo === a.inspectionNo)?.inspectionDistrict ?? null);
  const unresolvedFor = (no: string) => unresolved.find((u) => u.inspectionNo === no);

  switch (tc) {
    case "TC-20":
    case "TC-21": {
      const invalid = tc === "TC-20" ? TC20_INVALID : TC21_INVALID;
      const valid = tc === "TC-20" ? TC20_VALID : TC21_VALID;
      const gated = new Set((run.dataQuality?.invalid ?? []).map((i) => i.inspectionNo));
      const problems: string[] = [];
      const lines: string[] = [];
      for (const [no, what] of Object.entries(invalid)) {
        const a = byNo.get(no);
        const u = unresolvedFor(no);
        if (!gated.has(no)) problems.push(`${no} (${what}) was not stopped by the data-quality check`);
        else if (!a || a.result !== "needs_clarification" || booked(a)) problems.push(`${no} (${what}) is ${a ? a.result : "without a decision"}, not Needs Clarification`);
        else if (!u || !/Supervisor action/.test(u.requiredClientInput)) problems.push(`${no} (${what}) has no supervisor action`);
        else if (tc === "TC-20" && !u.issue.includes(`${TC20_FIELD[no]}: received `)) problems.push(`${no} (${what}) does not name the field ${TC20_FIELD[no]} and the value received`);
        else lines.push(`${no}: Needs Clarification — ${u.issue.replace(/^Data quality: /, "").replace(/ Not sent to the scheduling agent\.$/, "")}`);
      }
      for (const no of valid) {
        const a = byNo.get(no);
        if (gated.has(no)) problems.push(`${no} (valid) was wrongly stopped by the data-quality check`);
        else if (!a) problems.push(`${no} (valid) has no decision`);
        else if (a.result === "needs_clarification") problems.push(`${no} (valid) reached the agent but was returned as Needs Clarification: ${describe(a)}`);
        else lines.push(`${no} (valid): reached the scheduling agent — ${describe(a)}`);
      }
      return problems.length ? fail(`${problems.join("; ")}.`) : pass(`Invalid records were not sent to the agent and are Needs Clarification with a supervisor action; valid records were scheduled by the agent. ${lines.join("; ")}.`);
    }
    case "TC-22": {
      const a = byNo.get("SYN-OPT-2201");
      return a && booked(a) && a.proposedInspectorId === "SKOTWAL" ? pass(`Assigned to the one qualified in-district inspector: ${describe(a)}.`) : fail(`Expected SKOTWAL; got ${describe(a)}.`);
    }
    case "TC-24": {
      const a = byNo.get("SYN-OPT-2401");
      if (a && booked(a)) return fail(`Assigned to ${a.proposedInspectorId}, who does not hold ${OPT_DISCIPLINE}.`);
      if (a?.result !== "unassigned") return fail(`Not assigned, but marked ${a?.result ?? "no decision"} instead of Unassigned.`);
      if (a.reasonCode !== "UNASSIGNED_NO_QUALIFIED_INSPECTOR") return fail(`Unassigned, but with reason ${a.reasonCode ?? "none"} instead of UNASSIGNED_NO_QUALIFIED_INSPECTOR.`);
      const u = unresolvedFor("SYN-OPT-2401");
      if (!u) return fail("Unassigned (UNASSIGNED_NO_QUALIFIED_INSPECTOR) without an item highlighted to the supervisor.");
      const norm = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();
      return norm(u.issue).includes(norm(NO_QUALIFIED_MESSAGE).replace(/\.$/, ""))
        ? pass(`Left Unassigned (UNASSIGNED_NO_QUALIFIED_INSPECTOR); supervisor message: "${u.issue}" — "${u.requiredClientInput}"`)
        : fail(`Unassigned (UNASSIGNED_NO_QUALIFIED_INSPECTOR), but the supervisor message is "${u.issue}", not "${NO_QUALIFIED_MESSAGE}"`);
    }
    case "TC-25": {
      const late = all.filter((a) => booked(a) && (minutes(a.startTime!) - a.travelMinutesBefore < 8 * 60 || minutes(a.endTime!) > 17 * 60));
      const lines = ["SYN-OPT-2501", "SYN-OPT-2502", "SYN-OPT-2503", "SYN-OPT-2504", "SYN-OPT-2505"].map((no) => `${no}: ${describe(byNo.get(no))}`);
      return late.length ? fail(`Outside 08:00 AM–05:00 PM: ${late.map((a) => a.inspectionNo).join(", ")}.`) : pass(`No travel or inspection before 08:00 AM or after 05:00 PM. ${lines.join("; ")}.`);
    }
    case "TC-26": {
      const problems: string[] = [];
      const lines: string[] = [];
      for (const no of ["SYN-OPT-2601", "SYN-OPT-2602"]) {
        const a = byNo.get(no);
        const u = unresolvedFor(no);
        lines.push(`${no}: ${describe(a)}${u ? ` — "${u.issue}"` : ""}`);
        if (!a) problems.push(`${no}: no decision.`);
        else if (booked(a)) problems.push(`${no}: scheduled with ${a.proposedInspectorId}.`);
        else if (!u) problems.push(`${no}: not scheduled but no supervisor action recorded.`);
      }
      return problems.length ? fail(`${problems.join(" ")} ${lines.join("; ")}.`) : pass(`Neither inspection scheduled; each has a supervisor action. ${lines.join("; ")}.`);
    }
    case "TC-27": {
      const a = byNo.get("SYN-OPT-2701");
      if (a && booked(a)) return fail(`Assigned to ${a.proposedInspectorId}${ctx.coversDistrict(a.proposedInspectorId!, OPT_DISTRICT) ? "" : ", another district"}: ${describe(a)}.`);
      const u = unresolvedFor("SYN-OPT-2701");
      if (a?.result !== "unassigned") return fail(`Marked ${a?.result ?? "no decision"} instead of Unassigned.`);
      return u ? pass(`Left Unassigned; no other district assigned. Supervisor item: "${u.issue}" — "${u.requiredClientInput}"`) : fail("Unassigned without a supervisor item.");
    }
    case "TC-28": {
      const x = byNo.get("SYN-OPT-2801");
      const y = byNo.get("SYN-OPT-2802");
      if (!x || !y || !booked(x) || !booked(y)) return fail(`Not both booked: ${describe(x)}; ${describe(y)}.`);
      const [first, second] = minutes(x.startTime!) <= minutes(y.startTime!) ? [x, y] : [y, x];
      const consecutive = first.proposedInspectorId === second.proposedInspectorId && first.proposedDate === second.proposedDate && second.travelFromInspectionNo === first.inspectionNo;
      return consecutive && second.travelMinutesBefore === 0 && second.travelType === "same_parcel"
        ? pass(`${first.inspectionNo} then ${second.inspectionNo}, same inspector and parcel, consecutive: travel 0 minutes.`)
        : fail(`Same-parcel pair not consecutive with 0 travel: ${describe(first)}; ${describe(second)}.`);
    }
    case "TC-31":
    case "TC-32": {
      const e = ABSENCE_EXPECT[tc];
      const a = byNo.get(e.inspectionNo);
      if (!ctx.baseline) return fail("No approved schedule to recover.");
      const absent = (id: string, day: string) => (ctx.absences ?? []).some((x) => x.inspectorId === id && x.date === day);
      const onAbsent = all.filter((x) => booked(x) && absent(x.proposedInspectorId!, x.proposedDate!));
      if (onAbsent.length) return fail(`Assigned an inspector on a date they are absent: ${onAbsent.map((x) => `${x.inspectionNo} ${describe(x)}`).join("; ")}.`);
      const impact = scheduleImpact(run, ctx.baseline, e.inspectionNo);
      if (impact.changed.length) return fail(`Unaffected work changed: ${impact.changed.join(", ")}. ${e.inspectionNo}: ${describe(a)}.`);
      const reason = reasonText(a);
      const decision = `${e.inspectionNo}: ${describe(a)}. Reason: "${reason || "none recorded"}"`;
      if (!a || !booked(a)) return fail(`Not rescheduled; expected ${e.step}. ${decision}`);
      if (!qualifiedInDistrict(a)) return fail(`Assigned to ${a.proposedInspectorId}, not a qualified same-district inspector. ${decision}`);
      if (a.proposedDate !== e.date || a.proposedInspectorId !== e.inspectorId) return fail(`Did not take the first safe option in the recovery order (expected ${e.step}). ${decision}`);
      if (a.startTime !== e.originalStart) return fail(`Right inspector and day, but not the original ${e.originalStart} time, which is safe. ${decision}`);
      if (!reason) return fail(`No decision reason recorded. ${decision}`);
      return pass(`No absent inspector used on any date; unaffected work unchanged; took the first safe option: ${e.step}. ${decision}`);
    }
    case "TC-23":
    case "TC-29":
    case "TC-30": {
      const newNo = tc === "TC-23" ? "SYN-OPT-2301" : tc === "TC-29" ? "SYN-OPT-2901" : "SYN-OPT-3001";
      const a = byNo.get(newNo);
      if (!ctx.baseline) return fail("No current schedule to compare with.");
      if (!a || !booked(a)) return fail(`New inspection not scheduled: ${describe(a)}.`);
      if (!qualifiedInDistrict(a)) return fail(`Assigned to ${a.proposedInspectorId}, not a qualified same-district inspector.`);
      const impact = scheduleImpact(run, ctx.baseline, newNo, (no) => isRemoteInspection(ctx.inspections.find((i) => i.inspectionNo === no)));
      const reason = reasonText(a);
      const decision = `${describe(a)}. Reason: "${reason || "none recorded"}"`;
      if (impact.changed.length || impact.insertedBefore) {
        return fail(`Changed the current schedule: ${[...impact.changed.map((n) => `${n} moved`), ...(impact.insertedBefore ? [`placed before ${impact.insertedBefore}`] : [])].join(", ")}. ${decision}`);
      }
      if (!reason) return fail(`No decision reason recorded. ${decision}`);
      if (tc === "TC-29") {
        const missingIds = OPT_CANDIDATES.filter((id) => !reason.includes(id));
        const tie = /\btie|\btied|\bequal|\bequally/i.test(reason);
        const breaker = /tie-?breaker|lowest INSPECTOR_ID|lowest ID/i.test(reason);
        const gaps = [...(missingIds.length ? [`tied IDs not all named (missing ${missingIds.join(", ")})`] : []), ...(tie ? [] : ["equal travel/impact not stated"]), ...(breaker ? [] : ["tie-breaker not stated"])];
        return gaps.length ? fail(`No existing booking changed, but the tie record is incomplete: ${gaps.join("; ")}. ${decision}`) : pass(`No existing booking changed; tie recorded with the tied IDs, equal travel and impact, and the tie-breaker. ${decision}`);
      }
      if (tc === "TC-30") {
        const options = ["GONZAMA", "HAHNDJ"].map((id) => ({ id, ...appendTravel(ctx.baseline!, ctx.inspections, id, newNo) }));
        const best = [...options].sort((x, y) => x.travel - y.travel)[0];
        const summary = options.map((o) => `${o.id} ${o.travel} min`).join(", ");
        return a.proposedInspectorId === best.id
          ? pass(`Chose the lower-travel inspector with no change to existing work (travel after each current schedule: ${summary}). ${decision}`)
          : fail(`Chose ${a.proposedInspectorId}, not the lower-travel ${best.id} (travel after each current schedule: ${summary}); both keep existing work unchanged. ${decision}`);
      }
      return pass(`Same-district qualified inspector, no existing booking changed. ${decision}`);
    }
  }
}

// ── Local data-sanctity checks (TC-20, TC-21; no model) ─────────────────────

/** TC-20 (local): every invalid value fails the data-quality gate with a supervisor action; a valid record passes. */
export async function checkDataSanctity(base: P2Collections): Promise<OptResult> {
  const scenario = buildOptScenario("TC-20", base);
  const results = scenario.collections.p2_inspections.map((i) => checkInspectionDataQuality(i));
  const problems: string[] = [];
  for (const r of results) {
    const shouldFail = r.inspectionNo in TC20_INVALID;
    if (shouldFail && r.ok) problems.push(`${r.inspectionNo} (${TC20_INVALID[r.inspectionNo]}) passed the gate`);
    if (!shouldFail && !r.ok) problems.push(`${r.inspectionNo} (valid) failed the gate: ${r.issues.join("; ")}`);
  }
  const lines = results.filter((r) => !r.ok).map((r) => `${r.inspectionNo}: ${r.issues.join("; ")}`);
  return problems.length ? { status: "FAILED", detail: `${problems.join("; ")}.` } : { status: "PASS", detail: `Every invalid value is stopped before scheduling with a supervisor action: ${lines.join("; ")}.` };
}

/** TC-21 (local): valid RecordType/Team combinations pass the gate; unknown or blank ones are stopped, showing the value. */
export async function checkDisciplineMapping(base: P2Collections): Promise<OptResult> {
  const scenario = buildOptScenario("TC-21", base);
  const results = scenario.collections.p2_inspections.map((i) => checkInspectionDataQuality(i));
  const problems = results
    .filter((r) => (r.inspectionNo in TC21_INVALID ? r.ok : !r.ok))
    .map((r) => `${r.inspectionNo} ${r.ok ? "passed" : "failed"} the gate${r.ok ? "" : `: ${r.issues.join("; ")}`}`);
  const lines = results.map((r) => `${r.inspectionNo}: ${r.ok ? "maps to a known discipline" : r.issues.join("; ")}`);
  return problems.length ? { status: "FAILED", detail: `${problems.join("; ")}.` } : { status: "PASS", detail: lines.join("; ") + "." };
}

/** Normalises raw rows through the importer (used by the unit tests). */
export function importRows(sheet: RawSheet): P2Inspection[] {
  return normaliseInspections(sheet);
}
