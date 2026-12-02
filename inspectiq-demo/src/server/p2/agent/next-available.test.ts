/** @jest-environment node */
import { PRE_SIMULATION_ASSUMPTIONS } from "@/server/p2/agent/test-assumptions";
import { createP2ScheduleRun } from "@/server/p2/agent/scheduling-agent";
import { executeP2Tool, type P2ToolContext } from "@/server/p2/agent/tools";
import { isBusinessDay, nextBusinessDays, schedulingWindow } from "@/server/p2/business-days";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2Repository } from "@/server/p2/repository-core";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import type { P2Inspection, P2ScheduleRun } from "@/types/p2";

/** A Friday, as in the client's updated workbook. */
const FRI = "2026-09-25";
const MON = "2026-09-28";
const TUE = "2026-09-29";

describe("business-day window (Monday–Friday, no holidays)", () => {
  it("moves from Friday to the next Monday and skips weekends", () => {
    expect(nextBusinessDays(FRI, 5)).toEqual(["2026-09-28", "2026-09-29", "2026-09-30", "2026-10-01", "2026-10-02"]);
    expect(nextBusinessDays("2026-09-23", 3)).toEqual(["2026-09-24", "2026-09-25", "2026-09-28"]);
    expect(isBusinessDay("2026-09-26")).toBe(false);
    expect(isBusinessDay("2026-09-27")).toBe(false);
    expect(schedulingWindow(FRI)).toEqual({ originalDate: FRI, searchDays: nextBusinessDays(FRI, 5) });
  });
});

function inspection(no: string, row: number): P2Inspection {
  return {
    id: no,
    sourceRef: { sheet: "Inspections Due", row },
    servProvCode: null,
    recordId: `REC-${no}`,
    recordType: null,
    recordTypeAlias: null,
    inspectionTeam: "Ren/Add/Garages 0 -40K Inspection Team",
    inspectionNo: no,
    inspectionType: "FI - Final Inspection",
    scheduleDate: FRI,
    scheduleDateRaw: null,
    scheduledStartTime: null,
    scheduledStartTimeRaw: null,
    currentInspectorName: null,
    siteAddress: null,
    siteCity: null,
    siteState: null,
    siteZip: null,
    parcelNumber: null,
    inspectionDistrict: "125",
    normalisationNotes: [],
  };
}

