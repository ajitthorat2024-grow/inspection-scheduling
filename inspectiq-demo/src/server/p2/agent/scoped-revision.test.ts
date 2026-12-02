/** @jest-environment node */
import { PRE_SIMULATION_ASSUMPTIONS } from "@/server/p2/agent/test-assumptions";
import Anthropic from "@anthropic-ai/sdk";
import type { AnthropicFoundry } from "@anthropic-ai/foundry-sdk";
import { ClaudeTurnRunner } from "@/server/p2/agent/claude-runtime";
import { createP2ScheduleRun, parseRunMode } from "@/server/p2/agent/scheduling-agent";
import { buildCapacityScope, CAPACITY_EXCEPTION_REASON } from "@/server/p2/scope/capacity-exclusions";
import { executeP2Tool, type P2ToolContext } from "@/server/p2/agent/tools";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2Repository } from "@/server/p2/repository-core";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import type { P2Inspection, P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

const DATE = "2026-09-23";
const DISC = "Res Reno <40K - Electrical";

function inspection(no: string, row: number): P2Inspection {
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
    scheduleDateRaw: null,
    scheduledStartTime: null,
    scheduledStartTimeRaw: null,
    currentInspectorName: "Current Person",
    siteAddress: null,
    siteCity: null,
    siteState: null,
    siteZip: null,
    parcelNumber: null,
    inspectionDistrict: "125",
    normalisationNotes: [],
  };
}

function item(no: string, inspector: string | null, start: string | null, overrides: Partial<P2ProposedAssignment> = {}): P2ProposedAssignment {
  const assigned = inspector !== null;
  const plus15 = (t: string) => {
    const total = Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + 15;
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  };
  const end = start ? plus15(start) : null;
  return {
    inspectionNo: no,
    requiredDiscipline: DISC,
    originalDate: DATE,
    proposedDate: assigned ? DATE : null,
    changeNote: null,
    proposedInspectorId: inspector,
    startTime: assigned ? start : null,
    endTime: assigned ? end : null,
    travelMinutesBefore: assigned ? 30 : 0,
    result: assigned ? "assigned" : "needs_clarification",
    reasonCode: assigned ? "QUALIFIED_FREE_WINDOW" : "NEEDS_SOURCE_CLARIFICATION",
    sourceRefs: [`INSP:${no}`],
    comparisonWithCurrentAssignment: "changed",
    changeFromPreviousProposal: assigned ? null : null,
    ...overrides,
  };
}

// Baseline: 1 and 2 belong to ZED (absent later); 3 to ABC; 4 unresolved.
const BASELINE_ITEMS = [item("1", "ZED", "08:30"), item("2", "ZED", "09:15"), item("3", "ABC", "08:30"), item("4", null, null)];

