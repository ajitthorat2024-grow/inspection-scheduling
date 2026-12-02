import { AnthropicFoundry } from "@anthropic-ai/foundry-sdk";
import Anthropic from "@anthropic-ai/sdk";
import { DefaultAzureCredential, getBearerTokenProvider } from "@azure/identity";
import type { FunctionTool } from "@azure/ai-projects";
import type { P2ClaudeConfig } from "@/server/p2/agent/claude-config";
import { buildP2AgentInstructions } from "@/server/p2/agent/instructions";
import { executeP2Tool, P2_AGENT_TOOLS, type P2ToolContext } from "@/server/p2/agent/tools";
import type { P2Repository } from "@/server/p2/repository-core";
import { addTrace, TraceAccumulator } from "@/server/p2/agent/run-trace";
import { sleepUnlessStopped, throwIfStopped } from "@/server/p2/agent/run-cancellation";
import type { P2RunLogEntry } from "@/types/p2";

/**
 * Claude Messages API adapter for the single P2 Scheduling Agent, on a Claude
 * deployment in Microsoft Foundry. Same agent as the GPT runtime: the same
 * instructions (instructions.ts), the same tools (P2_AGENT_TOOLS, translated
 * to Claude's tool format only), and the same executor and response-shape
 * validation (executeP2Tool). Only the transport differs.
 *
 * Like the GPT runner, this is plumbing: it relays tool calls and results and
 * never decides, fills in, or corrects anything the agent produces.
 */

const ENTRA_SCOPE = "https://ai.azure.com/.default";
/** Streaming requests, so a large ceiling doesn't risk HTTP timeouts; batch saves of 40 decisions are long. */
const MAX_OUTPUT_TOKENS = 64_000;
const MAX_TOOL_ROUNDS_PER_TURN = 30;
/**
 * Per-request limit. A full 40-decision batch response takes a few minutes;
 * a stream that stalls longer than this is cut off and retried (the SDK
 * raises a connection-timeout error), instead of hanging the run.
 */
const REQUEST_TIMEOUT_MS = 20 * 60 * 1000;

// ── Tool translation ─────────────────────────────────────────────────────────

type JsonSchema = Record<string, unknown>;

/**
 * Translates a P2 tool schema to Claude strict-tool form without changing its
 * meaning: a nullable type union (`type: ["string", "null"]`) becomes
 * `anyOf: [{ type: "string" }, { type: "null" }]`, which Claude's structured
 * outputs support explicitly. Everything else is copied as-is.
 */
export function toClaudeSchema(schema: JsonSchema): JsonSchema {
  const out: JsonSchema = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === "properties" && value && typeof value === "object") {
      out.properties = Object.fromEntries(
        Object.entries(value as Record<string, JsonSchema>).map(([name, prop]) => [name, toClaudeSchema(prop)]),
      );
    } else if (key === "items" && value && typeof value === "object") {
      out.items = toClaudeSchema(value as JsonSchema);
    } else if (key !== "type") {
      out[key] = value;
    }
  }

  const type = schema.type;
  if (Array.isArray(type)) {
    const nonNull = type.filter((t) => t !== "null");
    const { description, ...rest } = out;
    const variants: JsonSchema[] = nonNull.map((t) => ({ type: t, ...rest }));
    if (type.includes("null")) variants.push({ type: "null" });
    return variants.length === 1 ? { ...variants[0], ...(description ? { description } : {}) } : {
      anyOf: variants,
      ...(description ? { description } : {}),
    };
  }
  if (type !== undefined) out.type = type;
  return out;
}

/**
 * Tools sent without Claude's `strict` grammar. Strict mode compiles every
 * strict schema into one output grammar, and the two save tools carry the
 * full nested response contract, which exceeds the grammar size limit (400
 * "compiled grammar is too large"). Their input is still checked in full by
 * the existing response-format validation (validate-proposal.ts via
 * executeP2Tool), which returns any error to the agent to correct.
 */
export const CLAUDE_NON_STRICT_TOOLS: ReadonlySet<string> = new Set(["save_schedule_proposal_batch", "save_schedule_proposal"]);

