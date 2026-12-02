/** @jest-environment node */
import Anthropic from "@anthropic-ai/sdk";
import type { AnthropicFoundry } from "@anthropic-ai/foundry-sdk";
import { ClaudeTurnRunner } from "@/server/p2/agent/claude-runtime";
import { registerRunController, RunStoppedError, sleepUnlessStopped } from "@/server/p2/agent/run-cancellation";
import { requestRunStop, STOPPED_MESSAGE } from "@/server/p2/agent/scheduling-agent";
import { executeP2Tool } from "@/server/p2/agent/tools";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2Repository } from "@/server/p2/repository-core";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import type { P2ScheduleRun } from "@/types/p2";

const DATE = "2026-09-25";

function run(state: P2ScheduleRun["state"] = "agent_reviewing"): P2ScheduleRun {
  return {
    runId: "run-1",
    scheduleDate: DATE,
    createdAt: "2026-09-25T06:00:00.000Z",
    updatedAt: "2026-09-25T06:01:00.000Z",
    state,
    errorMessage: null,
    previousRunId: null,
    assumptions: P2_POC_ASSUMPTIONS,
    absenceEntries: [],
    totalInspections: 439,
    batches: [],
    draftAssignments: [],
    draftUnresolvedItems: [],
    proposal: null,
    agent: { name: null, version: null, model: null, conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
    log: [],
    trace: { startedAt: "2026-09-25T06:00:00.000Z", finishedAt: null, modelRequests: 0, modelMs: 0, toolCalls: 0, toolMs: 0, toolResponseChars: 0, storageMs: 0, retries: 0, rateLimitWaits: 0, retryWaitMs: 0 },
  };
}

const repo = (state?: P2ScheduleRun["state"]) => new P2Repository(createMemoryCollectionStore({ p2_schedule_proposals: [run(state)], p2_inspections: [] }));
const deps = { appendLog: (log: P2ScheduleRun["log"], ...m: string[]) => [...log, ...m.map((message) => ({ at: "t", message }))], retryDelayMs: () => 60_000, maxAttempts: 5 };
const CONFIG = { resource: "r", deployment: "claude-opus-5", effort: "high" as const };

describe("stopping a running agent", () => {
  it("a retry wait ends at once when the run is stopped", async () => {
    const controller = new AbortController();
    const started = Date.now();
    const wait = sleepUnlessStopped(60_000, controller.signal);
    controller.abort();
    await expect(wait).rejects.toBeInstanceOf(RunStoppedError);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("interrupts the in-flight model request and does not retry or continue", async () => {
    const repository = repo();
    const controller = new AbortController();
    let requests = 0;
    const client = {
      messages: {
        stream: (_params: unknown, options?: { signal?: AbortSignal }) => ({
          finalMessage: () =>
            new Promise<Anthropic.Message>((_resolve, reject) => {
              requests += 1;
              options?.signal?.addEventListener("abort", () => reject(new Anthropic.APIUserAbortError()));
            }),
        }),
      },
    } as unknown as AnthropicFoundry;
    const turn = new ClaudeTurnRunner(client, CONFIG, repository, { repository, runId: "run-1", scheduleDate: DATE, signal: controller.signal }, deps).run("Task");
    setTimeout(() => controller.abort(), 10);
    await expect(turn).rejects.toBeInstanceOf(RunStoppedError);
    expect(requests).toBe(1);
  });

  it("a rate-limit wait is cut short by Stop", async () => {
    const repository = repo();
    const controller = new AbortController();
    const client = {
      messages: {
        stream: () => ({
          finalMessage: async () => {
            throw new Anthropic.RateLimitError(429, undefined, "rate limited", new Headers());
          },
        }),
      },
    } as unknown as AnthropicFoundry;
    const started = Date.now();
    const turn = new ClaudeTurnRunner(client, CONFIG, repository, { repository, runId: "run-1", scheduleDate: DATE, signal: controller.signal }, deps).run("Task");
    setTimeout(() => controller.abort(), 20);
    await expect(turn).rejects.toBeInstanceOf(RunStoppedError);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("records the stop, aborts the run in this process, and refuses all further tool calls", async () => {
    const repository = repo();
    const controller = registerRunController("run-1");
    const stopped = await requestRunStop(repository, "run-1");
    expect(stopped).toMatchObject({ state: "cancelled", errorMessage: STOPPED_MESSAGE });
    expect(stopped.cancelRequestedAt).toEqual(expect.any(String));
    expect(stopped.log.at(-1)?.message).toMatch(/Stop requested by the supervisor/);
    expect(controller.signal.aborted).toBe(true);

    const ctx = { repository, runId: "run-1", scheduleDate: DATE };
    for (const [name, args] of [
      ["get_schedule_draft", { runId: "run-1" }],
      ["save_schedule_proposal_batch", { runId: "run-1", assignments: [], unresolvedItems: [] }],
    ] as const) {
      expect(JSON.parse((await executeP2Tool(name, JSON.stringify(args), ctx)).output).error).toMatch(/stopped by the supervisor/);
    }
  });

  it("only a preparing or reviewing run can be stopped", async () => {
    for (const state of ["completed", "error", "cancelled"] as const) {
      await expect(requestRunStop(repo(state), "run-1")).rejects.toThrow(/can be stopped/);
    }
  });
});
