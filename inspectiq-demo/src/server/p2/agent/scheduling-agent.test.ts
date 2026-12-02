/** @jest-environment node */
import { isRunActive, resumeP2ScheduleRun, retryDelayMs, STALE_RUN_MS } from "@/server/p2/agent/scheduling-agent";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2InputError, P2Repository } from "@/server/p2/repository-core";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import type { P2ScheduleRun } from "@/types/p2";

describe("retryDelayMs", () => {
  it("honours Retry-After headers from a rate-limited response", () => {
    expect(retryDelayMs({ headers: new Headers({ "retry-after": "30" }) }, 1)).toBe(31_000);
    expect(retryDelayMs({ headers: { "retry-after-ms": "4500" } }, 1)).toBe(5_500);
  });

  it("backs off progressively without headers, capped", () => {
    expect(retryDelayMs({}, 1)).toBe(20_000);
    expect(retryDelayMs({}, 2)).toBe(40_000);
    expect(retryDelayMs({}, 9)).toBe(90_000);
  });
});

describe("isRunActive", () => {
  const base = { state: "agent_reviewing", updatedAt: "2026-09-24T10:00:00.000Z" } as P2ScheduleRun;
  const t = Date.parse(base.updatedAt);

  it("treats a recently updated in-progress run as active and a silent one as interrupted", () => {
    expect(isRunActive(base, t + 60_000)).toBe(true);
    expect(isRunActive(base, t + STALE_RUN_MS + 1)).toBe(false);
    expect(isRunActive({ ...base, state: "completed" }, t)).toBe(false);
  });
});

describe("resumeP2ScheduleRun", () => {
  function errored(overrides: Partial<P2ScheduleRun> = {}): P2ScheduleRun {
    const assignment = { inspectionNo: "1" } as P2ScheduleRun["draftAssignments"][number];
    return {
      runId: "run-1",
      scheduleDate: "2026-09-25",
      createdAt: "2026-09-24T10:00:00.000Z",
      updatedAt: "2026-09-24T10:00:00.000Z",
      state: "error",
      errorMessage: "401 Unauthorized",
      previousRunId: null,
      assumptions: P2_POC_ASSUMPTIONS,
      absenceEntries: [],
      totalInspections: 3,
      batches: [],
      draftAssignments: [assignment],
      draftUnresolvedItems: [],
      proposal: null,
      agent: { name: null, version: null, model: null, conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
      log: [],
      ...overrides,
    };
  }

  it("re-opens an errored run and keeps the agent's saved draft untouched", async () => {
    const repository = new P2Repository(createMemoryCollectionStore({ p2_schedule_proposals: [errored()] }));
    const run = await resumeP2ScheduleRun(repository, "run-1");
    expect(run).toMatchObject({ state: "agent_reviewing", errorMessage: null });
    expect(run.draftAssignments).toEqual([{ inspectionNo: "1" }]);
    expect(run.log.at(-1)?.message).toBe("Resuming after an interruption (401 Unauthorized): 1 of 3 decisions already saved by the agent.");
  });

  it("refuses runs that did not fail or that already have a proposal", async () => {
    const proposal = {} as NonNullable<P2ScheduleRun["proposal"]>;
    const repository = new P2Repository(
      createMemoryCollectionStore({
        p2_schedule_proposals: [errored({ runId: "done", state: "completed" }), errored({ runId: "final", proposal })],
      }),
    );
    for (const id of ["done", "final", "missing"]) await expect(resumeP2ScheduleRun(repository, id)).rejects.toBeInstanceOf(P2InputError);
  });
});