export function toClaudeTools(tools: FunctionTool[] = P2_AGENT_TOOLS): Anthropic.Tool[] {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    strict: !CLAUDE_NON_STRICT_TOOLS.has(tool.name),
    input_schema: toClaudeSchema(tool.parameters ?? { type: "object", properties: {} }) as Anthropic.Tool.InputSchema,
  }));
}

// ── Client ───────────────────────────────────────────────────────────────────

/** Foundry client authenticated with Entra ID (DefaultAzureCredential, e.g. `az login`); retries are handled by the runner so each wait is logged. */
export function createP2ClaudeClient(config: P2ClaudeConfig): AnthropicFoundry {
  return new AnthropicFoundry({
    resource: config.resource,
    azureADTokenProvider: getBearerTokenProvider(new DefaultAzureCredential(), ENTRA_SCOPE),
    maxRetries: 0,
    timeout: REQUEST_TIMEOUT_MS,
  });
}

// ── Turn runner ──────────────────────────────────────────────────────────────

export interface ClaudeRunnerDeps {
  appendLog: (log: P2RunLogEntry[], ...messages: string[]) => P2RunLogEntry[];
  retryDelayMs: (err: unknown, attempt: number) => number;
  maxAttempts: number;
}

/**
 * A response stream cut off mid-transfer (socket closed by a proxy/gateway)
 * surfaces from Node's fetch as a plain TypeError("terminated") or an undici
 * socket error, not as an SDK error class. Resending the identical request is
 * safe: nothing from the cut-off response has been used.
 */
function isInterruptedStream(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code = (err.cause as { code?: unknown } | undefined)?.code;
  return (
    /terminated|other side closed|socket hang up|ECONNRESET/i.test(err.message) ||
    (typeof code === "string" && (code.startsWith("UND_ERR_") || code === "ECONNRESET"))
  );
}

function isRetryable(err: unknown, attempt: number): boolean {
  // An Entra token that expired while the machine slept: the next request fetches a fresh one. Retried once only,
  // so a real permission problem still fails fast.
  if (err instanceof Anthropic.AuthenticationError) return attempt === 1;
  if (err instanceof Anthropic.APIConnectionError || isInterruptedStream(err)) return true; // includes timeouts
  if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.InternalServerError) return true;
  return err instanceof Anthropic.APIError && (err.status === 408 || err.status === 409 || (err.status ?? 0) >= 500);
}

function isErrorOutput(output: string): boolean {
  try {
    const parsed = JSON.parse(output) as { error?: unknown; saved?: unknown };
    return parsed.error !== undefined || parsed.saved === false;
  } catch {
    return false;
  }
}

export class ClaudeTurnRunner {
  private readonly tools = toClaudeTools();
  private readonly trace = new TraceAccumulator();
  private readonly system: Anthropic.TextBlockParam[] = [
    // Tools render before system, so this breakpoint caches tools + instructions for every request.
    { type: "text", text: buildP2AgentInstructions(), cache_control: { type: "ephemeral" } },
  ];

  constructor(
    private readonly client: AnthropicFoundry,
    private readonly config: P2ClaudeConfig,
    private readonly repository: P2Repository,
    private readonly ctx: P2ToolContext,
    private readonly deps: ClaudeRunnerDeps,
  ) {}

  private async log(...messages: string[]): Promise<void> {
    const delta = this.trace.flush();
    await this.trace.time("storageMs", () =>
      this.repository.updateRun(this.ctx.runId, (r) => ({ ...addTrace(r, delta), log: this.deps.appendLog(r.log, ...messages) })),
    );
  }

