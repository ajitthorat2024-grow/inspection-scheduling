/** @jest-environment node */
import { PRE_SIMULATION_ASSUMPTIONS } from "@/server/p2/agent/test-assumptions";
import { executeP2Tool, P2_AGENT_TOOLS, type P2ToolContext } from "@/server/p2/agent/tools";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2Repository } from "@/server/p2/repository-core";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import type { P2Inspection, P2ScheduleRun } from "@/types/p2";

const DATE = "2026-09-23";

function inspection(no: string, row: number, overrides: Partial<P2Inspection> = {}): P2Inspection {
  return {
    id: no,
    sourceRef: { sheet: "Inspections Due", row },
    servProvCode: "MECKLENBURG",
    recordId: `REC-${no}`,
    recordType: "Building/Residential/Electrical/NA",
    recordTypeAlias: "Residential Electrical Permit",
    inspectionTeam: "Ren/Add/Garages 0 -40K Inspection Team",
    inspectionNo: no,
    inspectionType: "FI - Final Inspection",
    scheduleDate: DATE,
    scheduleDateRaw: "2026-09-23 00:00 (Excel date value)",
    scheduledStartTime: null,
    scheduledStartTimeRaw: null,
    currentInspectorName: "Current Person",
    siteAddress: "1 MAIN ST",
    siteCity: "CHARLOTTE",
    siteState: "NC",
    siteZip: "28202",
    parcelNumber: "12345678",
    inspectionDistrict: "125",
    normalisationNotes: [],
    ...overrides,
  };
}