function run(absences: { inspectorId: string; date: string }[] = []): P2ScheduleRun {
  const now = "2026-09-25T06:00:00.000Z";
  return {
    runId: "run-1",
    scheduleDate: FRI,
    createdAt: now,
    updatedAt: now,
    state: "agent_reviewing",
    errorMessage: null,
    previousRunId: null,
    assumptions: PRE_SIMULATION_ASSUMPTIONS,
    absenceEntries: absences.map((a, i) => ({ id: `a${i}`, inspectorId: a.inspectorId, inspectorName: null, date: a.date, note: null, createdAt: now })),
    totalInspections: 3,
    batches: [],
    draftAssignments: [],
    draftUnresolvedItems: [],
    proposal: null,
    agent: { name: null, version: null, model: "gpt-5", conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
    log: [],
  };
}

function setup(absences: { inspectorId: string; date: string }[] = []): P2ToolContext {
  const repository = new P2Repository(
    createMemoryCollectionStore({
      p2_inspections: [inspection("1", 2), inspection("2", 3), inspection("3", 4)],
      p2_inspector_disciplines: ["ABC", "DEF"].map((id, i) => ({
        inspectorId: id,
        inspectorName: `${id} Name`,
        discipline: "Res Reno <40K - Electrical",
        sourceRef: { sheet: "Inspector-Discipline", row: i + 2 },
      })),
      p2_inspector_districts: [{ inspectorId: "ABC", inspectorName: "ABC Name", district: "125", sourceRef: { sheet: "Inspector-District", row: 2 } }],
      p2_poc_assumptions: PRE_SIMULATION_ASSUMPTIONS,
      p2_schedule_proposals: [run(absences)],
    }),
  );
  return { repository, runId: "run-1", scheduleDate: FRI };
}

const call = async (ctx: P2ToolContext, name: string, args: unknown) => JSON.parse((await executeP2Tool(name, JSON.stringify(args), ctx)).output);
const save = (ctx: P2ToolContext, assignments: unknown[]) => call(ctx, "save_schedule_proposal_batch", { runId: "run-1", assignments, unresolvedItems: [] });

const evidence = { qualifiedInspectorsConsidered: ["ABC", "DEF"], availableWindowsChecked: ["ABC 08:00-15:00 Fri: fully booked", "DEF 08:00-15:00 Fri: fully booked"] };

function sameDay(no: string, overrides: Record<string, unknown> = {}) {
  return {
    inspectionNo: no,
    result: "assigned",
    originalDate: FRI,
    proposedDate: FRI,
    proposedInspectorId: "ABC",
    startTime: "08:30",
    endTime: "08:45",
    travelMinutesBefore: 30,
    requiredDiscipline: "Res Reno <40K - Electrical",
    reasonCode: "IN_DISTRICT_ASSIGNMENT",
    sourceRefs: [`INSP:${no}`, "DISC:ABC"],
    comparisonWithCurrentAssignment: "not_comparable",
    changeFromPreviousProposal: null,
    changeNote: null,
    unassignedEvidence: null,
    ...overrides,
  };
}

function nextDay(no: string, date: string, overrides: Record<string, unknown> = {}) {
  return sameDay(no, {
    result: "rescheduled_next_available",
    proposedDate: date,
    reasonCode: "NEXT_AVAILABLE_BUSINESS_DAY",
    changeNote: `No safe slot on Fri 25 Sep; earliest safe slot ${date} 08:30 with ABC.`,
    unassignedEvidence: evidence,
    ...overrides,
  });
}

describe("next-available-business-day decisions (agent-chosen; code only validates)", () => {
  it("accepts a same-day assignment on the original date, and rejects an 'assigned' item dated another day", async () => {
    const ctx = setup();
    expect((await save(ctx, [sameDay("1")])).saved).toBe(true);
    const moved = await save(ctx, [sameDay("2", { proposedDate: MON })]);
    expect(moved.saved).toBe(false);
    expect(moved.errors.join("\n")).toMatch(/use "rescheduled_next_available" for a later business day/);
  });

  it("gives the agent the Friday-to-Monday window and accepts the next business day", async () => {
    const ctx = setup();
    const window = await call(ctx, "get_scheduling_window", { runId: "run-1" });
    expect(window.originalDate).toBe(FRI);
    expect(window.searchBusinessDays).toEqual(["2026-09-28", "2026-09-29", "2026-09-30", "2026-10-01", "2026-10-02"]);
    const result = await save(ctx, [nextDay("1", MON)]);
    expect(result.saved).toBe(true);
    const stored = (await ctx.repository.getRun("run-1"))!.draftAssignments[0];
    expect(stored).toMatchObject({ result: "rescheduled_next_available", originalDate: FRI, proposedDate: MON, reasonCode: "NEXT_AVAILABLE_BUSINESS_DAY" });
  });

  it("rejects a weekend day or a day beyond the five-business-day window", async () => {
    const ctx = setup();
    for (const date of ["2026-09-26", "2026-09-27", "2026-10-05"]) {
      const result = await save(ctx, [nextDay("1", date)]);
      expect(result.saved).toBe(false);
      expect(result.errors.join("\n")).toMatch(/is not in the scheduling window/);
    }
  });

  it("requires the change note, the original-day evidence, and the matching reason code for a rescheduled item", async () => {
    const ctx = setup();
    expect((await save(ctx, [nextDay("1", MON, { changeNote: null })])).errors.join("\n")).toMatch(/must include a short changeNote/);
    expect((await save(ctx, [nextDay("1", MON, { unassignedEvidence: null })])).errors.join("\n")).toMatch(/must include unassignedEvidence/);
    expect((await save(ctx, [nextDay("1", MON, { reasonCode: "QUALIFIED_FREE_WINDOW" })])).errors.join("\n")).toMatch(/uses reasonCode NEXT_AVAILABLE_BUSINESS_DAY/);
  });

  it("respects an absence on a future date only on that date", async () => {
    const ctx = setup([{ inspectorId: "ABC", date: MON }]);
    const monday = await save(ctx, [nextDay("1", MON)]);
    expect(monday.errors.join("\n")).toMatch(/ABC is recorded absent on 2026-09-28/);
    expect((await save(ctx, [nextDay("1", TUE)])).saved).toBe(true);
    expect((await save(ctx, [sameDay("2")])).saved).toBe(true);
    const schedules = await call(ctx, "get_inspector_schedules", { runId: "run-1", inspectorIds: ["ABC"], date: MON });
    expect(schedules).toMatchObject({ date: MON, inspectors: [{ inspectorId: "ABC", recordedAbsent: true, stops: [] }] });
    const tuesday = await call(ctx, "get_inspector_schedules", { runId: "run-1", inspectorIds: ["ABC"], date: TUE });
    expect(tuesday.inspectors[0].stops).toEqual([expect.objectContaining({ date: TUE, inspectionNo: "1", result: "rescheduled_next_available" })]);
  });

  it("accepts 'unassigned' with evidence when no safe slot exists in the five-day window, and rejects it without evidence", async () => {
    const ctx = setup();
    const unassigned = sameDay("1", {
      result: "unassigned",
      reasonCode: "UNASSIGNED_NO_SAFE_WINDOW",
      proposedDate: null,
      proposedInspectorId: null,
      startTime: null,
      endTime: null,
      travelMinutesBefore: 0,
      unassignedEvidence: {
        qualifiedInspectorsConsidered: ["ABC", "DEF"],
        availableWindowsChecked: ["Fri 25 Sep: all full", "Mon 28 Sep–Fri 2 Oct: ABC and DEF fully booked each day"],
      },
    });
    expect((await save(ctx, [unassigned])).saved).toBe(true);
    const noEvidence = await save(ctx, [{ ...unassigned, inspectionNo: "2", sourceRefs: ["INSP:2"], unassignedEvidence: null }]);
    expect(noEvidence.errors.join("\n")).toMatch(/must include unassignedEvidence/);
  });

  it("prevents overlap on a future date, but not between different days", async () => {
    const ctx = setup();
    const clash = await save(ctx, [nextDay("1", MON), nextDay("2", MON, { startTime: "08:40", endTime: "08:55", travelMinutesBefore: 0 })]);
    expect(clash.saved).toBe(false);
    expect(clash.errors[0]).toMatch(/ABC is double-booked on 2026-09-28: 1 occupies 08:00–08:45/);
    expect((await save(ctx, [nextDay("1", MON), nextDay("2", TUE), sameDay("3")])).saved).toBe(true);
  });
});

describe("absence recovery with future bookings", () => {
  beforeAll(() => {
    process.env.AZURE_AI_PROJECT_ENDPOINT = "https://res.services.ai.azure.com/api/projects/p";
    process.env.AZURE_AI_MODEL_DEPLOYMENT_NAME = "test-deployment";
    delete process.env.P2_AGENT_RUNTIME;
  });

  it("reopens a proposed future slot whose inspector is absent that day, and records absences across the window", async () => {
    const booked = [sameDay("1"), nextDay("2", MON), sameDay("3", { proposedInspectorId: "DEF", sourceRefs: ["INSP:3", "DISC:DEF"] })];
    const baseline: P2ScheduleRun = {
      ...run(),
      runId: "run-base",
      state: "completed",
      draftAssignments: booked as P2ScheduleRun["draftAssignments"],
      proposal: {
        runId: "run-base",
        scheduleDate: FRI,
        status: "proposed",
        assumptionsUsed: ["Shift"],
        absenceInputs: [],
        assignments: booked as P2ScheduleRun["draftAssignments"],
        inspectorSummary: [],
        unresolvedItems: [],
        comparisonSummary: { sameInspector: 0, changedInspector: 0, newlyAssigned: 0, unassigned: 0, notComparable: 3 },
      },
    };
    const repository = new P2Repository(
      createMemoryCollectionStore({
        p2_source_manifest: { workbookFileName: "w", workbookSha256: "x", importedAt: "t", sheets: [], scheduleDates: [{ date: FRI, inspectionCount: 3 }], dataChecks: [] },
        p2_assignment_logic_reference: { available: true, fileName: "l.js", content: "//", sha256: "y", importedAt: "t" },
        p2_poc_assumptions: PRE_SIMULATION_ASSUMPTIONS,
        p2_inspections: [inspection("1", 2), inspection("2", 3), inspection("3", 4)],
        p2_inspector_disciplines: [],
        p2_inspector_districts: [],
        p2_inspector_availability: [
          { id: "x1", inspectorId: "ABC", inspectorName: "ABC Name", date: MON, note: null, createdAt: "t" },
          { id: "x2", inspectorId: "DEF", inspectorName: "DEF Name", date: "2026-10-09", note: "outside window", createdAt: "t" },
        ],
        p2_schedule_proposals: [baseline],
        p2_supervisor_decisions: [{ id: "d", runId: "run-base", decision: "approved", note: null, decidedAt: "2026-09-25T07:00:00.000Z" }],
      }),
    );
    const revision = await createP2ScheduleRun(repository, FRI, { mode: "absence_revision" });
    // ABC keeps Friday's inspection 1 (not absent Friday); only Monday's proposed slot 2 is reopened.
    expect(revision.revisionScope?.affectedInspectionNos).toEqual(["2"]);
    expect(revision.absenceEntries.map((a) => a.date)).toEqual([MON]);
  });
});