  /** One streamed Messages request, retried on rate limits / transient errors with each wait logged on the run. */
  private async respond(messages: Anthropic.MessageParam[]): Promise<Anthropic.Message> {
    for (let attempt = 1; ; attempt += 1) {
      throwIfStopped(this.ctx.signal);
      try {
        this.trace.add({ modelRequests: 1 });
        return await this.trace.time("modelMs", () => this.client.messages
          .stream({
            model: this.config.deployment,
            max_tokens: MAX_OUTPUT_TOKENS,
            system: this.system,
            tools: this.tools,
            thinking: { type: "adaptive" },
            output_config: { effort: this.config.effort },
            // Automatic caching of the growing conversation within a turn.
            cache_control: { type: "ephemeral" },
            messages,
          }, { signal: this.ctx.signal })
          .finalMessage());
      } catch (err) {
        throwIfStopped(this.ctx.signal);
        if (!isRetryable(err, attempt) || attempt >= this.deps.maxAttempts) throw err;
        const waitMs = this.deps.retryDelayMs(err, attempt);
        const status = err instanceof Anthropic.APIError ? err.status : undefined;
        this.trace.add({ retries: 1, rateLimitWaits: status === 429 ? 1 : 0, retryWaitMs: waitMs });
        await this.log(
          status === 429
            ? `Model rate limit reached (Claude deployment quota); waiting ${Math.round(waitMs / 1000)}s before retrying.`
            : `Claude request failed (${status ?? "connection"}); retrying in ${Math.round(waitMs / 1000)}s.`,
        );
        await sleepUnlessStopped(waitMs, this.ctx.signal);
      }
    }
  }

  /** One turn: a fresh conversation with a single task message, run until the agent stops calling tools. */
  async run(taskMessage: string): Promise<void> {
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: taskMessage }];

    for (let round = 0; ; round += 1) {
      const response = await this.respond(messages);
      const u = response.usage;
      const delta = this.trace.flush();
      await this.trace.time("storageMs", () => this.repository.updateRun(this.ctx.runId, (r) => ({
        ...addTrace(r, delta),
        agent: {
          ...r.agent,
          responseCount: r.agent.responseCount + 1,
          inputTokens:
            r.agent.inputTokens + u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
          outputTokens: r.agent.outputTokens + u.output_tokens,
          cacheReadInputTokens: (r.agent.cacheReadInputTokens ?? 0) + (u.cache_read_input_tokens ?? 0),
        },
      })));

      if (response.stop_reason === "refusal") {
        throw new Error(`Claude declined the request (${response.stop_details?.category ?? "no category"}).`);
      }
      if (response.stop_reason === "max_tokens" || response.stop_reason === "model_context_window_exceeded") {
        throw new Error(`Claude response was cut short (${response.stop_reason}).`);
      }

      // Thinking and tool_use blocks go back unchanged.
      messages.push({ role: "assistant", content: response.content });
      if (response.stop_reason === "pause_turn") continue;

      throwIfStopped(this.ctx.signal);
      const calls = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      if (calls.length === 0) return;
      if (round >= MAX_TOOL_ROUNDS_PER_TURN) {
        throw new Error(`The agent exceeded ${MAX_TOOL_ROUNDS_PER_TURN} tool rounds in one turn.`);
      }

      // Executed in order (saves depend on earlier saves), returned together in one user message.
      const results: Anthropic.ToolResultBlockParam[] = [];
      const logMessages: string[] = [];
      for (const call of calls) {
        const result = await this.trace.time("toolMs", () => executeP2Tool(call.name, JSON.stringify(call.input ?? {}), this.ctx));
        this.trace.add({ toolCalls: 1, toolResponseChars: result.output.length });
        const isError = isErrorOutput(result.output);
        results.push({ type: "tool_result", tool_use_id: call.id, content: result.output, ...(isError ? { is_error: true } : {}) });
        if (result.logMessage) logMessages.push(result.logMessage);
        else if (isError) logMessages.push(`Agent's ${call.name} call was rejected (shape/reference check); returned to the agent to correct.`);
      }
      const reads = [...new Set(calls.filter((c) => c.name.startsWith("get_")).map((c) => c.name))];
      if (reads.length) logMessages.unshift(`Agent reviewing: ${reads.join(", ")}`);
      if (logMessages.length) await this.log(...logMessages);
      else {
        const delta = this.trace.flush();
        await this.repository.updateRun(this.ctx.runId, (r) => addTrace(r, delta));
      }

      messages.push({ role: "user", content: results });
    }
  }
}