function baselineRun(): P2ScheduleRun {
  const t = "2026-09-24T09:00:00.000Z";
  return {
    runId: "run-base",
    scheduleDate: DATE,
    createdAt: t,
    updatedAt: t,
    state: "completed",
    errorMessage: null,
    mode: "initial",
    previousRunId: null,
    assumptions: PRE_SIMULATION_ASSUMPTIONS,
    absenceEntries: [],
    totalInspections: 4,
    batches: [],
    draftAssignments: BASELINE_ITEMS,
    draftUnresolvedItems: [],
    proposal: {
      runId: "run-base",
      scheduleDate: DATE,
      status: "needs_clarification",
      assumptionsUsed: ["Shift 08:00–15:00"],
      absenceInputs: [],
      assignments: BASELINE_ITEMS,
      inspectorSummary: [
        { inspectorId: "ZED", inspectorName: "ZED Name", assignedInspectionCount: 2, plannedWorkMinutes: 30, plannedTravelMinutes: 60, totalPlannedMinutes: 90, withinShift: true },
        { inspectorId: "ABC", inspectorName: "ABC Name", assignedInspectionCount: 1, plannedWorkMinutes: 15, plannedTravelMinutes: 30, totalPlannedMinutes: 45, withinShift: true },
      ],
      unresolvedItems: [
        { inspectionNo: "4", issue: "No district", requiredClientInput: "Supply district" },
        { inspectionNo: "1", issue: "Old note on 1", requiredClientInput: "n/a" },
      ],
      comparisonSummary: { sameInspector: 0, changedInspector: 4, newlyAssigned: 0, unassigned: 0, notComparable: 0 },
    },
    agent: { name: null, version: null, model: "m", conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
    log: [],
  };
}

function repo(opts: { approve?: boolean; rejectAfter?: boolean; absent?: boolean } = {}) {
  const { approve = true, rejectAfter = false, absent = true } = opts;
  return new P2Repository(
    createMemoryCollectionStore({
      p2_source_manifest: {
        workbookFileName: "w.xlsx",
        workbookSha256: "x",
        importedAt: "2026-09-24T08:00:00.000Z",
        sheets: [],
        scheduleDates: [{ date: DATE, inspectionCount: 4 }],
        dataChecks: [],
      },
      p2_assignment_logic_reference: { available: true, fileName: "logic.js", content: "// ref", sha256: "y", importedAt: "t" },
      p2_poc_assumptions: PRE_SIMULATION_ASSUMPTIONS,
      p2_inspections: ["1", "2", "3", "4"].map((no, i) => inspection(no, i + 2)),
      p2_inspector_disciplines: ["ABC", "DEF", "ZED"].map((id, i) => ({
        inspectorId: id,
        inspectorName: `${id} Name`,
        discipline: DISC,
        sourceRef: { sheet: "Inspector-Discipline", row: i + 2 },
      })).concat([{ inspectorId: "OTH", inspectorName: "OTH Name", discipline: "Commercial - Building", sourceRef: { sheet: "Inspector-Discipline", row: 9 } }]),
      p2_inspector_districts: [
        { inspectorId: "ABC", inspectorName: "ABC Name", district: "125", sourceRef: { sheet: "Inspector-District", row: 2 } },
        { inspectorId: "DEF", inspectorName: "DEF Name", district: "7", sourceRef: { sheet: "Inspector-District", row: 3 } },
        { inspectorId: "ZED", inspectorName: "ZED Name", district: "125", sourceRef: { sheet: "Inspector-District", row: 4 } },
      ],
      p2_inspector_availability: absent
        ? [{ id: "a1", inspectorId: "ZED", inspectorName: "ZED Name", date: DATE, note: "Sick", createdAt: "2026-09-24T09:30:00.000Z" }]
        : [],
      p2_schedule_proposals: [baselineRun()],
      p2_supervisor_decisions: [
        ...(approve ? [{ id: "d1", runId: "run-base", decision: "approved" as const, note: null, decidedAt: "2026-09-24T09:10:00.000Z" }] : []),
        ...(rejectAfter ? [{ id: "d2", runId: "run-base", decision: "rejected" as const, note: "Withdrawn", decidedAt: "2026-09-24T09:20:00.000Z" }] : []),
      ],
    }),
  );
}

beforeAll(() => {
  process.env.AZURE_AI_PROJECT_ENDPOINT = "https://res.services.ai.azure.com/api/projects/p";
  process.env.AZURE_AI_MODEL_DEPLOYMENT_NAME = "test-deployment";
  delete process.env.P2_AGENT_RUNTIME;
});

async function scopedRun() {
  const repository = repo();
  const run = await createP2ScheduleRun(repository, DATE);
  const ctx: P2ToolContext = { repository, runId: run.runId, scheduleDate: DATE };
  const call = async (name: string, args: unknown) => JSON.parse((await executeP2Tool(name, JSON.stringify(args), ctx)).output);
  return { repository, run, ctx, call };
}

describe("creating a scoped absence revision", () => {
  it("uses the approved baseline, reopens only the absent inspector's inspections, and carries everything else forward verbatim", async () => {
    const { run } = await scopedRun();
    expect(run.mode).toBe("absence_revision");
    expect(run.previousRunId).toBe("run-base");
    expect(run.revisionScope).toMatchObject({ kind: "absence", baselineRunId: "run-base", absentInspectorIds: ["ZED"], affectedInspectionNos: ["1", "2"] });
    expect(run.draftAssignments).toEqual([BASELINE_ITEMS[2], BASELINE_ITEMS[3]]);
    expect(run.draftAssignments.some((a) => a.proposedInspectorId === "ZED")).toBe(false);
    expect(run.draftUnresolvedItems).toEqual([{ inspectionNo: "4", issue: "No district", requiredClientInput: "Supply district" }]);
  });

  it("needs a supervisor approval: without one (or after a later rejection) it falls back to an initial run, and an explicit scoped request fails", async () => {
    expect((await createP2ScheduleRun(repo({ approve: false }), DATE)).mode).toBe("initial");
    expect((await createP2ScheduleRun(repo({ rejectAfter: true }), DATE)).mode).toBe("initial");
    await expect(createP2ScheduleRun(repo({ approve: false }), DATE, { mode: "absence_revision" })).rejects.toThrow(/Approve an initial proposal before testing absence recovery/);
    await expect(createP2ScheduleRun(repo({ absent: false }), DATE, { mode: "absence_revision" })).rejects.toThrow(/No inspector is marked absent/);
    expect((await createP2ScheduleRun(repo(), DATE, { mode: "initial" })).mode).toBe("initial");
  });
});

describe("scoped retrieval: only affected inspections and the candidates the agent names", () => {
  it("get_revision_scope returns only the affected inspections with their baseline decisions", async () => {
    const { run, call } = await scopedRun();
    const scope = await call("get_revision_scope", { runId: run.runId });
    expect(scope.affectedInspections.map((i: { inspectionNo: string }) => i.inspectionNo)).toEqual(["1", "2"]);
    expect(scope.affectedInspections[0].baselineDecision).toMatchObject({ proposedInspectorId: "ZED", startTime: "08:30" });
    expect(scope.remainingAffectedInspectionNos).toEqual(["1", "2"]);
    expect(scope.carriedForwardUnchanged).toBe(2);
  });

  it("refuses whole-date reads during a scoped revision", async () => {
    const { run, call } = await scopedRun();
    expect((await call("get_inspections_for_date", { date: DATE, offset: 0, limit: 50 })).error).toMatch(/not used in a scoped/);
    expect((await call("get_schedule_draft", { runId: run.runId })).error).toMatch(/not used in a scoped/);
    expect((await call("get_inspector_disciplines", {})).error).toMatch(/not used in a scoped/);
    expect((await call("get_previous_proposal", { date: DATE })).error).toMatch(/not used in a scoped/);
    expect((await call("get_inspector_districts", { inspectorIds: null })).error).toMatch(/inspectorIds must list 1–40/);
    expect((await call("get_current_assignment_baseline", { date: DATE, inspectionNos: ["3"] })).error).toMatch(/only for affected/);
    expect((await call("get_current_assignment_baseline", { date: DATE, inspectionNos: ["1"] })).rows).toHaveLength(1);
  });

  it("find_qualified_inspectors returns only that discipline's inspectors, flagged — not ranked or filtered further", async () => {
    const { call } = await scopedRun();
    const result = await call("find_qualified_inspectors", { discipline: DISC, district: "125" });
    expect(result.inspectors).toEqual([
      { inspectorId: "ABC", inspectorName: "ABC Name", disciplineRow: 2, coversDistrict: true, districtRow: 2, recordedAbsentDates: [] },
      { inspectorId: "DEF", inspectorName: "DEF Name", disciplineRow: 3, coversDistrict: false, districtRow: null, recordedAbsentDates: [] },
      { inspectorId: "ZED", inspectorName: "ZED Name", disciplineRow: 4, coversDistrict: true, districtRow: 4, recordedAbsentDates: [DATE] },
    ]);
  });

  it("get_inspector_schedules returns stops for only the requested candidates", async () => {
    const { run, call } = await scopedRun();
    const result = await call("get_inspector_schedules", { runId: run.runId, inspectorIds: ["ABC", "DEF"] });
    expect(result.inspectors).toEqual([
      { inspectorId: "ABC", inspectorName: "ABC Name", stops: [expect.objectContaining({ date: DATE, inspectionNo: "3", startTime: "08:30" })], recordedAbsent: false },
      { inspectorId: "DEF", inspectorName: null, stops: [], recordedAbsent: false },
    ]);
  });
});

describe("scoped revision saves", () => {
  it("keeps unrelated inspections unchanged unless a specific safety reason is recorded", async () => {
    const { run, repository, call } = await scopedRun();
    const unrelated = item("3", "ABC", "10:00");
    const rejected = await call("save_schedule_proposal_batch", { runId: run.runId, assignments: [unrelated], unresolvedItems: [] });
    expect(rejected.saved).toBe(false);
    expect(rejected.errors.join("\n")).toMatch(/outside this revision's scope/);
    expect((await repository.getRun(run.runId))?.draftAssignments.find((a) => a.inspectionNo === "3")).toEqual(BASELINE_ITEMS[2]);

    const withReason = { ...unrelated, changeFromPreviousProposal: "Moved to 10:00: the 08:30 slot is needed for the reassigned fixed-time visit." };
    expect((await call("save_schedule_proposal_batch", { runId: run.runId, assignments: [withReason], unresolvedItems: [] })).saved).toBe(true);
  });

  it("requires an explanation for every changed inspection and never accepts the absent inspector", async () => {
    const { run, call } = await scopedRun();
    const noExplanation = item("1", "ABC", "10:00");
    expect((await call("save_schedule_proposal_batch", { runId: run.runId, assignments: [noExplanation], unresolvedItems: [] })).errors.join("\n")).toMatch(
      /explain the change/,
    );
    const toAbsent = item("1", "ZED", "08:30", { changeFromPreviousProposal: "Kept." });
    expect((await call("save_schedule_proposal_batch", { runId: run.runId, assignments: [toAbsent], unresolvedItems: [] })).errors.join("\n")).toMatch(
      /ZED is recorded absent/,
    );
    const ok = item("1", "ABC", "10:00", { changeFromPreviousProposal: "ZED is absent; ABC covers district 125 and is free at 10:00." });
    expect((await call("save_schedule_proposal_batch", { runId: run.runId, assignments: [ok], unresolvedItems: [] })).saved).toBe(true);
  });

  it("finalises with the baseline's inspector summary carried forward except for inspectors the agent updates", async () => {
    const { run, repository, call } = await scopedRun();
    const decided = [
      item("1", "ABC", "10:00", { changeFromPreviousProposal: "ZED absent; moved to ABC." }),
      item("2", "ABC", "10:45", { changeFromPreviousProposal: "ZED absent; moved to ABC." }),
    ];
    expect((await call("save_schedule_proposal_batch", { runId: run.runId, assignments: decided, unresolvedItems: [] })).saved).toBe(true);
    const final = await call("save_schedule_proposal", {
      runId: run.runId,
      status: "needs_clarification",
      assumptionsUsed: ["Shift 08:00–15:00"],
      absenceInputs: [{ inspectorId: "ZED", inspectorName: "ZED Name", date: DATE, note: "Sick" }],
      inspectorSummary: [
        { inspectorId: "ZED", inspectorName: "ZED Name", assignedInspectionCount: 0, plannedWorkMinutes: 0, plannedTravelMinutes: 0, totalPlannedMinutes: 0, withinShift: true },
        { inspectorId: "ABC", inspectorName: "ABC Name", assignedInspectionCount: 3, plannedWorkMinutes: 45, plannedTravelMinutes: 90, totalPlannedMinutes: 135, withinShift: true },
      ],
      unresolvedItems: [],
      comparisonSummary: { sameInspector: 0, changedInspector: 4, newlyAssigned: 0, unassigned: 0, notComparable: 0 },
    });
    expect(final).toEqual({ saved: true, status: "needs_clarification" });
    const proposal = (await repository.getRun(run.runId))?.proposal;
    expect(proposal?.assignments.find((a) => a.inspectionNo === "3")).toEqual(BASELINE_ITEMS[2]);
    expect(proposal?.inspectorSummary.map((s) => [s.inspectorId, s.assignedInspectionCount])).toEqual([
      ["ZED", 0],
      ["ABC", 3],
    ]);
    expect(proposal?.assignments.some((a) => a.proposedInspectorId === "ZED")).toBe(false);
  });
});

describe("duplicate stream retries cannot create duplicate decisions", () => {
  const batch = (runId: string) => ({
    runId,
    assignments: [item("1", "ABC", "10:00", { changeFromPreviousProposal: "ZED absent; moved to ABC." })],
    unresolvedItems: [],
  });

  it("re-sending the same save leaves one decision per inspection", async () => {
    const { run, repository, call } = await scopedRun();
    await call("save_schedule_proposal_batch", batch(run.runId));
    const again = await call("save_schedule_proposal_batch", batch(run.runId));
    expect(again.replaced).toEqual(["1"]);
    const draft = (await repository.getRun(run.runId))?.draftAssignments ?? [];
    expect(draft.filter((a) => a.inspectionNo === "1")).toHaveLength(1);
    expect(new Set(draft.map((a) => a.inspectionNo)).size).toBe(draft.length);
  });

  it("a stream cut off and resent executes the tool call only once", async () => {
    const { run, repository, ctx } = await scopedRun();
    const responses: (() => Anthropic.Message)[] = [
      () => {
        throw new TypeError("terminated");
      },
      () =>
        ({
          id: "m1",
          type: "message",
          role: "assistant",
          model: "claude-opus-5",
          content: [{ type: "tool_use", id: "t1", name: "save_schedule_proposal_batch", input: batch(run.runId) }],
          stop_reason: "tool_use",
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 },
        }) as unknown as Anthropic.Message,
      () =>
        ({
          id: "m2",
          type: "message",
          role: "assistant",
          model: "claude-opus-5",
          content: [{ type: "text", text: "Saved." }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 },
        }) as unknown as Anthropic.Message,
    ];
    const client = {
      messages: { stream: () => ({ finalMessage: async () => (responses.shift() as () => Anthropic.Message)() }) },
    } as unknown as AnthropicFoundry;
    const deps = { appendLog: (log: P2ScheduleRun["log"], ...m: string[]) => [...log, ...m.map((message) => ({ at: "t", message }))], retryDelayMs: () => 0, maxAttempts: 3 };

    await new ClaudeTurnRunner(client, { resource: "r", deployment: "claude-opus-5", effort: "high" }, repository, ctx, deps).run("Task");

    const stored = await repository.getRun(run.runId);
    expect(stored?.batches).toHaveLength(1);
    expect(stored?.draftAssignments.filter((a) => a.inspectionNo === "1")).toHaveLength(1);
  });
});

describe("unassigned review", () => {
  async function reviewSetup() {
    const repository = repo({ approve: false, absent: false });
    // Baseline leaves inspection 2 unassigned (with evidence); 1 and 3 assigned; 4 needs clarification.
    await repository.updateRun("run-base", (r) => {
      const proposal = r.proposal as NonNullable<P2ScheduleRun["proposal"]>;
      const assignments = proposal.assignments.map((a) =>
        a.inspectionNo === "2"
          ? {
              ...a,
              result: "unassigned" as const,
              reasonCode: "UNASSIGNED_NO_SAFE_WINDOW" as const,
              proposedInspectorId: null,
              proposedDate: null,
              startTime: null,
              endTime: null,
              travelMinutesBefore: 0,
              unassignedEvidence: { qualifiedInspectorsConsidered: ["ABC"], availableWindowsChecked: ["ABC full"] },
            }
          : a,
      );
      return { ...r, proposal: { ...proposal, assignments } };
    });
    const run = await createP2ScheduleRun(repository, DATE, { mode: "unassigned_review", baselineRunId: "run-base" });
    const ctx: P2ToolContext = { repository, runId: run.runId, scheduleDate: DATE };
    const call = async (name: string, args: unknown) => JSON.parse((await executeP2Tool(name, JSON.stringify(args), ctx)).output);
    return { repository, run, call };
  }

  it("reopens only the baseline's unassigned inspections, needs no approval, and is never chosen automatically", async () => {
    const { run } = await reviewSetup();
    expect(run.mode).toBe("unassigned_review");
    expect(run.revisionScope).toMatchObject({
      kind: "unassigned_review",
      baselineRunId: "run-base",
      baselineApprovedAt: null,
      affectedInspectionNos: ["2"],
    });
    expect(run.draftAssignments.map((a) => a.inspectionNo)).toEqual(["1", "3", "4"]);
    expect((await createP2ScheduleRun(repo({ approve: false, absent: false }), DATE)).mode).toBe("initial");
  });

  it("reads only the reopened inspections and refuses whole-date reads", async () => {
    const { run, call } = await reviewSetup();
    const scope = await call("get_revision_scope", { runId: run.runId });
    expect(scope.scopeKind).toBe("unassigned_review");
    expect(scope.affectedInspections.map((i: { inspectionNo: string }) => i.inspectionNo)).toEqual(["2"]);
    expect(scope.affectedInspections[0].baselineDecision).toMatchObject({ result: "unassigned" });
    expect((await call("get_inspections_for_date", { date: DATE, offset: 0, limit: 50 })).error).toMatch(/not used in a scoped/);
  });

  it("accepts an assignment with an explanation and keeps unrelated assigned inspections unchanged", async () => {
    const { run, repository, call } = await reviewSetup();
    const noReason = item("2", "ABC", "11:00");
    const first = await call("save_schedule_proposal_batch", { runId: run.runId, assignments: [noReason], unresolvedItems: [] });
    expect(first.errors.join("\n")).toMatch(/explain the change/);
    const assignedNow = item("2", "ABC", "11:00", { changeFromPreviousProposal: "Was unassigned; ABC holds the discipline and is free 10:30-11:15." });
    expect((await call("save_schedule_proposal_batch", { runId: run.runId, assignments: [assignedNow], unresolvedItems: [] })).saved).toBe(true);
    const unrelated = await call("save_schedule_proposal_batch", { runId: run.runId, assignments: [item("1", "ABC", "13:00")], unresolvedItems: [] });
    expect(unrelated.errors.join("\n")).toMatch(/outside this revision's scope/);
    const draft = (await repository.getRun(run.runId))?.draftAssignments ?? [];
    expect(draft.find((a) => a.inspectionNo === "1")).toEqual(BASELINE_ITEMS[0]);
  });
});

describe("POC scope manifest", () => {
  /** Baseline where inspection 2 is the agent's "unassigned" capacity decision and 4 needs clarification. */
  async function withCapacityBaseline(repository: P2Repository) {
    return repository.updateRun("run-base", (r) => {
      const proposal = r.proposal as NonNullable<P2ScheduleRun["proposal"]>;
      const assignments = proposal.assignments.map((a) =>
        a.inspectionNo === "2"
          ? {
              ...a,
              result: "unassigned" as const,
              reasonCode: "UNASSIGNED_NO_SAFE_WINDOW" as const,
              proposedInspectorId: null,
              proposedDate: null,
              startTime: null,
              endTime: null,
              travelMinutesBefore: 0,
              unassignedEvidence: { qualifiedInspectorsConsidered: ["ABC", "DEF"], availableWindowsChecked: ["ABC 14:00-14:30: gap too short"] },
            }
          : a,
      );
      return { ...r, proposal: { ...proposal, assignments } };
    });
  }

  it("excludes only the agent's unassigned (capacity) decisions, with their evidence, and keeps clarification items in scope", async () => {
    const repository = repo({ approve: false, absent: false });
    const baseline = await withCapacityBaseline(repository);
    const inspections = await repository.getInspections();
    const scope = buildCapacityScope(baseline, { inspections, workbookSha256: "new" }, "old", "2026-09-25T08:00:00.000Z");
    expect(scope.exclusions).toEqual([
      {
        inspectionNo: "2",
        category: "capacity_exception",
        reason: CAPACITY_EXCEPTION_REASON,
        originalRunId: "run-base",
        originalScheduleDate: DATE,
        excludedAt: "2026-09-25T08:00:00.000Z",
        sourceEvidence: {
          sourceRow: "Inspections Due row 3",
          requiredDiscipline: DISC,
          qualifiedInspectorsConsidered: ["ABC", "DEF"],
          availableWindowsChecked: ["ABC 14:00-14:30: gap too short"],
          agentReason: "UNASSIGNED_NO_SAFE_WINDOW",
          agentReferences: ["INSP:2"],
        },
      },
    ]);
    expect(scope).toMatchObject({ sourceInspectionCount: 4, derivedFrom: { assigned: 2, unassigned: 1, needsClarification: 1 } });
    expect(() => buildCapacityScope(baseline, { inspections: inspections.filter((i) => i.inspectionNo !== "2"), workbookSha256: "n" }, null, "t")).toThrow(
      /not in the current source data: 2/,
    );
  });

  it("sends only in-scope inspections to future runs, versions the manifest, and never alters source records", async () => {
    const repository = repo({ approve: false, absent: false });
    const baseline = await withCapacityBaseline(repository);
    const body = buildCapacityScope(baseline, { inspections: await repository.getInspections(), workbookSha256: "x" }, "x", "t");
    await repository.savePocScope(body);
    const v2 = await repository.savePocScope(body);
    expect(v2.version).toBe(2);
    expect((await repository.listPocScopes()).map((m) => m.version)).toEqual([2, 1]);

    const run = await createP2ScheduleRun(repository, DATE, { mode: parseRunMode("initial_schedule") });
    expect(run.totalInspections).toBe(3);
    expect(run.pocScope).toEqual({ manifestVersion: 2, sourceInspectionCount: 4, excludedInspectionNos: ["2"] });
    expect(run.log[0].message).toMatch(/1 capacity exception\(s\) excluded/);
    expect((await repository.getInspectionsForDate(DATE)).map((i) => i.inspectionNo)).toEqual(["1", "2", "3", "4"]);
  });

  it("absence recovery reopens only in-scope work of the absent inspector", async () => {
    const repository = repo();
    const baseline = await withCapacityBaseline(repository);
    await repository.savePocScope(buildCapacityScope(baseline, { inspections: await repository.getInspections(), workbookSha256: "x" }, "x", "t"));
    const run = await createP2ScheduleRun(repository, DATE, { mode: parseRunMode("absence_recovery") });
    expect(run.mode).toBe("absence_revision");
    expect(run.revisionScope?.affectedInspectionNos).toEqual(["1"]);
    expect(run.draftAssignments.map((a) => a.inspectionNo)).toEqual(["3", "4"]);
    expect(run.totalInspections).toBe(3);
  });

  it("maps the direction's mode names and rejects unknown ones", () => {
    expect(parseRunMode("initial_schedule")).toBe("initial");
    expect(parseRunMode("absence_recovery")).toBe("absence_revision");
    expect(parseRunMode(undefined)).toBeUndefined();
    expect(() => parseRunMode("optimise")).toThrow(/mode must be/);
  });
});
