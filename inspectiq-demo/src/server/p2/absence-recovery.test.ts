/** @jest-environment node */
import { assertInitialScheduleAllowed, getAbsenceRecoveryStatus, getExistingProposal, NO_APPROVED_PROPOSAL } from "@/server/p2/absence-recovery";
import { createP2ScheduleRun, parseRunMode } from "@/server/p2/agent/scheduling-agent";
import { executeP2Tool, type P2ToolContext } from "@/server/p2/agent/tools";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2Repository } from "@/server/p2/repository-core";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import type { P2Inspection, P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

const DATE = "2026-09-25";
const TOTAL = 439;
const DISC = "Res Reno <40K - Electrical";
/** 49 inspectors; ZED is the one who will be absent and holds exactly 9 inspections. */
const INSPECTORS = ["ZED", ...Array.from({ length: 48 }, (_, i) => `I${String(i).padStart(2, "0")}`)];

const no = (i: number) => String(700000 + i);

function inspection(i: number): P2Inspection {
  return {
    id: no(i),
    sourceRef: { sheet: "Inspections Due", row: i + 2 },
    servProvCode: null,
    recordId: `REC-${i}`,
    recordType: null,
    recordTypeAlias: null,
    inspectionTeam: "Ren/Add/Garages 0 -40K Inspection Team",
    inspectionNo: no(i),
    inspectionType: "FI - Final Inspection",
    scheduleDate: DATE,
    scheduleDateRaw: null,
    scheduledStartTime: null,
    scheduledStartTimeRaw: null,
    currentInspectorName: null,
    siteAddress: null,
    siteCity: null,
    siteState: null,
    siteZip: null,
    parcelNumber: null,
    inspectionDistrict: String(100 + (i % 20)),
    normalisationNotes: [],
  };
}

/** Approved baseline: inspections 0–8 → ZED (9), the rest spread over the other inspectors, 9 slots each. */
function decision(i: number): P2ProposedAssignment {
  const inspector = i < 9 ? "ZED" : INSPECTORS[1 + ((i - 9) % 48)];
  const slot = i < 9 ? i : Math.floor((i - 9) / 48);
  const start = 8 * 60 + 30 + slot * 45;
  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return {
    inspectionNo: no(i),
    result: "assigned",
    originalDate: DATE,
    proposedDate: DATE,
    proposedInspectorId: inspector,
    startTime: hhmm(start),
    endTime: hhmm(start + 15),
    travelMinutesBefore: 30,
    requiredDiscipline: DISC,
    reasonCode: "IN_DISTRICT_ASSIGNMENT",
    sourceRefs: [`INSP:${no(i)}`, `DISC:${inspector}`],
    comparisonWithCurrentAssignment: "not_comparable",
    changeFromPreviousProposal: null,
    changeNote: null,
    unassignedEvidence: null,
  };
}

function baseline(): P2ScheduleRun {
  const assignments = Array.from({ length: TOTAL }, (_, i) => decision(i));
  return {
    runId: "run-approved",
    scheduleDate: DATE,
    createdAt: "2026-09-25T05:00:00.000Z",
    updatedAt: "2026-09-25T05:10:00.000Z",
    state: "completed",
    errorMessage: null,
    mode: "initial",
    previousRunId: null,
    assumptions: P2_POC_ASSUMPTIONS,
    absenceEntries: [],
    totalInspections: TOTAL,
    batches: [],
    draftAssignments: assignments,
    draftUnresolvedItems: [],
    proposal: {
      runId: "run-approved",
      scheduleDate: DATE,
      status: "proposed",
      assumptionsUsed: ["Shift 08:00–15:00"],
      absenceInputs: [],
      assignments,
      inspectorSummary: [],
      unresolvedItems: [],
      comparisonSummary: { sameInspector: 0, changedInspector: 0, newlyAssigned: 0, unassigned: 0, notComparable: TOTAL },
    },
    agent: { name: null, version: null, model: "gpt-5", conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
    log: [],
  };
}

function repo(opts: { approved?: boolean; absent?: string | null }) {
  const { approved = true, absent = "ZED" } = opts;
  return new P2Repository(
    createMemoryCollectionStore({
      p2_source_manifest: { workbookFileName: "w", workbookSha256: "x", importedAt: "t", sheets: [], scheduleDates: [{ date: DATE, inspectionCount: TOTAL }], dataChecks: [] },
      p2_assignment_logic_reference: { available: true, fileName: "l.js", content: "// ref", sha256: "y", importedAt: "t" },
      p2_poc_assumptions: P2_POC_ASSUMPTIONS,
      p2_inspections: Array.from({ length: TOTAL }, (_, i) => inspection(i)),
      p2_inspector_disciplines: [
        ...INSPECTORS.map((id, i) => ({ inspectorId: id, inspectorName: `${id} Name`, discipline: DISC, sourceRef: { sheet: "Inspector-Discipline", row: i + 2 } })),
        { inspectorId: "OTH", inspectorName: "Other Discipline", discipline: "Commercial - Building", sourceRef: { sheet: "Inspector-Discipline", row: 99 } },
      ],
      p2_inspector_districts: INSPECTORS.flatMap((id, i) =>
        Array.from({ length: 30 }, (_, d) => ({ inspectorId: id, inspectorName: `${id} Name`, district: String(100 + d), sourceRef: { sheet: "Inspector-District", row: i * 30 + d + 2 } })),
      ),
      p2_inspector_availability: absent ? [{ id: "a1", inspectorId: absent, inspectorName: `${absent} Name`, date: DATE, note: null, createdAt: "t" }] : [],
      p2_schedule_proposals: [baseline()],
      p2_supervisor_decisions: approved
        ? [{ id: "d1", runId: "run-approved", decision: "approved", note: "Technical test approval — not a real supervisor decision.", decidedAt: "2026-09-25T05:20:00.000Z", kind: "technical_test" }]
        : [],
      p2_poc_scope: [],
    }),
  );
}

beforeAll(() => {
  process.env.AZURE_AI_PROJECT_ENDPOINT = "https://res.services.ai.azure.com/api/projects/p";
  process.env.AZURE_AI_MODEL_DEPLOYMENT_NAME = "test-deployment";
  delete process.env.P2_AGENT_RUNTIME;
});

const recovery = parseRunMode("absence_recovery");

describe("absence recovery preconditions", () => {
  it("cannot start without an approved proposal, and never falls back to a full-day run", async () => {
    const repository = repo({ approved: false });
    const status = await getAbsenceRecoveryStatus(repository, DATE);
    expect(status).toMatchObject({ ready: false, blockedReason: NO_APPROVED_PROPOSAL, approved: null });
    // The impact is still shown from the current (unapproved) proposal: ZED's 9 inspections.
    expect(status.countedFrom).toEqual({ runId: "run-approved", approved: false });
    expect(status.affectedInspectionNos).toHaveLength(9);
    await expect(createP2ScheduleRun(repository, DATE, { mode: recovery })).rejects.toThrow(NO_APPROVED_PROPOSAL);
    expect(await repository.listRuns(DATE)).toHaveLength(1); // only the unapproved baseline; no new run of any kind
  });

  it("cannot start without a recorded absence", async () => {
    const repository = repo({ absent: null });
    const status = await getAbsenceRecoveryStatus(repository, DATE);
    expect(status.ready).toBe(false);
    expect(status.blockedReason).toMatch(/No inspector is waiting for absence recovery on 2026-09-25/);
    await expect(createP2ScheduleRun(repository, DATE, { mode: recovery })).rejects.toThrow(/No inspector is marked absent/);
    expect(await repository.listRuns(DATE)).toHaveLength(1);
  });

  it("cannot start when the absent inspector has no approved work", async () => {
    const repository = repo({ absent: "OTH" });
    const status = await getAbsenceRecoveryStatus(repository, DATE);
    expect(status).toMatchObject({ ready: false, affectedInspectionNos: [] });
    await expect(createP2ScheduleRun(repository, DATE, { mode: recovery })).rejects.toThrow(/no assigned inspections/);
  });

  it("is ready with an approved proposal and a recorded absence, listing only that inspector's inspections", async () => {
    const status = await getAbsenceRecoveryStatus(repo({}), DATE);
    expect(status.ready).toBe(true);
    expect(status.approved).toMatchObject({ runId: "run-approved", technicalTest: true });
    expect(status.absences).toEqual([
      { inspectorId: "ZED", inspectorName: "ZED Name", date: DATE, affectedInspectionNos: Array.from({ length: 9 }, (_, i) => no(i)), handled: false },
    ]);
  });
});

describe("absence recovery agent input: 9 affected inspections, not 439", () => {
  async function start() {
    const repository = repo({});
    const run = await createP2ScheduleRun(repository, DATE, { mode: recovery });
    const ctx: P2ToolContext = { repository, runId: run.runId, scheduleDate: DATE };
    const call = async (name: string, args: unknown) => {
      const output = (await executeP2Tool(name, JSON.stringify(args), ctx)).output;
      return { output, json: JSON.parse(output) };
    };
    return { run, call };
  }
  const inspectionNosIn = (text: string) => new Set([...text.matchAll(/"inspectionNo":"(\d+)"/g)].map((m) => m[1]));
  const affected = new Set(Array.from({ length: 9 }, (_, i) => no(i)));

  it("reopens exactly the absent inspector's 9 inspections and carries the other 430 forward", async () => {
    const { run } = await start();
    expect(run.mode).toBe("absence_revision");
    expect(run.revisionScope?.affectedInspectionNos).toEqual([...affected]);
    expect(run.totalInspections).toBe(TOTAL);
    expect(run.draftAssignments).toHaveLength(TOTAL - 9);
  });

  it("gives the agent source rows for exactly those 9 inspections and refuses every whole-day read", async () => {
    const { run, call } = await start();
    const scope = await call("get_revision_scope", { runId: run.runId });
    expect(scope.json.affectedInspections).toHaveLength(9);
    expect(inspectionNosIn(scope.output)).toEqual(affected);
    expect(scope.json.affectedInspections[0]).toMatchObject({
      inspectionNo: no(0),
      scheduleDate: DATE,
      hasFixedStartTime: false,
      inspectionTeam: "Ren/Add/Garages 0 -40K Inspection Team",
      inspectionDistrict: "100",
      baselineDecision: { result: "assigned", proposedInspectorId: "ZED", requiredDiscipline: DISC },
    });

    for (const [name, args] of [
      ["get_inspections_for_date", { date: DATE, offset: 0, limit: 200 }],
      ["get_inspector_disciplines", {}],
      ["get_schedule_draft", { runId: run.runId }],
      ["get_previous_proposal", { date: DATE }],
      ["get_current_assignment_baseline", { date: DATE, inspectionNos: null }],
      ["get_inspector_districts", { inspectorIds: null }],
    ] as const) {
      expect((await call(name, args)).json.error).toBeDefined();
    }
    // Lookups by ID return only reopened inspections.
    const byId = await call("get_inspections_by_id", { inspectionNos: [no(0), no(100)] });
    expect(byId.json.inspections.map((i: { inspectionNo: string }) => i.inspectionNo)).toEqual([no(0)]);
    expect(byId.json.notInThisRun).toEqual([no(100)]);
    const baselineRows = await call("get_current_assignment_baseline", { date: DATE, inspectionNos: [no(0), no(100)] });
    expect(baselineRows.json.error).toMatch(/only for affected inspectionNos/);
  });

  it("limits candidate data to the discipline holders and the district rows of the IDs the agent names (≤ 40)", async () => {
    const { run, call } = await start();
    const qualified = await call("find_qualified_inspectors", { discipline: DISC, district: "100" });
    expect(qualified.json.inspectors).toHaveLength(INSPECTORS.length);
    expect(qualified.json.inspectors.map((i: { inspectorId: string }) => i.inspectorId)).not.toContain("OTH");
    expect(inspectionNosIn(qualified.output).size).toBe(0);

    const districts = await call("get_inspector_districts", { inspectorIds: ["I00", "I01"] });
    expect(districts.json.inspectors.map((i: { inspectorId: string }) => i.inspectorId)).toEqual(["I00", "I01"]);
    expect(districts.json.inspectors[0].districts).toHaveLength(30);
    expect((await call("get_inspector_districts", { inspectorIds: INSPECTORS.slice(0, 41) })).json.error).toMatch(/1–40/);

    // Bookings only for the named candidates, on the day asked for.
    const schedules = await call("get_inspector_schedules", { runId: run.runId, inspectorIds: ["I00"], date: DATE });
    expect(schedules.json.inspectors).toHaveLength(1);
    const bookedByI00 = baseline().proposal!.assignments.filter((a) => a.proposedInspectorId === "I00").map((a) => a.inspectionNo);
    expect(inspectionNosIn(schedules.output)).toEqual(new Set(bookedByI00));
  });
});

describe("no accidental re-plan of an already scheduled day", () => {
  it("reports the existing proposal and refuses a full-day run unless re-planning is requested", async () => {
    const repository = repo({});
    expect(await getExistingProposal(repository, DATE)).toMatchObject({ runId: "run-approved", approved: true, assigned: TOTAL, unassigned: 0 });
    await expect(assertInitialScheduleAllowed(repository, DATE, false)).rejects.toThrow(/A proposal already exists for 2026-09-25 .* re-planning the whole day must be requested explicitly/);
    await expect(assertInitialScheduleAllowed(repository, DATE, true)).resolves.toBeUndefined();
  });

  it("allows the first initial schedule when no proposal exists", async () => {
    const empty = new P2Repository(createMemoryCollectionStore({ p2_schedule_proposals: [], p2_supervisor_decisions: [] }));
    expect(await getExistingProposal(empty, DATE)).toBeNull();
    await expect(assertInitialScheduleAllowed(empty, DATE, false)).resolves.toBeUndefined();
  });
});

describe("approval is final", () => {
  it("refuses a second decision once a proposal is approved", async () => {
    const repository = repo({});
    await expect(repository.saveSupervisorDecision({ runId: "run-approved", decision: "approved", note: null })).rejects.toThrow(/already approved/);
    await expect(repository.saveSupervisorDecision({ runId: "run-approved", decision: "rejected", note: null })).rejects.toThrow(/already approved/);
  });
});

describe("absence recovery needs one context call", () => {
  it("returns the reopened inspections and the qualified candidates with their bookings in a single response", async () => {
    const repository = repo({});
    const run = await createP2ScheduleRun(repository, DATE, { mode: recovery });
    const ctx: P2ToolContext = { repository, runId: run.runId, scheduleDate: DATE };
    const output = (await executeP2Tool("get_absence_recovery_context", JSON.stringify({ runId: run.runId }), ctx)).output;
    const c = JSON.parse(output);
    expect(c.affectedInspections.map((i: { inspectionNo: string }) => i.inspectionNo)).toEqual(Array.from({ length: 9 }, (_, i) => no(i)));
    expect(c.schedulingWindow.searchBusinessDays).toHaveLength(5);
    expect(c.absences).toEqual([{ inspectorId: "ZED", inspectorName: "ZED Name", date: DATE }]);
    expect(c.candidatesByDiscipline.map((g: { discipline: string }) => g.discipline)).toEqual([DISC]);
    const candidates = c.candidatesByDiscipline[0].inspectors as { inspectorId: string; absentDates: string[]; bookings: { inspectionNo: string }[] }[];
    expect(candidates.map((i) => i.inspectorId)).not.toContain("OTH");
    expect(candidates.find((i) => i.inspectorId === "ZED")?.absentDates).toEqual([DATE]);
    // Bookings are each candidate's own saved stops only (the absent inspector's reopened ones are not in the draft).
    expect(candidates.find((i) => i.inspectorId === "ZED")?.bookings).toEqual([]);
    const i00 = baseline().proposal!.assignments.filter((a) => a.proposedInspectorId === "I00").map((a) => a.inspectionNo);
    expect(candidates.find((i) => i.inspectorId === "I00")?.bookings.map((b) => b.inspectionNo)).toEqual(i00);
    expect(c.baselineComparisonOfAffectedItems).toMatchObject({ not_comparable: 9 });
  });

  it("accepts absence lookups for any day of the scheduling window", async () => {
    const repository = repo({});
    const run = await createP2ScheduleRun(repository, DATE, { mode: recovery });
    const ctx: P2ToolContext = { repository, runId: run.runId, scheduleDate: DATE };
    const monday = JSON.parse((await executeP2Tool("get_absent_inspectors", JSON.stringify({ date: "2026-09-28" }), ctx)).output);
    expect(monday.error).toBeUndefined();
    const outside = JSON.parse((await executeP2Tool("get_absent_inspectors", JSON.stringify({ date: "2026-12-01" }), ctx)).output);
    expect(outside.error).toMatch(/scheduling window/);
  });
});

describe("handled absences", () => {
  it("marks an absence handled once a completed recovery covered it and the approved proposal gives that inspector no work", async () => {
    const repository = repo({});
    // A completed, approved recovery that moved ZED's 9 inspections to I00.
    const recovery = await createP2ScheduleRun(repository, DATE, { mode: parseRunMode("absence_recovery") });
    await repository.updateRun(recovery.runId, (r) => {
      const moved = baseline().proposal!.assignments.map((a) => (a.proposedInspectorId === "ZED" ? { ...a, proposedInspectorId: "I00" } : a));
      return { ...r, state: "completed", draftAssignments: moved, proposal: { ...baseline().proposal!, runId: r.runId, assignments: moved } };
    });
    await repository.saveSupervisorDecision({ runId: recovery.runId, decision: "approved", note: null });

    const status = await getAbsenceRecoveryStatus(repository, DATE);
    expect(status.absences).toEqual([expect.objectContaining({ inspectorId: "ZED", affectedInspectionNos: [], handled: true })]);
    expect(status.ready).toBe(false);
    // Nobody is waiting, so it does not say "nothing to recover" about an absence it no longer lists.
    expect(status.blockedReason).toBe(`No inspector is waiting for absence recovery on ${DATE}. Mark an inspector absent first.`);
    // The absence itself stays recorded, so later runs still exclude ZED.
    expect((await repository.listAbsences(DATE)).map((a) => a.inspectorId)).toEqual(["ZED"]);
  });

  it("does not mark an absence handled just because the inspector has no work (no recovery ran for it)", async () => {
    const status = await getAbsenceRecoveryStatus(repo({ absent: "OTH" }), DATE);
    expect(status.absences).toEqual([expect.objectContaining({ inspectorId: "OTH", handled: false })]);
    expect(status.blockedReason).toMatch(/has no assigned inspections/);
  });
});