function run(): P2ScheduleRun {
  const now = "2026-09-24T10:00:00.000Z";
  return {
    runId: "run-1",
    scheduleDate: DATE,
    createdAt: now,
    updatedAt: now,
    state: "agent_reviewing",
    errorMessage: null,
    previousRunId: null,
    assumptions: PRE_SIMULATION_ASSUMPTIONS,
    absenceEntries: [{ id: "a1", inspectorId: "ZED", inspectorName: "Zed Absent", date: DATE, note: "Sick", createdAt: now }],
    totalInspections: 2,
    batches: [],
    draftAssignments: [],
    draftUnresolvedItems: [],
    proposal: null,
    agent: { name: null, version: null, model: "gpt-5", conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
    log: [],
  };
}

/** A compact (v2) decision, exactly as the agent would send it. */
function decision(no: string, overrides: Record<string, unknown> = {}) {
  return {
    inspectionNo: no,
    result: "assigned",
    originalDate: DATE,
    proposedDate: DATE,
    changeNote: null,
    proposedInspectorId: "ABC",
    startTime: "08:30",
    endTime: "08:45",
    travelMinutesBefore: 30,
    requiredDiscipline: "Res Reno <40K - Electrical",
    reasonCode: "IN_DISTRICT_ASSIGNMENT",
    sourceRefs: [`INSP:${no}`, "DISC:ABC", "DISTRICT:125"],
    comparisonWithCurrentAssignment: "not_comparable",
    changeFromPreviousProposal: null,
    ...overrides,
  };
}

function setup(): P2ToolContext {
  const repository = new P2Repository(
    createMemoryCollectionStore({
      p2_inspections: [inspection("1", 2), inspection("2", 3, { inspectionDistrict: null }), inspection("9", 4, { scheduleDate: "2026-09-24" })],
      p2_inspector_disciplines: [
        { inspectorId: "ABC", inspectorName: "Ann Bee", discipline: "Res Reno <40K - Electrical", sourceRef: { sheet: "Inspector-Discipline", row: 2 } },
        { inspectorId: "ZED", inspectorName: "Zed Absent", discipline: "Res Reno <40K - Electrical", sourceRef: { sheet: "Inspector-Discipline", row: 3 } },
      ],
      p2_inspector_districts: [
        { inspectorId: "ABC", inspectorName: "Ann Bee", district: "125", sourceRef: { sheet: "Inspector-District", row: 2 } },
        { inspectorId: "ZED", inspectorName: "Zed Absent", district: "7", sourceRef: { sheet: "Inspector-District", row: 3 } },
      ],
      p2_poc_assumptions: PRE_SIMULATION_ASSUMPTIONS,
      p2_schedule_proposals: [run()],
    }),
  );
  return { repository, runId: "run-1", scheduleDate: DATE };
}

async function call(ctx: P2ToolContext, name: string, args: unknown) {
  return JSON.parse((await executeP2Tool(name, JSON.stringify(args), ctx)).output);
}

describe("P2 agent tool definitions", () => {
  it("gives the agent no way to approve, reject, or publish its own schedule", () => {
    const names = P2_AGENT_TOOLS.map((t) => t.name);
    expect(names).not.toContain("save_supervisor_decision");
    for (const name of names) expect(name).not.toMatch(/decision|approve|reject|publish|accela|notify/i);
    expect(names.filter((n) => !n.startsWith("get_") && n !== "find_qualified_inspectors")).toEqual([
      "save_schedule_proposal_batch",
      "save_schedule_proposal",
    ]);
  });

  it("uses strict schemas where every property is required", () => {
    const check = (schema: Record<string, unknown>) => {
      if (schema.type === "object" || (Array.isArray(schema.type) && schema.type.includes("object"))) {
        const props = Object.keys((schema.properties as object) ?? {});
        expect(schema.additionalProperties).toBe(false);
        expect([...(schema.required as string[])].sort()).toEqual(props.sort());
        Object.values(schema.properties as Record<string, Record<string, unknown>>).forEach(check);
      }
      if (schema.items) check(schema.items as Record<string, unknown>);
    };
    for (const tool of P2_AGENT_TOOLS) {
      expect(tool.strict).toBe(true);
      check(tool.parameters as Record<string, unknown>);
    }
  });
});

describe("read tools", () => {
  it("returns inspections for the run's date with row references but without the current inspector", async () => {
    const ctx = setup();
    const result = await call(ctx, "get_inspections_for_date", { date: DATE, offset: 0, limit: 50 });
    expect(result.total).toBe(2);
    expect(result.inspections[0].sourceRow).toBe("Inspections Due row 2");
    expect(result.inspections[0]).not.toHaveProperty("currentInspectorName");
    expect(result.inspections[1].inspectionDistrict).toBeNull();
  });

  it("refuses data for another date and reports errors instead of throwing", async () => {
    const ctx = setup();
    expect((await call(ctx, "get_inspections_for_date", { date: "2026-09-24", offset: 0, limit: 5 })).error).toMatch(/This run is for/);
    expect(JSON.parse((await executeP2Tool("get_inspector_disciplines", "not json", ctx)).output).error).toBeDefined();
    expect((await call(ctx, "no_such_tool", {})).error).toMatch(/Unknown tool/);
  });

  it("returns every requested inspector's rows — absent inspectors are not filtered out by code", async () => {
    const ctx = setup();
    const disciplines = await call(ctx, "get_inspector_disciplines", { discipline: null, inspectorIds: ["ABC", "ZED"], cursor: null });
    expect(disciplines.rows.map((r: { inspectorId: string }) => r.inspectorId)).toEqual(["ABC", "ZED"]);
    const districts = await call(ctx, "get_inspector_districts", { inspectorIds: ["ZED", "NOPE"] });
    expect(districts.inspectors).toEqual([{ inspectorId: "ZED", inspectorName: "Zed Absent", districts: [{ district: "7", sourceRow: 3 }] }]);
    expect(districts.requestedIdsWithNoDistrictRows).toEqual(["NOPE"]);
    // Never the whole sheet in one call: it would exceed a deployment's per-minute token quota.
    expect((await call(ctx, "get_inspector_districts", { inspectorIds: null })).error).toMatch(/inspectorIds must list 1–40/);
    expect((await call(ctx, "get_inspector_districts", { inspectorIds: Array.from({ length: 41 }, (_, i) => `I${i}`) })).error).toMatch(/1–40/);
    expect((await call(ctx, "get_absent_inspectors", { date: DATE })).absentInspectors[0].inspectorId).toBe("ZED");
  });

  it("looks up only the inspections and inspectors the agent names", async () => {
    const ctx = setup();
    const byId = await call(ctx, "get_inspections_by_id", { inspectionNos: ["2", "404"] });
    expect(byId.inspections.map((i: { inspectionNo: string }) => i.inspectionNo)).toEqual(["2"]);
    expect(byId.notInThisRun).toEqual(["404"]);
    const profiles = await call(ctx, "get_inspector_profiles", { inspectorIds: ["ZED"] });
    expect(profiles.inspectors).toEqual([
      { inspectorId: "ZED", disciplines: [{ discipline: "Res Reno <40K - Electrical", sourceRow: 3 }], districts: [{ district: "7", sourceRow: 3 }] },
    ]);
    expect((await call(ctx, "get_inspector_profiles", { inspectorIds: [] })).error).toMatch(/must list/);
  });

  it("serves the current assignment only through the baseline tool", async () => {
    const ctx = setup();
    const baseline = await call(ctx, "get_current_assignment_baseline", { date: DATE, inspectionNos: ["2"] });
    expect(baseline.rows).toEqual([{ inspectionNo: "2", currentInspectorName: "Current Person", sourceRow: "Inspections Due row 3" }]);
  });
});

describe("save tools", () => {
  it("rejects decisions that cite unknown inspections, unknown inspectors, or source references that match no record", async () => {
    const ctx = setup();
    const result = await call(ctx, "save_schedule_proposal_batch", {
      runId: "run-1",
      assignments: [
        decision("404"),
        decision("1", { proposedInspectorId: "GHOST" }),
        decision("2", { sourceRefs: ["INSP:2", "DISTRICT:999", "DISC:NOBODY", "ABSENT:ABC"] }),
      ],
      unresolvedItems: [],
    });
    expect(result.saved).toBe(false);
    const errors = result.errors.join("\n");
    expect(errors).toMatch(/no inspection with this InspectionNo/);
    expect(errors).toMatch(/GHOST/);
    expect(errors).toMatch(/"DISTRICT:999" does not match/);
    expect(errors).toMatch(/"DISC:NOBODY" does not match/);
    expect(errors).toMatch(/"ABSENT:ABC" does not match/);
    expect((await ctx.repository.getRun("run-1"))?.draftAssignments).toEqual([]);
  });

  it("stores the agent's decisions exactly as given", async () => {
    const ctx = setup();
    const d = decision("1");
    const result = await call(ctx, "save_schedule_proposal_batch", { runId: "run-1", assignments: [d], unresolvedItems: [] });
    expect(result).toMatchObject({ saved: true, savedCount: 1, totalInspections: 2 });
    expect((await ctx.repository.getRun("run-1"))?.draftAssignments).toEqual([d]);
  });

  it("rejects (never reassigns) a decision naming an inspector recorded absent, returning it to the agent", async () => {
    const ctx = setup();
    const d = decision("1", { proposedInspectorId: "ZED", sourceRefs: ["INSP:1", "DISC:ZED"] });
    const result = await call(ctx, "save_schedule_proposal_batch", { runId: "run-1", assignments: [d], unresolvedItems: [] });
    expect(result.saved).toBe(false);
    expect(result.errors.join("\n")).toMatch(/ZED is recorded absent/);
    expect((await ctx.repository.getRun("run-1"))?.draftAssignments).toEqual([]);
  });

  it("lets the agent replace an earlier decision, dropping that decision's old unresolved items", async () => {
    const ctx = setup();
    const unresolved = decision("2", {
      result: "needs_clarification",
      reasonCode: "NEEDS_SOURCE_CLARIFICATION",
      proposedInspectorId: null,
      proposedDate: null,
      startTime: null,
      endTime: null,
      travelMinutesBefore: 0,
      sourceRefs: ["INSP:2"],
    });
    await call(ctx, "save_schedule_proposal_batch", {
      runId: "run-1",
      assignments: [unresolved],
      unresolvedItems: [{ inspectionNo: "2", issue: "No district", requiredClientInput: "Confirm the district" }],
    });
    const second = await call(ctx, "save_schedule_proposal_batch", {
      runId: "run-1",
      assignments: [
        {
          ...unresolved,
          result: "unassigned",
          reasonCode: "UNASSIGNED_NO_SAFE_WINDOW",
          unassignedEvidence: { qualifiedInspectorsConsidered: ["ABC"], availableWindowsChecked: ["ABC 08:00-15:00: fully booked"] },
        },
      ],
      unresolvedItems: [{ inspectionNo: "2", issue: "No district in source", requiredClientInput: "Supply InspectionDistrict" }],
    });
    expect(second.replaced).toEqual(["2"]);
    const stored = await ctx.repository.getRun("run-1");
    expect(stored?.draftAssignments).toHaveLength(1);
    expect(stored?.draftUnresolvedItems).toEqual([
      { inspectionNo: "2", issue: "No district in source", requiredClientInput: "Supply InspectionDistrict" },
    ]);

    const draft = await call(ctx, "get_schedule_draft", { runId: "run-1" });
    expect(draft.remainingInspectionNos).toEqual(["1"]);
    expect(draft.notAssigned).toEqual([{ inspectionNo: "2", result: "unassigned", requiredDiscipline: "Res Reno <40K - Electrical" }]);
  });

  it("only finalises once every inspection has a saved decision, and keeps the draft assignments unaltered", async () => {
    const ctx = setup();
    const final = {
      runId: "run-1",
      status: "proposed",
      assumptionsUsed: ["Shift 08:00–15:00"],
      absenceInputs: [],
      inspectorSummary: [],
      unresolvedItems: [{ inspectionNo: null, issue: "General", requiredClientInput: "Confirm" }],
      comparisonSummary: { sameInspector: 0, changedInspector: 0, newlyAssigned: 0, unassigned: 0, notComparable: 2 },
    };
    await call(ctx, "save_schedule_proposal_batch", { runId: "run-1", assignments: [decision("1")], unresolvedItems: [] });
    const early = await call(ctx, "save_schedule_proposal", final);
    expect(early).toMatchObject({ saved: false, missingInspectionNos: ["2"] });

    const d2 = decision("2", { startTime: "09:30", endTime: "09:45" });
    await call(ctx, "save_schedule_proposal_batch", { runId: "run-1", assignments: [d2], unresolvedItems: [] });
    expect(await call(ctx, "save_schedule_proposal", final)).toEqual({ saved: true, status: "proposed" });

    const stored = await ctx.repository.getRun("run-1");
    expect(stored?.proposal?.assignments).toEqual([decision("1"), d2]);
    expect(stored?.proposal?.unresolvedItems).toEqual(final.unresolvedItems);
  });

  it("rejects a final summary whose comparison counts don't match the agent's own items, saving nothing", async () => {
    const ctx = setup();
    await call(ctx, "save_schedule_proposal_batch", {
      runId: "run-1",
      assignments: [decision("1"), decision("2", { startTime: "09:30", endTime: "09:45", comparisonWithCurrentAssignment: "same" })],
      unresolvedItems: [],
    });
    const result = await call(ctx, "save_schedule_proposal", {
      runId: "run-1",
      status: "proposed",
      assumptionsUsed: ["Shift 08:00–15:00"],
      absenceInputs: [],
      inspectorSummary: [],
      unresolvedItems: [],
      comparisonSummary: { sameInspector: 0, changedInspector: 0, newlyAssigned: 0, unassigned: 0, notComparable: 2 },
    });
    expect(result.saved).toBe(false);
    expect(result.errors.join("\n")).toMatch(/sameInspector is 0, but 1/);
    expect(result.errors.join("\n")).toMatch(/notComparable is 2, but 1/);
    expect((await ctx.repository.getRun("run-1"))?.proposal).toBeNull();
  });

  it("rejects a runId other than the current run", async () => {
    const ctx = setup();
    expect((await call(ctx, "get_schedule_draft", { runId: "other" })).error).toMatch(/Unknown runId/);
  });
});

describe("POC scope exclusions", () => {
  /** A run whose scope snapshot excludes inspection 2 (a capacity exception). */
  async function scopedSetup() {
    const ctx = setup();
    await ctx.repository.updateRun("run-1", (r) => ({
      ...r,
      totalInspections: 1,
      pocScope: { manifestVersion: 1, sourceInspectionCount: 2, excludedInspectionNos: ["2"] },
    }));
    return ctx;
  }

  it("does not send excluded inspections to the agent, while the source records stay intact", async () => {
    const ctx = await scopedSetup();
    const page = await call(ctx, "get_inspections_for_date", { date: DATE, offset: 0, limit: 50 });
    expect(page.inspections.map((i: { inspectionNo: string }) => i.inspectionNo)).toEqual(["1"]);
    expect((await call(ctx, "get_inspections_by_id", { inspectionNos: ["2"] })).notInThisRun).toEqual(["2"]);
    expect((await call(ctx, "get_current_assignment_baseline", { date: DATE, inspectionNos: null })).rows).toHaveLength(1);
    expect((await ctx.repository.getInspectionsForDate(DATE)).map((i) => i.inspectionNo)).toEqual(["1", "2"]);
  });

  it("rejects a decision for an excluded inspection and finalises without it", async () => {
    const ctx = await scopedSetup();
    const rejected = await call(ctx, "save_schedule_proposal_batch", { runId: "run-1", assignments: [decision("2")], unresolvedItems: [] });
    expect(rejected.errors.join("\n")).toMatch(/excluded from the POC scheduling scope/);
    await call(ctx, "save_schedule_proposal_batch", { runId: "run-1", assignments: [decision("1")], unresolvedItems: [] });
    expect((await call(ctx, "get_schedule_draft", { runId: "run-1" })).remainingInspectionNos).toEqual([]);
    const final = await call(ctx, "save_schedule_proposal", {
      runId: "run-1",
      status: "proposed",
      assumptionsUsed: ["Shift 08:00–15:00"],
      absenceInputs: [],
      inspectorSummary: [],
      unresolvedItems: [],
      comparisonSummary: { sameInspector: 0, changedInspector: 0, newlyAssigned: 0, unassigned: 0, notComparable: 1 },
    });
    expect(final).toEqual({ saved: true, status: "proposed" });
  });
});

describe("overlap consistency guardrail", () => {
  // decision("1") is ABC 08:30–08:45 with 30 min travel, so it occupies 08:00–08:45.
  const save = (ctx: P2ToolContext, assignments: unknown[]) => call(ctx, "save_schedule_proposal_batch", { runId: "run-1", assignments, unresolvedItems: [] });

  it("rejects a batch that double-books an inspector within the batch, naming both inspections and times, and saves nothing", async () => {
    const ctx = setup();
    const result = await save(ctx, [decision("1"), decision("2", { startTime: "08:40", endTime: "08:55", travelMinutesBefore: 0 })]);
    expect(result.saved).toBe(false);
    expect(result.errors).toEqual([
      "ABC is double-booked on 2026-09-23: 1 occupies 08:00–08:45 (30 min travel + 08:30–08:45) and 2 occupies 08:40–08:55 (0 min travel + 08:40–08:55). Change one of your decisions so they do not overlap.",
    ]);
    expect((await ctx.repository.getRun("run-1"))?.draftAssignments).toEqual([]);
  });

  it("rejects a decision whose travel overlaps a decision saved in an earlier batch", async () => {
    const ctx = setup();
    expect((await save(ctx, [decision("1")])).saved).toBe(true);
    // 09:00–09:15 with 30 min travel occupies 08:30–09:15, overlapping 1's 08:00–08:45.
    const result = await save(ctx, [decision("2", { startTime: "09:00", endTime: "09:15", travelMinutesBefore: 30 })]);
    expect(result.saved).toBe(false);
    expect(result.errors[0]).toMatch(/ABC is double-booked on 2026-09-23: 1 occupies 08:00–08:45 .* and 2 occupies 08:30–09:15/);
    expect((await ctx.repository.getRun("run-1"))?.draftAssignments.map((a) => a.inspectionNo)).toEqual(["1"]);
  });

  it("accepts adjacent visits whose windows only touch", async () => {
    const ctx = setup();
    expect((await save(ctx, [decision("1")])).saved).toBe(true);
    // Travel starts 08:45, exactly when 1 ends.
    expect((await save(ctx, [decision("2", { startTime: "09:15", endTime: "09:30", travelMinutesBefore: 30 })])).saved).toBe(true);
  });

  it("treats an LRI visit's window as the inspection only (zero travel)", async () => {
    const ctx = setup();
    expect((await save(ctx, [decision("1"), decision("2", { startTime: "08:45", endTime: "09:00", travelMinutesBefore: 0, reasonCode: "QUALIFIED_FREE_WINDOW" })])).saved).toBe(true);
    const ctx2 = setup();
    const clash = await save(ctx2, [decision("1"), decision("2", { startTime: "08:44", endTime: "08:59", travelMinutesBefore: 0 })]);
    expect(clash.errors[0]).toMatch(/2 occupies 08:44–08:59 \(0 min travel/);
  });

  it("does not count a re-saved inspection against its own earlier decision", async () => {
    const ctx = setup();
    await save(ctx, [decision("1")]);
    expect((await save(ctx, [decision("1", { startTime: "08:35", endTime: "08:50" })])).saved).toBe(true);
  });

  it("refuses to finalise a draft that double-books an inspector", async () => {
    const ctx = setup();
    await ctx.repository.updateRun("run-1", (r) => ({
      ...r,
      draftAssignments: [decision("1"), decision("2", { startTime: "08:40", endTime: "08:55", travelMinutesBefore: 0 })] as P2ScheduleRun["draftAssignments"],
    }));
    const result = await call(ctx, "save_schedule_proposal", {
      runId: "run-1",
      status: "proposed",
      assumptionsUsed: ["Shift 08:00–15:00"],
      absenceInputs: [],
      inspectorSummary: [],
      unresolvedItems: [],
      comparisonSummary: { sameInspector: 0, changedInspector: 0, newlyAssigned: 0, unassigned: 0, notComparable: 2 },
    });
    expect(result.saved).toBe(false);
    expect(result.errors[0]).toMatch(/ABC is double-booked/);
    expect((await ctx.repository.getRun("run-1"))?.proposal).toBeNull();
  });
});

