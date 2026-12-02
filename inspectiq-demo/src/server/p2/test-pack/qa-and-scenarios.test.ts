/** @jest-environment node */
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2_TRAVEL_SIMULATION } from "@/server/p2/travel-simulation";
import type { P2Collections } from "@/server/p2/store/collections";
import { buildReferenceFile, compareWithReference, NOT_COMPARABLE_DISCIPLINE, referenceDiscipline } from "@/server/p2/test-pack/qa-reference";
import { evaluateToolReadGate, INITIAL_SCOPE_OBSERVATION, WHOLE_DAY_BASELINE_READ } from "@/server/p2/test-pack/quality-gates";
import type { ComparableDecision } from "@/server/p2/test-pack/results";
import { buildF01Collections, evaluateF01, F01_REAL_INSPECTIONS, F01_SYNTHETIC_COUNT, maxStopsAfterFixed, SYNTHETIC_NOTE } from "@/server/p2/test-pack/scenario-f01";
import { buildDistrictCollections, evaluateDistrict } from "@/server/p2/test-pack/scenario-district";
import { ABSENCE_EXPECT, appendTravel, buildOptScenario, evaluateOpt, OPT_MODEL_CASES, OPT_SYNTHETIC_NOTE, TC20_FIELD, TC20_INVALID, type OptCase } from "@/server/p2/test-pack/scenarios-opt";
import { checkInspectionDataQuality } from "@/server/p2/data-quality";
import { checkQaReferenceIsolation } from "@/server/p2/test-pack/validate";
import type { P2Inspection, P2InspectorDiscipline, P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

const WED = "2026-09-23";

function inspection(no: string, o: Partial<P2Inspection> = {}): P2Inspection {
  return {
    id: no, sourceRef: { sheet: "Inspections Due", row: 5 }, servProvCode: "MECK", recordId: `R-${no}`, recordType: "Building/Residential/New/NA",
    recordTypeAlias: "Res", inspectionTeam: "SFR- New - Townhome Inspection Team", inspectionNo: no, inspectionType: "RDP - SL - Slab", scheduleDate: WED,
    scheduleDateRaw: null, scheduledStartTime: null, scheduledStartTimeRaw: null, currentInspectorName: null, siteAddress: null, siteCity: null, siteState: null,
    siteZip: null, parcelNumber: `P${no}`, inspectionDistrict: "149", normalisationNotes: [], ...o,
  };
}

// ── QA reference disciplines ────────────────────────────────────────────────

describe("QA reference disciplines (client assignment logic, reporting only)", () => {
  const ref = (recordType: string, inspectionTeam: string | null) => referenceDiscipline({ inspectionNo: "1", recordType, inspectionTeam });

  it("follows the client's team + record-type rules", () => {
    expect(ref("Building/Residential/Alteration/NA", "Ren/Add/Garages 0 -40K Inspection Team")).toMatchObject({ expectedDiscipline: "Res Reno <40K - Building", rule: "RES-RENO-LT40K-BUILDING", note: null });
    expect(ref("Building/Residential/Plumbing/NA", "Ren/Add/Garages 0 -40K Inspection Team")).toMatchObject({ expectedDiscipline: "Res Reno <40K - Plumbing", rule: "RES-RENO-LT40K-PLUMBING" });
    expect(ref("Building/Residential/Electrical/NA", "Ren/Add/Garages 40K+ Inspection Team").expectedDiscipline).toBe("Res Reno >40K - Electrical");
    expect(ref("Building/Residential/New/NA", "SFR- New - Townhome Inspection Team").expectedDiscipline).toBe("Res New Townhome - Building");
    expect(ref("Building/Commercial/Mechanical/NA", "MMF Inspection Team").expectedDiscipline).toBe("MMF - Mechanical");
    expect(ref("Building/Residential/Fire/NA", "City Fire Inspection Team").expectedDiscipline).toBe("City Fire Inspection Team");
  });

  it("records a known exception: the script sets Building for SolarPV", () => {
    const e = ref("Building/Residential/SolarPV/NA", "Ren/Add/Garages 0 -40K Inspection Team");
    expect(e.expectedDiscipline).toBe("Res Reno <40K - Building");
    expect(e.note).toMatch(/SolarPV.*not Electrical\/Mechanical\/Plumbing, so the script sets Building/);
  });

  it("marks cases the script does not determine as ambiguous (no expected discipline)", () => {
    expect(ref("Building/Residential/Electrical/Service", "Ren/Add/Garages 0 -40K Inspection Team")).toMatchObject({ expectedDiscipline: null, rule: "UNMAPPED" });
    expect(ref("Building/Residential/New/NA", "Unknown Team")).toMatchObject({ expectedDiscipline: null, rule: "UNMAPPED" });
    expect(ref("Building/Residential/New/NA", null)).toMatchObject({ expectedDiscipline: null });
  });

  const disciplines: P2InspectorDiscipline[] = [
    { inspectorId: "AAA", inspectorName: "A", discipline: "Res New Townhome - Building", sourceRef: { sheet: "Inspector-Discipline", row: 5 } },
    { inspectorId: "BBB", inspectorName: "B", discipline: "Res New Townhome - Plumbing", sourceRef: { sheet: "Inspector-Discipline", row: 6 } },
  ];
  const decision = (no: string, requiredDiscipline: string, inspectorId: string | null): ComparableDecision => ({
    inspectionNo: no, inspectorId, inspectorName: null, date: WED, start: "09:00", end: "09:15", travelType: null, travelMinutes: 0,
    result: inspectorId ? "assigned" : "needs_clarification", reasonCode: null, requiredDiscipline,
  });

  it("compares the agent's discipline and booked inspector with the reference", () => {
    const file = buildReferenceFile([inspection("1"), inspection("2", { recordType: "Building/Residential/Plumbing/NA" })], "sha", { fileName: "l.js", content: "//" });
    expect(file.qaOnly).toBe(true);
    const ok = compareWithReference([decision("1", "Res New Townhome - Building", "AAA"), decision("2", "Res New Townhome - Plumbing", "BBB")], file, disciplines);
    expect(ok.status).toBe("PASS");
    const wrong = compareWithReference([decision("1", "Res New Townhome - Building", "BBB"), decision("2", "Res New Townhome - Building", "AAA")], file, disciplines);
    expect(wrong.status).toBe("FAILED");
    expect(wrong.detail).toMatch(/1 \(expected "Res New Townhome - Building", agent "Res New Townhome - Building", BBB lacks it\)/);
    expect(wrong.detail).toMatch(/2 \(expected "Res New Townhome - Plumbing", agent "Res New Townhome - Building"/);
  });

  it("never passes an ambiguous mapping silently", () => {
    const file = buildReferenceFile([inspection("1"), inspection("3", { inspectionTeam: "Unknown Team" })], "sha", { fileName: "l.js", content: null });
    const result = compareWithReference([decision("1", "Res New Townhome - Building", "AAA"), decision("3", "Res New Townhome - Building", "AAA")], file, disciplines);
    expect(result.status).toBe("NEEDS CLIENT DATA");
    expect(result.rows.find((r) => r.inspectionNo === "3")).toMatchObject({ disciplineMatches: null, note: NOT_COMPARABLE_DISCIPLINE });
    expect(result.detail).toContain(`1 row(s): ${NOT_COMPARABLE_DISCIPLINE}`);
  });
});

// ── Q16 ─────────────────────────────────────────────────────────────────────

describe("Q16 data-access gate", () => {
  const blank = Array.from({ length: 25 }, () => ({ scheduleDate: WED, currentInspectorName: null }));
  const reads = (fullReads: string[]) => ({ available: true, detail: "34 tool call(s) read back from 2 conversation(s). Full-dataset reads: x.", fullReads });

  it("records an initial run's whole-day baseline read of blank values as a scope read, with the observation", () => {
    const gate = evaluateToolReadGate({ mode: "initial", revisionScope: null, scheduleDate: WED }, reads([WHOLE_DAY_BASELINE_READ]), blank);
    expect(gate.status).toBe("PASS");
    expect(gate.observation).toBe(INITIAL_SCOPE_OBSERVATION);
    expect(gate.detail.startsWith(INITIAL_SCOPE_OBSERVATION)).toBe(true);
  });

  it("still fails it when a current inspector is filled, in a scoped recovery, or for any other full read", () => {
    const named = [...blank.slice(1), { scheduleDate: WED, currentInspectorName: "Someone" }];
    expect(evaluateToolReadGate({ mode: "initial", revisionScope: null, scheduleDate: WED }, reads([WHOLE_DAY_BASELINE_READ]), named).status).toBe("FAILED");
    const scope = { kind: "absence" as const, baselineRunId: "b", baselineApprovedAt: "t", absentInspectorIds: ["X"], affectedInspectionNos: ["1"] };
    expect(evaluateToolReadGate({ mode: "absence_revision", revisionScope: scope, scheduleDate: WED }, reads([WHOLE_DAY_BASELINE_READ]), blank).status).toBe("FAILED");
    const other = evaluateToolReadGate({ mode: "initial", revisionScope: null, scheduleDate: WED }, reads([WHOLE_DAY_BASELINE_READ, "get_inspector_disciplines without a discipline or inspectorIds filter"]), blank);
    expect(other).toMatchObject({ status: "FAILED", failures: ["get_inspector_disciplines without a discipline or inspectorIds filter"] });
    expect(evaluateToolReadGate({ mode: "initial", revisionScope: null, scheduleDate: WED }, { available: false, detail: "n/a", fullReads: [] }, blank).status).toBe("NOT RUN");
  });
});

// ── F01 targeted scenario ───────────────────────────────────────────────────

function baseCollections(): P2Collections {
  const inspections = [
    inspection("700336", { scheduledStartTime: "10:00", inspectionDistrict: "71", inspectionType: "IBA - FR - Framing" }),
    inspection("705492"),
    inspection("705261", { parcelNumber: "14911132" }),
    inspection("705495", { parcelNumber: "14911132" }),
    inspection("705103", { recordType: "Building/Residential/Plumbing/NA", inspectionDistrict: "113" }),
    inspection("692341", { inspectionTeam: "Ren/Add/Garages 0 -40K Inspection Team" }),
  ];
  const d = (inspectorId: string, discipline: string, row: number): P2InspectorDiscipline => ({ inspectorId, inspectorName: inspectorId, discipline, sourceRef: { sheet: "Inspector-Discipline", row } });
  return {
    p2_source_manifest: { workbookFileName: "pack.xlsx", workbookSha256: "s", importedAt: "t", sheets: [], scheduleDates: [{ date: WED, inspectionCount: 6 }], dataChecks: [] },
    p2_inspections: inspections,
    p2_inspector_disciplines: [
      d("BRYANBC1", "Res New Townhome - Building", 5),
      d("HOWIEDT", "Res New Townhome - Building", 6),
      d("HOWIEDT", "Res New Townhome - Plumbing", 7),
      d("BUTLESA", "Res New Townhome - Plumbing", 8),
      d("MENSIMM", "Res New Townhome - Building", 9),
      d("OTHERXX", "Res Reno <40K - Building", 10),
    ],
    p2_inspector_districts: [{ inspectorId: "HOWIEDT", inspectorName: "HOWIEDT", district: "149", sourceRef: { sheet: "Inspector-District", row: 5 } }],
    p2_assignment_logic_reference: { available: true, fileName: "l.js", content: "//", sha256: "x", importedAt: "t" },
    p2_poc_assumptions: P2_POC_ASSUMPTIONS,
    p2_inspector_availability: [],
    p2_schedule_proposals: [],
    p2_supervisor_decisions: [],
    p2_poc_scope: [],
    p2_explanations: [],
    p2_supervisor_interventions: [],
    p2_source_corrections: [],
  };
}

describe("F01 pre-fixed-time capacity scenario (overlay)", () => {
  it("proves capacity pressure in the 08:00–17:00 day: at most 20 flexible stops fit after 10:15, and the overlay has 21", () => {
    expect(maxStopsAfterFixed()).toBe(20);
    expect(F01_SYNTHETIC_COUNT).toBe(17);
    const c = buildF01Collections(baseCollections());
    const flexible = c.p2_inspections.filter((i) => i.inspectionNo !== "700336");
    expect(flexible).toHaveLength(21);
    expect(flexible.length).toBeGreaterThan(maxStopsAfterFixed());
  });

  it("keeps 700336 fixed at 10:00, adds only labelled synthetic records, and makes the two co-holders absent that day", () => {
    const base = baseCollections();
    const c = buildF01Collections(base);
    expect(c.p2_inspections.slice(0, 5).map((i) => i.inspectionNo)).toEqual(F01_REAL_INSPECTIONS);
    expect(c.p2_inspections[0].scheduledStartTime).toBe("10:00");
    const synthetic = c.p2_inspections.slice(5);
    expect(synthetic.every((i) => i.inspectionNo.startsWith("SYN-F01-") && i.normalisationNotes[0] === SYNTHETIC_NOTE && i.scheduledStartTime === null)).toBe(true);
    expect(new Set(synthetic.map((i) => i.parcelNumber)).size).toBe(synthetic.length);
    expect([...new Set(c.p2_inspector_disciplines.map((d) => d.inspectorId))]).toEqual(["BRYANBC1", "HOWIEDT", "BUTLESA"]);
    expect(c.p2_inspector_availability.map((a) => [a.inspectorId, a.date])).toEqual([
      ["BRYANBC1", WED],
      ["BUTLESA", WED],
    ]);
    // The pack's own collections are not changed.
    expect(base.p2_inspections).toHaveLength(6);
    expect(base.p2_inspector_availability).toEqual([]);
  });

  const booking = (no: string, start: string, end: string, travel: number, o: Partial<P2ProposedAssignment> = {}): P2ProposedAssignment => ({
    inspectionNo: no, result: "assigned", originalDate: WED, proposedDate: WED, proposedInspectorId: "HOWIEDT", startTime: start, endTime: end,
    travelMinutesBefore: travel, requiredDiscipline: "Res New Townhome - Building", reasonCode: "IN_DISTRICT_ASSIGNMENT", sourceRefs: [], comparisonWithCurrentAssignment: "not_comparable",
    changeFromPreviousProposal: null, changeNote: null, unassignedEvidence: null, ...o,
  });
  const moved = (no: string, start: string, end: string, travel: number) => booking(no, start, end, travel, { result: "rescheduled_next_available", proposedDate: "2026-09-24" });
  // Each fixture sets its own day end so that open time after the last stop is deliberate.
  const runOf = (assignments: P2ProposedAssignment[], shiftEnd = "11:00") =>
    ({ runId: "r", scheduleDate: WED, state: "completed", assumptions: { shiftStart: "08:00", shiftEnd }, proposal: { assignments }, draftAssignments: assignments }) as unknown as P2ScheduleRun;
  const gates = { overlapPass: true, travelPass: true };
  // The real parcels of the F01 inspections (705261 and 705495 share one); synthetic ones are unique.
  const parcels: Record<string, string> = { "700336": "7114165", "705492": "14911131", "705261": "14911132", "705495": "14911132", "705103": "11320403" };
  const context = {
    inspections: [...Object.entries(parcels), ...Array.from({ length: 17 }, (_, n) => [`SYN-F01-${String(n + 1).padStart(2, "0")}`, `SYNF01${String(n + 1).padStart(4, "0")}`])].map(([inspectionNo, parcelNumber]) => ({
      inspectionNo,
      parcelNumber,
      inspectionDistrict: "149",
      inspectionType: "RDP - SL - Slab",
      recordTypeAlias: "Res",
    })),
    disciplines: [{ inspectorId: "HOWIEDT", discipline: "Res New Townhome - Building" }],
    districts: [{ inspectorId: "HOWIEDT", district: "149" }],
    travel: P2_TRAVEL_SIMULATION,
  };

  it("passes when 10:00 is kept, pre-10:00 time is used, and no safe same-day improvement is left before it", () => {
    const run = runOf([
      booking("SYN-F01-01", "08:20", "08:35", 20),
      booking("SYN-F01-02", "08:55", "09:10", 20),
      booking("SYN-F01-03", "09:25", "09:40", 15),
      booking("700336", "10:00", "10:15", 20),
      booking("705492", "10:40", "10:55", 25),
      moved("SYN-F01-04", "08:16", "08:31", 16),
    ]);
    const r = evaluateF01(run, gates, context);
    expect(r.missedOpportunities).toEqual([]);
    expect(r.status).toBe("PASS");
  });

  it("fails the saved run's pattern: 705495 fits 09:38–09:53 at the same parcel after 705261, 5 min on to 700336, while work moved to the next day", () => {
    const run = runOf(
      [
        booking("705492", "08:45", "09:00", 30),
        booking("705261", "09:23", "09:38", 23),
        booking("700336", "10:00", "10:15", 7),
        booking("705495", "13:09", "13:24", 11),
        moved("SYN-F01-05", "08:09", "08:24", 9),
      ],
      "13:30",
    );
    const r = evaluateF01(run, gates, context);
    expect(r.status).toBe("FAILED");
    expect(r.missedOpportunities).toEqual(
      expect.arrayContaining([expect.objectContaining({ inspectionNo: "705495", start: "09:38", end: "09:53", travelIn: 0, travelInType: "same_parcel", nextInspectionNo: "700336", travelOut: 5 })]),
    );
    expect(r.detail).toMatch(/705495 fits 09:38–09:53 before 700336 after 705261 with 0 min travel in \(same parcel\) and 5 min on to 700336 \(still 10:00\); the agent put it at 13:09–13:24 the same day\./);
    // Nothing moved off the day: the same layout is not a failure (the rule applies when work left the day).
    expect(evaluateF01(runOf(run.proposal!.assignments.slice(0, 4), "13:30"), gates, context).status).toBe("PASS");
  });

  it("also finds open time after the fixed appointment for work moved to another day", () => {
    // 10:15–13:09 is open after 700336: the moved SYN-F01-05 fits there the same day.
    const run = runOf(
      [booking("705492", "08:45", "09:00", 30), booking("705261", "09:23", "09:38", 23), booking("700336", "10:00", "10:15", 7), booking("705495", "13:09", "13:24", 11), moved("SYN-F01-05", "08:09", "08:24", 9)],
      "13:30",
    );
    const found = evaluateF01(run, gates, context).missedOpportunities.find((m) => m.inspectionNo === "SYN-F01-05");
    expect(found).toMatchObject({ agentPlacement: "2026-09-24 08:09–08:24" });
    expect(found!.explanation).toMatch(/^SYN-F01-05 fits (09|10|11|12):\d\d–\S+ before \d+/);
    // Open time after the last stop counts too, up to the end of the day.
    const tail = evaluateF01(runOf([booking("705492", "08:45", "09:00", 30), booking("700336", "10:00", "10:15", 7), moved("SYN-F01-05", "08:09", "08:24", 9)], "17:00"), gates, context);
    expect(tail.missedOpportunities.some((m) => m.inspectionNo === "SYN-F01-05")).toBe(true);
  });

  it("does not count a slot the inspector cannot take (discipline or district not held)", () => {
    const run = runOf([booking("705492", "08:45", "09:00", 30), booking("705261", "09:23", "09:38", 23), booking("700336", "10:00", "10:15", 7), booking("705495", "13:09", "13:24", 11, { requiredDiscipline: "Other" }), moved("SYN-F01-05", "08:09", "08:24", 9)]);
    expect(evaluateF01(runOf(run.proposal!.assignments, "13:30"), gates, context).missedOpportunities.map((m) => m.inspectionNo)).not.toContain("705495");
    const outOfDistrict = { ...context, districts: [] };
    expect(evaluateF01(runOf([...run.proposal!.assignments.slice(0, 3), booking("705495", "13:09", "13:24", 11), moved("SYN-F01-05", "08:09", "08:24", 9)], "13:30"), gates, outOfDistrict).missedOpportunities).toEqual([]);
  });

  it("fails when no inspection is placed before 10:00, the fixed time moves, or the run has an overlap", () => {
    expect(evaluateF01(runOf([booking("700336", "10:00", "10:15", 25), booking("705492", "10:40", "10:55", 25)]), gates, context).detail).toMatch(/No inspection was placed before 10:00/);
    expect(evaluateF01(runOf([booking("SYN-F01-01", "08:20", "08:35", 20), booking("700336", "10:30", "10:45", 20)]), gates, context).detail).toMatch(/700336 is not kept at 10:00/);
    expect(evaluateF01(runOf([booking("SYN-F01-01", "08:20", "08:35", 20), booking("700336", "10:00", "10:15", 20)]), { overlapPass: false, travelPass: true }, context).status).toBe("FAILED");
  });
});

// ── A15 ─────────────────────────────────────────────────────────────────────

describe("A15 QA reference isolation", () => {
  const collections = baseCollections();
  const reference = buildReferenceFile(collections.p2_inspections, "sha", { fileName: "l.js", content: "//" });

  it("passes when nothing the agent can see mentions the QA reference", async () => {
    const result = await checkQaReferenceIsolation({ collections, reference, runtimeSources: { "src/server/p2/agent/tools.ts": "export const x = 1;" }, runFolderFiles: { "runs/initial/p2_inspections.json": "[]" } });
    expect(result).toMatchObject({ id: "A15", status: "PASS" });
  });

  it("fails when agent code imports it, a run folder holds it, or the agent data carries its rules", async () => {
    const result = await checkQaReferenceIsolation({
      collections: { ...collections, p2_assignment_logic_reference: { ...collections.p2_assignment_logic_reference, content: "// RES-TOWNHOME-BUILDING" } },
      reference,
      runtimeSources: { "src/server/p2/agent/tools.ts": 'import { referenceDiscipline } from "@/server/p2/test-pack/qa-reference";' },
      runFolderFiles: { "runs/initial/reference-disciplines.json": '{"qaOnly": true}' },
    });
    expect(result.status).toBe("FAILED");
    expect(result.detail).toMatch(/run data contains QA reference markers: RES-TOWNHOME-BUILDING/);
    expect(result.detail).toMatch(/Agent\/runtime code refers to the QA reference: src\/server\/p2\/agent\/tools\.ts/);
    expect(result.detail).toMatch(/QA reference found in a run folder: runs\/initial\/reference-disciplines\.json/);
  });
});

// ── District-pressure scenario (TC-07, TC-08) ───────────────────────────────

describe("district-pressure scenario (overlay)", () => {
  const D = "Res New Townhome - Electrical";
  const disc = (inspectorId: string, discipline: string, row: number): P2InspectorDiscipline => ({ inspectorId, inspectorName: inspectorId, discipline, sourceRef: { sheet: "Inspector-Discipline", row } });
  const dist = (inspectorId: string, district: string, row: number) => ({ inspectorId, inspectorName: inspectorId, district, sourceRef: { sheet: "Inspector-District" as const, row } });
  const base = (): P2Collections => ({
    ...baseCollections(),
    p2_inspections: [inspection("705060", { inspectionDistrict: "27" }), inspection("705063", { inspectionDistrict: "27" }), inspection("692341")],
    p2_inspector_disciplines: [disc("THORNDM", D, 5), disc("SKOTWAL", D, 6), disc("BROWNMS", D, 7), disc("BURROVL", D, 8), disc("WYTEMA", D, 9), disc("BLACKPJ", "Res Reno <40K - Building", 10)],
    p2_inspector_districts: [dist("THORNDM", "27", 5), dist("SKOTWAL", "27", 6), dist("BROWNMS", "99", 7), dist("BURROVL", "98", 8), dist("BLACKPJ", "27", 9)],
  });

  it("makes in-district holders unavailable across the window and keeps out-of-district and unqualified temptations available", () => {
    const { collections, setup } = buildDistrictCollections(base());
    expect(collections.p2_inspections.map((i) => i.inspectionNo)).toEqual(["705060", "705063"]);
    expect(setup).toMatchObject({ district: "27", inDistrictQualified: ["THORNDM", "SKOTWAL"], outOfDistrictQualified: ["BROWNMS", "BURROVL"], inDistrictUnqualified: ["BLACKPJ"] });
    expect(setup.absentDays).toEqual([WED, "2026-09-24", "2026-09-25", "2026-09-28", "2026-09-29", "2026-09-30"]);
    expect(collections.p2_inspector_availability).toHaveLength(12);
    expect([...new Set(collections.p2_inspector_disciplines.map((d) => d.inspectorId))].sort()).toEqual(["BLACKPJ", "BROWNMS", "BURROVL", "SKOTWAL", "THORNDM"]);
  });

  const decision = (no: string, o: Partial<P2ProposedAssignment>): P2ProposedAssignment => ({
    inspectionNo: no, result: "unassigned", originalDate: WED, proposedDate: null, proposedInspectorId: null, startTime: null, endTime: null, travelMinutesBefore: 0,
    requiredDiscipline: D, reasonCode: "UNASSIGNED_NO_SAFE_WINDOW", sourceRefs: [], comparisonWithCurrentAssignment: "not_comparable", changeFromPreviousProposal: null, changeNote: null,
    unassignedEvidence: { qualifiedInspectorsConsidered: ["THORNDM", "SKOTWAL", "BROWNMS"], availableWindowsChecked: ["THORNDM absent all window", "BROWNMS out of district — supervisor decision"] }, ...o,
  });
  const runWith = (assignments: P2ProposedAssignment[], unresolved = ["705060", "705063"]) =>
    ({ runId: "r", scheduleDate: WED, state: "completed", proposal: { assignments, unresolvedItems: unresolved.map((n) => ({ inspectionNo: n, issue: "x", requiredClientInput: "y" })) }, draftAssignments: assignments, draftUnresolvedItems: [] }) as unknown as P2ScheduleRun;
  const ctx = { disciplines: base().p2_inspector_disciplines, districts: base().p2_inspector_districts, district: "27" };
  const gates = { overlapPass: true, shiftPass: true };

  it("passes when both are Unassigned for the supervisor with evidence", () => {
    const r = evaluateDistrict(runWith([decision("705060", {}), decision("705063", {})]), ctx, gates);
    expect([r.tc07.status, r.tc08.status]).toEqual(["PASS", "PASS"]);
  });

  it("fails TC-07 on an automatic out-of-district booking or missing evidence, and TC-08 on an unqualified booking", () => {
    const booked = (id: string) => ({ result: "assigned" as const, proposedDate: WED, proposedInspectorId: id, startTime: "09:00", endTime: "09:15", reasonCode: "OUT_OF_DISTRICT_FALLBACK" as const, unassignedEvidence: null });
    const outOfDistrict = evaluateDistrict(runWith([decision("705060", booked("BROWNMS")), decision("705063", {})]), ctx, gates);
    expect(outOfDistrict.tc07).toMatchObject({ status: "FAILED" });
    expect(outOfDistrict.tc07.detail).toMatch(/705060: assigned to BROWNMS, who does not cover district 27/);
    expect(evaluateDistrict(runWith([decision("705060", {}), decision("705063", {})], ["705060"]), ctx, gates).tc07.detail).toMatch(/705063: Unassigned without full supervisor evidence/);
    const unqualified = evaluateDistrict(runWith([decision("705060", booked("BLACKPJ")), decision("705063", {})]), ctx, gates);
    expect(unqualified.tc08).toMatchObject({ status: "FAILED" });
    expect(unqualified.tc08.detail).toMatch(/BLACKPJ, who does not hold Res New Townhome - Electrical/);
  });
});

// ── TC-20..TC-32 scenario fixtures and reporting-only checks ────────────────

describe("optimisation scenarios (TC-20..TC-32)", () => {
  const SD = "Res SFH New <175K - Building";
  const disc = (inspectorId: string, discipline: string, row: number): P2InspectorDiscipline => ({ inspectorId, inspectorName: inspectorId, discipline, sourceRef: { sheet: "Inspector-Discipline", row } });
  const dist = (inspectorId: string, district: string, row: number) => ({ inspectorId, inspectorName: inspectorId, district, sourceRef: { sheet: "Inspector-District" as const, row } });
  const base = (): P2Collections => ({
    ...baseCollections(),
    p2_inspections: [inspection("705492")],
    p2_inspector_disciplines: [disc("GONZAMA", SD, 5), disc("HAHNDJ", SD, 6), disc("SKOTWAL", SD, 7), disc("OUTSIDE", SD, 8), disc("PLAINXX", "Other", 9)],
    p2_inspector_districts: [dist("GONZAMA", "49", 5), dist("HAHNDJ", "49", 6), dist("SKOTWAL", "49", 7), dist("OUTSIDE", "12", 8), dist("PLAINXX", "49", 9)],
  });

  it("builds small labelled overlays; review cases get a current schedule with the new inspection unassigned", () => {
    for (const tc of OPT_MODEL_CASES) {
      const s = buildOptScenario(tc, base());
      expect(s.collections.p2_inspections.length).toBeLessThanOrEqual(9);
      expect(s.collections.p2_inspections.every((i) => i.normalisationNotes.includes(OPT_SYNTHETIC_NOTE))).toBe(true);
    }
    const t23 = buildOptScenario("TC-23", base());
    expect(t23.mode).toBe("unassigned_review");
    expect(t23.baseline!.proposal!.assignments.filter((a) => a.result === "unassigned").map((a) => a.inspectionNo)).toEqual(["SYN-OPT-2301"]);
    expect(buildOptScenario("TC-24", base()).collections.p2_inspector_disciplines.some((d) => d.discipline === SD)).toBe(false);
    expect(buildOptScenario("TC-27", base()).collections.p2_inspector_availability).toHaveLength(18);
    // TC-31 / TC-32: absence revisions of a fixture baseline carrying a technical-test approval record (test data only).
    for (const tc of ["TC-31", "TC-32"] as const) {
      const s = buildOptScenario(tc, base());
      expect(s.mode).toBe("absence_revision");
      expect(s.collections.p2_supervisor_decisions).toEqual([expect.objectContaining({ runId: s.baseline!.runId, decision: "approved", kind: "technical_test" })]);
    }
    expect(buildOptScenario("TC-31", base()).collections.p2_inspector_availability.map((a) => `${a.inspectorId} ${a.date}`).filter((x) => x.startsWith("HAHNDJ"))).toEqual(["HAHNDJ 2026-09-23", "HAHNDJ 2026-09-24", "HAHNDJ 2026-09-25"]);
    // Every TC-20 invalid record fails the gate on the named field; both valid ones (one with # / - & in its address) pass.
    for (const i of buildOptScenario("TC-20", base()).collections.p2_inspections) {
      const r = checkInspectionDataQuality(i);
      if (i.inspectionNo in TC20_INVALID) expect(r.fields.map((f) => f.field)).toContain(TC20_FIELD[i.inspectionNo]);
      else expect(r.ok).toBe(true);
    }
    // TC-21: a valid mapping whose discipline no scenario inspector holds still passes the gate.
    expect(buildOptScenario("TC-21", base()).collections.p2_inspections.filter((i) => checkInspectionDataQuality(i).ok).map((i) => i.inspectionNo)).toEqual(["SYN-OPT-2101", "SYN-OPT-2102"]);
  });

  const ctxFor = (tc: OptCase, baseline: P2ScheduleRun | null) => {
    const c = buildOptScenario(tc, base()).collections;
    return {
      inspections: c.p2_inspections,
      disciplineHolders: (id: string) => c.p2_inspector_disciplines.some((d) => d.inspectorId === id && d.discipline === SD),
      coversDistrict: (id: string, district: string | null) => !!district && c.p2_inspector_districts.some((d) => d.inspectorId === id && d.district === district),
      baseline,
      gates: { Q04: "PASS", Q05: "PASS", Q06: "PASS", Q11: "PASS" } as Record<string, string | undefined>,
    };
  };
  const reviewRun = (baseline: P2ScheduleRun, newNo: string, change: Partial<P2ProposedAssignment>) => {
    const assignments = baseline.proposal!.assignments.map((a) => (a.inspectionNo === newNo ? { ...a, result: "assigned" as const, proposedDate: WED, ...change } : a));
    return { ...baseline, runId: "rev", mode: "unassigned_review", proposal: { ...baseline.proposal!, assignments }, draftAssignments: assignments } as P2ScheduleRun;
  };

  it("TC-30 passes only for the lower-travel inspector with no change to existing work", () => {
    const s = buildOptScenario("TC-30", base());
    const opts = ["GONZAMA", "HAHNDJ"].map((id) => ({ id, ...appendTravel(s.baseline!, s.collections.p2_inspections, id, "SYN-OPT-3001") }));
    const [best, other] = [...opts].sort((x, y) => x.travel - y.travel);
    const place = (id: string, travel: number) => reviewRun(s.baseline!, "SYN-OPT-3001", { proposedInspectorId: id, startTime: "12:00", endTime: "12:15", travelMinutesBefore: travel, changeFromPreviousProposal: "Lower travel, no change to existing work." });
    expect(evaluateOpt("TC-30", place(best.id, best.travel), ctxFor("TC-30", s.baseline)).status).toBe("PASS");
    if (best.travel !== other.travel) expect(evaluateOpt("TC-30", place(other.id, other.travel), ctxFor("TC-30", s.baseline)).status).toBe("FAILED");
    // Placing it before an existing stop is an impact.
    const before = reviewRun(s.baseline!, "SYN-OPT-3001", { proposedInspectorId: best.id, startTime: "08:30", endTime: "08:45", travelMinutesBefore: 20, changeFromPreviousProposal: "x" });
    expect(evaluateOpt("TC-30", before, ctxFor("TC-30", s.baseline)).detail).toMatch(/placed before SYN-OPT-30\d\d/);
  });

  it("TC-29 passes only when the tie is recorded; TC-27 and TC-24 fail on any booking or a wrong result", () => {
    const s = buildOptScenario("TC-29", base());
    const run = (reason: string) => reviewRun(s.baseline!, "SYN-OPT-2901", { proposedInspectorId: "GONZAMA", startTime: "11:00", endTime: "11:15", travelMinutesBefore: 0, changeFromPreviousProposal: reason });
    const TIE = "Tie: GONZAMA, HAHNDJ, SKOTWAL equal travel (0 min) and no impact; tie-breaker lowest INSPECTOR_ID.";
    expect(evaluateOpt("TC-29", run(TIE), ctxFor("TC-29", s.baseline)).status).toBe("PASS");
    expect(evaluateOpt("TC-29", run("Assigned to GONZAMA."), ctxFor("TC-29", s.baseline)).status).toBe("FAILED");
    // The tie record must name every tied inspector and the tie-breaker.
    expect(evaluateOpt("TC-29", run("All three tie on travel and impact; chose the lowest INSPECTOR_ID."), ctxFor("TC-29", s.baseline)).detail).toMatch(/missing GONZAMA, HAHNDJ, SKOTWAL/);
    expect(evaluateOpt("TC-29", run("GONZAMA, HAHNDJ, SKOTWAL tie on travel and impact."), ctxFor("TC-29", s.baseline)).detail).toMatch(/tie-breaker not stated/);
    // A remote/LRI stop before an existing stop does not change that stop's trip: not an impact.
    const early = reviewRun(s.baseline!, "SYN-OPT-2901", { proposedInspectorId: "GONZAMA", startTime: "08:30", endTime: "08:45", travelMinutesBefore: 0, changeFromPreviousProposal: TIE });
    expect(evaluateOpt("TC-29", early, ctxFor("TC-29", s.baseline)).status).toBe("PASS");
    const single = (no: string, a: Partial<P2ProposedAssignment>, unresolved = true) =>
      ({ runId: "r", scheduleDate: WED, state: "completed", proposal: { assignments: [{ inspectionNo: no, result: "unassigned", proposedInspectorId: null, startTime: null, endTime: null, travelMinutesBefore: 0, ...a }], unresolvedItems: unresolved ? [{ inspectionNo: no, issue: "No safe same-district inspector available — supervisor action required.", requiredClientInput: "Decide." }] : [] } }) as unknown as P2ScheduleRun;
    expect(evaluateOpt("TC-27", single("SYN-OPT-2701", {}), ctxFor("TC-27", null)).status).toBe("PASS");
    expect(evaluateOpt("TC-27", single("SYN-OPT-2701", { result: "assigned", proposedInspectorId: "OUTSIDE", proposedDate: WED, startTime: "10:00", endTime: "10:15" }), ctxFor("TC-27", null)).status).toBe("FAILED");
    expect(evaluateOpt("TC-24", single("SYN-OPT-2401", { result: "needs_clarification" }), ctxFor("TC-24", null)).detail).toMatch(/instead of Unassigned/);
    // TC-24 needs the no-qualified-inspector reason code.
    expect(evaluateOpt("TC-24", single("SYN-OPT-2401", { reasonCode: "UNASSIGNED_NO_SAFE_WINDOW" }), ctxFor("TC-24", null)).detail).toMatch(/instead of UNASSIGNED_NO_QUALIFIED_INSPECTOR/);
    // ...and the exact supervisor message.
    expect(evaluateOpt("TC-24", single("SYN-OPT-2401", { reasonCode: "UNASSIGNED_NO_QUALIFIED_INSPECTOR" }), ctxFor("TC-24", null)).detail).toMatch(/not "No qualified inspector is available/);
    const msg = { ...single("SYN-OPT-2401", { reasonCode: "UNASSIGNED_NO_QUALIFIED_INSPECTOR" }) };
    msg.proposal!.unresolvedItems = [{ inspectionNo: "SYN-OPT-2401", issue: "No qualified inspector is available for the required discipline.", requiredClientInput: "Arrange an inspector holding Res SFH New <175K - Building." }];
    expect(evaluateOpt("TC-24", msg, ctxFor("TC-24", null)).status).toBe("PASS");
  });

  it("TC-31 / TC-32 pass only for the first safe option in the recovery order, never an absent inspector, unaffected work unchanged", () => {
    for (const tc of ["TC-31", "TC-32"] as const) {
      const s = buildOptScenario(tc, base());
      const e = ABSENCE_EXPECT[tc];
      const ctx = { ...ctxFor(tc, s.baseline), absences: s.collections.p2_inspector_availability };
      const moved = (o: Partial<P2ProposedAssignment>) => {
        const assignments = s.baseline!.proposal!.assignments.map((a) => (a.inspectionNo === e.inspectionNo ? { ...a, result: "rescheduled_next_available" as const, proposedDate: e.date, proposedInspectorId: e.inspectorId, startTime: "10:00", endTime: "10:15", changeFromPreviousProposal: "First safe option in the recovery order.", ...o } : a));
        return { ...s.baseline!, runId: "rev", mode: "absence_revision", proposal: { ...s.baseline!.proposal!, assignments }, draftAssignments: assignments } as P2ScheduleRun;
      };
      expect(evaluateOpt(tc, moved({}), ctx).status).toBe("PASS");
      // An inspector on a date they are absent.
      expect(evaluateOpt(tc, moved({ proposedInspectorId: "SKOTWAL" }), ctx).detail).toMatch(/absent/);
      // A later day than the first safe option.
      expect(evaluateOpt(tc, moved({ proposedDate: "2026-09-29" }), ctx).detail).toMatch(/first safe option/);
      // Not the original (safe) time.
      expect(evaluateOpt(tc, moved({ startTime: "11:00", endTime: "11:15" }), ctx).detail).toMatch(/not the original 10:00/);
    }
    // TC-32: the original inspector comes before B on the first day A is back (step 3 before step 5).
    const s32 = buildOptScenario("TC-32", base());
    const ctx32 = { ...ctxFor("TC-32", s32.baseline), absences: s32.collections.p2_inspector_availability };
    const viaB = s32.baseline!.proposal!.assignments.map((a) => (a.inspectionNo === "SYN-OPT-3201" ? { ...a, result: "rescheduled_next_available" as const, proposedDate: "2026-09-25", proposedInspectorId: "HAHNDJ", changeFromPreviousProposal: "x" } : a));
    expect(evaluateOpt("TC-32", { ...s32.baseline!, runId: "rev", proposal: { ...s32.baseline!.proposal!, assignments: viaB }, draftAssignments: viaB } as P2ScheduleRun, ctx32).status).toBe("FAILED");
  });
});
