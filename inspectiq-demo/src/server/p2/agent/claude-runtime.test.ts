/** @jest-environment node */
import { PRE_SIMULATION_ASSUMPTIONS } from "@/server/p2/agent/test-assumptions";
import Anthropic from "@anthropic-ai/sdk";
import type { AnthropicFoundry } from "@anthropic-ai/foundry-sdk";
import { readP2AgentRuntime, readP2ClaudeConfig, resourceFromProjectEndpoint, type P2ClaudeConfig } from "@/server/p2/agent/claude-config";
import { ClaudeTurnRunner, toClaudeSchema, toClaudeTools, type ClaudeRunnerDeps } from "@/server/p2/agent/claude-runtime";
import { P2_AGENT_TOOLS } from "@/server/p2/agent/tools";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2Repository } from "@/server/p2/repository-core";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import type { P2ScheduleRun } from "@/types/p2";

describe("Claude tool translation", () => {
  it("turns a nullable type union into an equivalent anyOf and keeps everything else", () => {
    expect(toClaudeSchema({ type: ["string", "null"], description: "d" })).toEqual({
      anyOf: [{ type: "string" }, { type: "null" }],
      description: "d",
    });
    expect(
      toClaudeSchema({
        type: "object",
        properties: { ids: { type: ["array", "null"], items: { type: "string" } }, n: { type: "integer" } },
        required: ["ids", "n"],
        additionalProperties: false,
      }),
    ).toEqual({
      type: "object",
      properties: { ids: { anyOf: [{ type: "array", items: { type: "string" } }, { type: "null" }] }, n: { type: "integer" } },
      required: ["ids", "n"],
      additionalProperties: false,
    });
    expect(toClaudeSchema({ type: "string", enum: ["a", "b"] })).toEqual({ type: "string", enum: ["a", "b"] });
  });

  it("exposes exactly the same tools as the GPT runtime, strict, with no type unions left", () => {
    const tools = toClaudeTools();
    expect(tools.map((t) => t.name)).toEqual(P2_AGENT_TOOLS.map((t) => t.name));
    expect(tools.map((t) => t.description)).toEqual(P2_AGENT_TOOLS.map((t) => t.description));
    // Save tools skip Claude's strict grammar (size limit); the existing validator still checks them in full.
    expect(tools.filter((t) => !t.strict).map((t) => t.name)).toEqual(["save_schedule_proposal_batch", "save_schedule_proposal"]);
    expect(JSON.stringify(tools)).not.toMatch(/"type":\[/);
    expect(tools.map((t) => t.name)).not.toContain("save_supervisor_decision");
  });
});

describe("runtime selection and Claude config", () => {
  it("keeps the GPT runtime unless P2_AGENT_RUNTIME=claude", () => {
    expect(readP2AgentRuntime({})).toBe("foundry-openai");
    expect(readP2AgentRuntime({ P2_AGENT_RUNTIME: "Claude" })).toBe("claude");
    expect(readP2AgentRuntime({ P2_AGENT_RUNTIME: "something-else" })).toBe("foundry-openai");
  });

  it("derives the Foundry resource from the project endpoint and requires a deployment name", () => {
    const endpoint = "https://my-res.services.ai.azure.com/api/projects/p1";
    expect(resourceFromProjectEndpoint(endpoint)).toBe("my-res");
    expect(readP2ClaudeConfig({ AZURE_AI_PROJECT_ENDPOINT: endpoint })).toEqual({ ok: false, missing: ["P2_CLAUDE_MODEL_DEPLOYMENT"] });
    expect(readP2ClaudeConfig({ AZURE_AI_PROJECT_ENDPOINT: endpoint, P2_CLAUDE_MODEL_DEPLOYMENT: "claude-sonnet-5" })).toEqual({
      ok: true,
      config: { resource: "my-res", deployment: "claude-sonnet-5", effort: "high" },
    });
  });
});

// ── Turn loop against a fake Claude client ──────────────────────────────────

const DATE = "2026-09-23";
const CONFIG: P2ClaudeConfig = { resource: "r", deployment: "claude-sonnet-5", effort: "high" };

function makeRun(): P2ScheduleRun {
  const now = new Date().toISOString();
  return {
    runId: "run-1",
    scheduleDate: DATE,
    createdAt: now,
    updatedAt: now,
    state: "agent_reviewing",
    errorMessage: null,
    previousRunId: null,
    assumptions: PRE_SIMULATION_ASSUMPTIONS,
    absenceEntries: [],
    totalInspections: 0,
    batches: [],
    draftAssignments: [],
    draftUnresolvedItems: [],
    proposal: null,
    agent: { name: null, version: null, model: null, conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
    log: [],
  };
}

function message(content: unknown[], stop_reason: Anthropic.StopReason): Anthropic.Message {
  return {
    id: "msg",
    type: "message",
    role: "assistant",
    model: "claude-sonnet-5",
    content,
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 50, cache_creation_input_tokens: 0 },
  } as unknown as Anthropic.Message;
}

function fakeClient(steps: (() => Anthropic.Message)[]) {
  const requests: Anthropic.MessageCreateParams[] = [];
  const client = {
    messages: {
      stream: (params: Anthropic.MessageCreateParams) => {
        requests.push(structuredClone(params));
        const step = steps.shift();
        if (!step) throw new Error("unexpected request");
        return { finalMessage: async () => step() };
      },
    },
  };
  return { client: client as unknown as AnthropicFoundry, requests };
}

const deps: ClaudeRunnerDeps = {
  appendLog: (log, ...messages) => [...log, ...messages.map((m) => ({ at: "t", message: m }))],
  retryDelayMs: () => 0,
  maxAttempts: 3,
};

function setup() {
  const repository = new P2Repository(createMemoryCollectionStore({ p2_inspections: [], p2_schedule_proposals: [makeRun()] }));
  return { repository, ctx: { repository, runId: "run-1", scheduleDate: DATE } };
}

describe("ClaudeTurnRunner", () => {
  it("relays tool calls through the existing executor and returns all results in one user message", async () => {
    const { repository, ctx } = setup();
    const { client, requests } = fakeClient([
      () =>
        message(
          [
            { type: "thinking", thinking: "", signature: "sig" },
            { type: "tool_use", id: "t1", name: "get_poc_assumptions", input: {} },
            { type: "tool_use", id: "t2", name: "save_schedule_proposal_batch", input: { runId: "run-1", assignments: [], unresolvedItems: [] } },
          ],
          "tool_use",
        ),
      () => message([{ type: "text", text: "Done." }], "end_turn"),
    ]);

    await new ClaudeTurnRunner(client, CONFIG, repository, ctx, deps).run("Task");

    expect(requests[0]).toMatchObject({
      model: "claude-sonnet-5",
      thinking: { type: "adaptive" },
      output_config: { effort: "high" },
      messages: [{ role: "user", content: "Task" }],
    });
    expect(requests[0].tools?.length).toBe(P2_AGENT_TOOLS.length);
    const second = requests[1].messages;
    expect(second[1]).toMatchObject({ role: "assistant" }); // thinking + tool_use blocks passed back unchanged
    expect((second[1].content as unknown[])[0]).toEqual({ type: "thinking", thinking: "", signature: "sig" });
    const results = second[2].content as Anthropic.ToolResultBlockParam[];
    expect(results.map((r) => r.tool_use_id)).toEqual(["t1", "t2"]);
    expect(JSON.parse(results[0].content as string).assumptions.shiftStart).toBe("08:00");
    expect(results[1].is_error).toBe(true); // empty batch rejected by the existing check, returned to the agent

    const run = await repository.getRun("run-1");
    expect(run?.agent).toMatchObject({ responseCount: 2, inputTokens: 300, outputTokens: 40, cacheReadInputTokens: 100 });
    // Performance trace: plumbing counts only.
    expect(run?.trace).toMatchObject({ modelRequests: 2, toolCalls: 2, retries: 0, rateLimitWaits: 0 });
    expect(run?.trace?.toolResponseChars).toBeGreaterThan(0);
    expect(run?.log.map((l) => l.message)).toContain(
      "Agent's save_schedule_proposal_batch call was rejected (shape/reference check); returned to the agent to correct.",
    );
  });

  it("retries a rate-limited request and logs the wait", async () => {
    const { repository, ctx } = setup();
    const { client } = fakeClient([
      () => {
        throw new Anthropic.RateLimitError(429, undefined, "rate limited", new Headers());
      },
      () => message([{ type: "text", text: "ok" }], "end_turn"),
    ]);
    await new ClaudeTurnRunner(client, CONFIG, repository, ctx, deps).run("Task");
    const stored = await repository.getRun("run-1");
    expect(stored?.log.at(-1)?.message).toMatch(/Model rate limit reached \(Claude deployment quota\)/);
    expect(stored?.trace).toMatchObject({ modelRequests: 2, retries: 1, rateLimitWaits: 1 });
  });

  it("resends the same request when the response stream is cut off mid-transfer", async () => {
    const { repository, ctx } = setup();
    const { client, requests } = fakeClient([
      () => {
        throw new TypeError("terminated");
      },
      () => message([{ type: "text", text: "ok" }], "end_turn"),
    ]);
    await new ClaudeTurnRunner(client, CONFIG, repository, ctx, deps).run("Task");
    expect(requests).toHaveLength(2);
    expect(requests[1]).toEqual(requests[0]);
    expect((await repository.getRun("run-1"))?.log.at(-1)?.message).toMatch(/Claude request failed \(connection\); retrying/);
  });

  it("also retries a dropped connection reported as a plain Error or socket error", async () => {
    for (const err of [new Error("terminated"), Object.assign(new Error("fetch failed"), { cause: { code: "UND_ERR_SOCKET" } })]) {
      const { repository, ctx } = setup();
      const { client, requests } = fakeClient([
        () => {
          throw err;
        },
        () => message([{ type: "text", text: "ok" }], "end_turn"),
      ]);
      await new ClaudeTurnRunner(client, CONFIG, repository, ctx, deps).run("Task");
      expect(requests).toHaveLength(2);
    }
  });

  it("stops on a refusal or a truncated response instead of continuing", async () => {
    for (const stop of ["refusal", "max_tokens"] as const) {
      const { repository, ctx } = setup();
      const { client } = fakeClient([() => message([], stop)]);
      await expect(new ClaudeTurnRunner(client, CONFIG, repository, ctx, deps).run("Task")).rejects.toThrow(
        stop === "refusal" ? /declined/ : /cut short/,
      );
    }
  });

  it("retries once after 401 (expired Entra token) but not a second time", async () => {
    const unauthorized = () => {
      throw new Anthropic.AuthenticationError(401, undefined, "token expired", new Headers());
    };
    const { repository, ctx } = setup();
    const ok = fakeClient([unauthorized, () => message([{ type: "text", text: "ok" }], "end_turn")]);
    await new ClaudeTurnRunner(ok.client, CONFIG, repository, ctx, deps).run("Task");
    expect(ok.requests).toHaveLength(2);

    const failing = fakeClient([unauthorized, unauthorized]);
    await expect(new ClaudeTurnRunner(failing.client, CONFIG, setup().repository, ctx, deps).run("Task")).rejects.toBeInstanceOf(
      Anthropic.AuthenticationError,
    );
    expect(failing.requests).toHaveLength(2);
  });

  it("does not retry a non-retryable error such as a bad request", async () => {
    const { repository, ctx } = setup();
    const { client } = fakeClient([
      () => {
        throw new Anthropic.BadRequestError(400, undefined, "bad schema", new Headers());
      },
    ]);
    await expect(new ClaudeTurnRunner(client, CONFIG, repository, ctx, deps).run("Task")).rejects.toBeInstanceOf(Anthropic.BadRequestError);
  });
});
