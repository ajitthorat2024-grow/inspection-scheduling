/** @jest-environment node */
import { APIConnectionTimeoutError } from "openai";
import { AgentTurnRunner, MAX_TOOL_ROUNDS_PER_TURN, MODEL_REQUEST_TIMEOUT_MS } from "@/server/p2/agent/scheduling-agent";
import { PRE_SIMULATION_ASSUMPTIONS } from "@/server/p2/agent/test-assumptions";
import type { P2ToolContext } from "@/server/p2/agent/tools";
import { P2Repository } from "@/server/p2/repository-core";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import type { P2Inspection, P2ScheduleRun } from "@/types/p2";

/**
 * A model request that runs past MODEL_REQUEST_TIMEOUT_MS is abandoned and
 * recovered from the saved conversation — never blindly resent — so saved
 * work is kept and no decision is saved twice.
 */

const DATE = "2026-09-23";

function inspection(no: string): P2Inspection {
  return {
    id: no,
    sourceRef: { sheet: "Inspections Due", row: 2 },
    servProvCode: "MECKLENBURG",
    recordId: `REC-${no}`,
    recordType: "Building/Residential/Electrical/NA",
    recordTypeAlias: "Residential Electrical Permit",
    inspectionTeam: "Team",
    inspectionNo: no,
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
    parcelNumber: "P1",
    inspectionDistrict: "125",
    normalisationNotes: [],
  };
}

function setup(): P2ToolContext {
  const run: P2ScheduleRun = {
    runId: "run-1",
    scheduleDate: DATE,
    createdAt: "t",
    updatedAt: "t",
    state: "agent_reviewing",
    errorMessage: null,
    previousRunId: null,
    assumptions: PRE_SIMULATION_ASSUMPTIONS,
    absenceEntries: [],
    totalInspections: 1,
    batches: [],
    draftAssignments: [],
    draftUnresolvedItems: [],
    proposal: null,
    agent: { name: null, version: null, model: "gpt-5", conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
    log: [],
  };
  const repository = new P2Repository(
    createMemoryCollectionStore({
      p2_inspections: [inspection("1")],
      p2_inspector_disciplines: [{ inspectorId: "ABC", inspectorName: "Ann Bee", discipline: "D", sourceRef: { sheet: "Inspector-Discipline", row: 2 } }],
      p2_inspector_districts: [{ inspectorId: "ABC", inspectorName: "Ann Bee", district: "125", sourceRef: { sheet: "Inspector-District", row: 2 } }],
      p2_schedule_proposals: [run],
    }),
  );
  return { repository, runId: "run-1", scheduleDate: DATE };
}

const saveCall = {
  type: "function_call",
  call_id: "c1",
  name: "save_schedule_proposal_batch",
  arguments: JSON.stringify({
    runId: "run-1",
    unresolvedItems: [],
    assignments: [
      {
        inspectionNo: "1",
        result: "assigned",
        originalDate: DATE,
        proposedDate: DATE,
        proposedInspectorId: "ABC",
        startTime: "08:30",
        endTime: "08:45",
        travelMinutesBefore: 30,
        requiredDiscipline: "D",
        reasonCode: "QUALIFIED_FREE_WINDOW",
        sourceRefs: ["INSP:1", "DISC:ABC"],
        comparisonWithCurrentAssignment: "not_comparable",
        changeFromPreviousProposal: null,
        changeNote: null,
        unassignedEvidence: null,
      },
    ],
  }),
};

/** A fake Foundry client: scripted responses, and the conversation items the server would hold. */
function fakeOpenAI(script: (callNo: number) => unknown, items: () => unknown[]) {
  const calls: { body: Record<string, unknown>; options: Record<string, unknown> }[] = [];
  const client = {
    conversations: {
      create: async () => ({ id: "conv-1" }),
      items: { list: async () => ({ data: items() }) },
    },
    responses: {
      create: async (body: Record<string, unknown>, options: Record<string, unknown>) => {
        calls.push({ body, options });
        const next = script(calls.length);
        if (next instanceof Error) throw next;
        return next;
      },
    },
  };
  return { client, calls };
}

const runner = (ctx: P2ToolContext, client: unknown) =>
  new AgentTurnRunner(client as never, { name: "p2-inspection-scheduling-agent", version: "1" }, ctx.repository, ctx, { sleep: async () => {} });

const decisions = async (ctx: P2ToolContext) => (await ctx.repository.getRun("run-1"))!.draftAssignments;

describe("model request timeout (180 s)", () => {
  it("asks for the 180-second timeout on every model request, and keeps the 30-tool-round cap unchanged", async () => {
    expect(MODEL_REQUEST_TIMEOUT_MS).toBe(180_000);
    expect(MAX_TOOL_ROUNDS_PER_TURN).toBe(30);
    const ctx = setup();
    const { client, calls } = fakeOpenAI(() => ({ id: "r", status: "completed", output: [{ type: "message" }] }), () => []);
    await runner(ctx, client).run("task");
    expect(calls[0].options.timeout).toBe(180_000);
  });

  it("6a. after a timeout, continues from the reply the server already saved — nothing is resent or saved twice", async () => {
    const ctx = setup();
    const { client, calls } = fakeOpenAI(
      (n) => (n === 1 ? { id: "r1", status: "completed", output: [saveCall] } : new APIConnectionTimeoutError()),
      // The server finished the timed-out request: the agent's final message follows our tool output.
      () => [{ type: "message", role: "assistant" }, { type: "function_call_output", call_id: "c1" }],
    );
    await runner(ctx, client).run("task");
    expect(calls).toHaveLength(2);
    expect((await decisions(ctx)).map((a) => a.inspectionNo)).toEqual(["1"]);
    const run = (await ctx.repository.getRun("run-1"))!;
    expect(run.trace?.timeouts).toBe(1);
    expect(run.log.map((l) => l.message).join("\n")).toMatch(/Model request timed out after 180s; stopped waiting/);
    expect(run.log.map((l) => l.message).join("\n")).toMatch(/Connection recovered: the agent's reply was already saved/);
  });

  it("6b. when the timed-out request never reached the server, resends it once and the save still happens only once", async () => {
    const ctx = setup();
    const { client, calls } = fakeOpenAI(
      (n) => (n === 1 ? { id: "r1", status: "completed", output: [saveCall] } : n === 2 ? new APIConnectionTimeoutError() : { id: "r3", status: "completed", output: [{ type: "message" }] }),
      // Only the agent's save call is stored: our tool output never arrived.
      () => [{ type: "function_call", call_id: "c1", name: "save_schedule_proposal_batch", arguments: "{}" }],
    );
    await runner(ctx, client).run("task");
    expect(calls).toHaveLength(3);
    expect(calls[2].body.input).toEqual(calls[1].body.input);
    expect((await decisions(ctx)).map((a) => a.inspectionNo)).toEqual(["1"]);
  });

  it("6c. if requests keep timing out, stops with a recoverable error and keeps the decisions already saved", async () => {
    const ctx = setup();
    const { client } = fakeOpenAI(
      (n) => (n === 1 ? { id: "r1", status: "completed", output: [saveCall] } : new APIConnectionTimeoutError()),
      () => [],
    );
    await expect(runner(ctx, client).run("task")).rejects.toThrow(/Model request timed out after 180s\. The agent's saved decisions are kept; resume this run to continue\./);
    expect((await decisions(ctx)).map((a) => a.inspectionNo)).toEqual(["1"]);
  });
});
