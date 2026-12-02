import { createHash, randomUUID } from "node:crypto";
import { AIProjectClient } from "@azure/ai-projects";
import { DefaultAzureCredential } from "@azure/identity";
import {
  batchTurnMessage,
  buildP2AgentInstructions,
  finalTurnMessage,
  scopedRevisionFinalMessage,
  scopedRevisionTurnMessage,
} from "@/server/p2/agent/instructions";
import { readP2FoundryConfig, type P2FoundryConfig } from "@/server/p2/agent/foundry-config";
import { readP2AgentRuntime, readP2ClaudeConfig } from "@/server/p2/agent/claude-config";
import { ClaudeTurnRunner, createP2ClaudeClient } from "@/server/p2/agent/claude-runtime";
import { executeP2Tool, P2_AGENT_TOOLS, type P2ToolContext } from "@/server/p2/agent/tools";
import { addTrace, emptyTrace, TraceAccumulator } from "@/server/p2/agent/run-trace";
import {
  abortRegisteredRun,
  isStopError,
  registerRunController,
  sleepUnlessStopped,
  throwIfStopped,
  unregisterRunController,
} from "@/server/p2/agent/run-cancellation";
import { affectedByAbsence, NO_APPROVED_PROPOSAL } from "@/server/p2/absence-recovery";
import { checkInspectionDataQuality, dataQualityDecision } from "@/server/p2/data-quality";
import { schedulingWindow } from "@/server/p2/business-days";
import { P2InputError, type P2Repository } from "@/server/p2/repository-core";
import type {
  P2AbsenceEntry,
  P2ProposedAssignment,
  P2RevisionScope,
  P2RunLogEntry,
  P2RunMode,
  P2ScheduleProposal,
  P2ScheduleRun,
  P2UnresolvedItem,
} from "@/types/p2";

/**
 * Runs the single P2 Foundry Inspection Scheduling Agent for one date.
 *
 * This module is plumbing only: it creates the agent version, opens one
 * Foundry conversation per turn, relays the agent's tool calls to the tools,
 * and tells the agent which kind of turn it is (another batch, or finalise).
 * It never decides, fills in, or corrects any assignment. If the agent does
 * not finish, the run ends in an error state with the agent's draft kept for
 * inspection — code never completes a proposal on the agent's behalf.
 *
 * A fresh conversation per turn keeps each turn's context bounded; continuity
 * between turns comes from the agent reading its own saved draft
 * (get_schedule_draft), not from hidden state.
 */

/** The Foundry agent name; override with P2_SCHEDULING_AGENT_NAME. */
export const P2_AGENT_NAME = process.env.P2_SCHEDULING_AGENT_NAME?.trim() || "p2-inspection-scheduling-agent";

/** An active run that hasn't been touched for this long is treated as interrupted (e.g. server restart). */
export const STALE_RUN_MS = 20 * 60 * 1000;
const MIN_BATCH_FOR_TURN_LIMIT = 25;
const EXTRA_TURNS = 6;
export const MAX_TOOL_ROUNDS_PER_TURN = 30;
const MAX_LOG_ENTRIES = 400;
const MAX_RESPONSE_ATTEMPTS = 12;
/** A model request that has not completed after this long is abandoned and recovered from the saved conversation. */
export const MODEL_REQUEST_TIMEOUT_MS = 180_000;
/** After a dropped connection whose input reached the conversation, how often and how long to wait for the lost reply to appear. */
const DROP_RECHECK_MS = 20_000;
const DROP_RECHECKS = 12;

/** Honours Retry-After / retry-after-ms when present; otherwise backs off 20s, 40s, … capped at 90s. */
export function retryDelayMs(err: unknown, attempt: number): number {
  const headers = (err as { headers?: Headers | Record<string, string> }).headers;
  const read = (name: string): string | null =>
    headers instanceof Headers ? headers.get(name) : ((headers as Record<string, string> | undefined)?.[name] ?? null);
  const ms = Number(read("retry-after-ms"));
  if (Number.isFinite(ms) && ms > 0) return Math.min(ms + 1000, 120_000);
  const seconds = Number(read("retry-after"));
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000 + 1000, 120_000);
  return Math.min(20_000 * attempt, 90_000);
}

type OpenAIClient = ReturnType<AIProjectClient["getOpenAIClient"]>;

/** The parts of a conversation item this module reads (newest first when listed). */
export interface ConversationItemView {
  type: string;
  role?: string;
  call_id?: string;
  name?: string;
  arguments?: string;
}

export type DropRecovery =
  /** The lost reply is in the conversation: continue from it without resending anything. */
  | { kind: "reply"; output: AgentResponse["output"] }
  /** Our input reached the conversation but no reply is stored yet (it may still be generating). */
  | { kind: "input_landed" }
  /** Our input never reached the conversation: resend the request unchanged. */
  | { kind: "resend" };

/**
 * After a dropped connection, where the conversation actually is. The server
 * may have finished the request we lost: its tool calls (or final message) are
 * then already in the conversation, and resending our input would leave those
 * calls unanswered. Pure: reads the conversation's newest items only.
 */
export function recoverFromConversation(itemsNewestFirst: ConversationItemView[], sentCallIds: string[]): DropRecovery {
  const latest = itemsNewestFirst[0];
  if (!latest) return { kind: "resend" };
  if (latest.type === "function_call" || latest.type === "reasoning") {
    // The reply's items since our last input, restored to their original order.
    const reply: ConversationItemView[] = [];
    for (const item of itemsNewestFirst) {
      if (item.type !== "function_call" && item.type !== "reasoning") break;
      reply.push(item);
    }
    const calls = reply.reverse().filter((i) => i.type === "function_call");
    // These are the calls we were answering: our tool output never arrived, so send it again.
    if (calls.some((c) => sentCallIds.includes(c.call_id ?? ""))) return { kind: "resend" };
    if (calls.length) return { kind: "reply", output: calls.map((c) => ({ type: "function_call", call_id: c.call_id, name: c.name, arguments: c.arguments })) };
    return { kind: "input_landed" };
  }
  if (latest.type === "message" && latest.role === "assistant") return { kind: "reply", output: [{ type: "message" }] };
  if (latest.type === "function_call_output") {
    return sentCallIds.includes(latest.call_id ?? "") ? { kind: "input_landed" } : { kind: "resend" };
  }
  // The turn's opening user message is the latest item: the first request's reply is not stored (yet).
  if (latest.type === "message" && latest.role === "user") return sentCallIds.length === 0 ? { kind: "input_landed" } : { kind: "resend" };
  return { kind: "resend" };
}

/** The parts of a Responses API result this module reads. */
interface AgentResponse {
  id: string;
  status?: string | null;
  error?: { message?: string } | null;
  incomplete_details?: { reason?: string } | null;
  output: { type: string; call_id?: string; name?: string; arguments?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } | null } | null;
}

/**
 * A dropped connection (no HTTP status): resending is safe because saves replace decisions by InspectionNo.
 * The OpenAI SDK's connection errors keep `name` "Error"; their class shows only on the constructor.
 */
/** The request hit the client-side timeout (MODEL_REQUEST_TIMEOUT_MS). */
export function isRequestTimeout(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return [err.name, err.constructor?.name].includes("APIConnectionTimeoutError") || /request timed out/i.test(err.message);
}

export function isDroppedConnection(err: unknown): boolean {
  if (!(err instanceof Error) || (err as { status?: number }).status !== undefined) return false;
  const code = (err.cause as { code?: unknown } | undefined)?.code;
  const kind = [err.name, err.constructor?.name];
  return (
    kind.includes("APIConnectionError") ||
    kind.includes("APIConnectionTimeoutError") ||
    /connection error|request timed out|terminated|other side closed|socket hang up|ECONNRESET|fetch failed/i.test(err.message) ||
    (typeof code === "string" && (code.startsWith("UND_ERR_") || code === "ECONNRESET"))
  );
}

export function isRunActive(run: P2ScheduleRun, now = Date.now()): boolean {
  return (
    (run.state === "preparing_source_data" || run.state === "agent_reviewing") &&
    now - Date.parse(run.updatedAt) < STALE_RUN_MS
  );
}

/** Marks runs that stopped without finishing (no activity past the stale window) as errors, so the UI never shows them as running forever. */
export async function reconcileInterruptedRuns(repository: P2Repository, date?: string): Promise<void> {
  const now = Date.now();
  for (const run of await repository.listRuns(date)) {
    if ((run.state === "preparing_source_data" || run.state === "agent_reviewing") && !isRunActive(run, now)) {
      await repository.updateRun(run.runId, (r) => ({
        ...r,
        state: "error",
        errorMessage: "The run was interrupted (no agent activity for 20 minutes, e.g. the server restarted). Start a new run.",
        log: appendLog(r.log, "Run marked as interrupted."),
      }));
    }
  }
}

function appendLog(log: P2RunLogEntry[], ...messages: string[]): P2RunLogEntry[] {
  const at = new Date().toISOString();
  return [...log, ...messages.map((message) => ({ at, message }))].slice(-MAX_LOG_ENTRIES);
}

/**
 * Validates preconditions and records a new run in "preparing_source_data".
 * The caller then runs executeP2ScheduleRun (in the background for the app).
 */
/**
 * Accepts the direction's mode names as aliases: "initial_schedule" is the
 * initial run and "absence_recovery" the scoped absence revision.
 * "unassigned_review" remains an explicit, test-only mode; "targeted_review"
 * reopens only the InspectionNos a supervisor lists (CLI / test use).
 */
export function parseRunMode(value: unknown): P2RunMode | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (value === "initial" || value === "initial_schedule") return "initial";
  if (value === "absence_revision" || value === "absence_recovery") return "absence_revision";
  if (value === "unassigned_review") return "unassigned_review";
  if (value === "targeted_review") return "targeted_review";
  throw new P2InputError('mode must be "initial_schedule" or "absence_recovery" (omit it for automatic).');
}

export interface CreateRunOptions {
  /**
   * Omitted = automatic: a scoped absence revision when an approved proposal
   * exists for the date and an absent inspector holds some of its
   * assignments; otherwise an initial run.
   */
  mode?: P2RunMode;
  /** "unassigned_review" / "targeted_review": the proposal to review (defaults to the latest completed run for the date). */
  baselineRunId?: string;
  /** "targeted_review" only: the InspectionNos to reopen; every other decision is carried forward unchanged. */
  inspectionNos?: string[];
}

export async function createP2ScheduleRun(
  repository: P2Repository,
  scheduleDate: string,
  options: CreateRunOptions = {},
): Promise<P2ScheduleRun> {
  const runtime = readP2AgentRuntime();
  const config = runtime === "claude" ? readP2ClaudeConfig() : readP2FoundryConfig();
  if (!config.ok) {
    throw new P2InputError(`The ${runtime === "claude" ? "Claude" : "Foundry"} agent runtime is not configured. Set ${config.missing.join(" and ")} in .env.local.`);
  }
  const modelName = "deployment" in config.config ? config.config.deployment : config.config.modelDeployment;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduleDate)) throw new P2InputError("Date must be YYYY-MM-DD.");

  const [manifest, reference, assumptions, dateInspections, pocScope] = await Promise.all([
    repository.getSourceManifest(),
    repository.getAssignmentLogicReference(),
    repository.getPocAssumptions(),
    repository.getInspectionsForDate(scheduleDate),
    repository.getActivePocScope(),
  ]);
  // Fixed POC scope selection (p2_poc_scope): excluded inspections are not sent to the agent. Source records are unchanged.
  const excludedNos = new Set((pocScope?.exclusions ?? []).map((e) => e.inspectionNo));
  const inspections = dateInspections.filter((i) => !excludedNos.has(i.inspectionNo));
  const runScope = pocScope
    ? {
        manifestVersion: pocScope.version,
        sourceInspectionCount: dateInspections.length,
        excludedInspectionNos: dateInspections.filter((i) => excludedNos.has(i.inspectionNo)).map((i) => i.inspectionNo),
      }
    : null;
  if (!manifest || !assumptions) throw new P2InputError("Source data has not been imported. Run `npm run p2:import`.");
  if (!reference?.available) {
    throw new P2InputError("The assignment logic reference file has not been imported. Add it to the data folder and re-run the import.");
  }
  if (inspections.length === 0) throw new P2InputError(`No inspections in the source data are due on ${scheduleDate}.`);

  await reconcileInterruptedRuns(repository, scheduleDate);
  if ((await repository.listRuns(scheduleDate)).some((r) => isRunActive(r))) {
    throw new P2InputError(`A proposal for ${scheduleDate} is already being prepared. Wait for it to finish.`);
  }

  const now = new Date().toISOString();
  // Absences on the original date and on every day of the next-available search window.
  const windowDays = new Set([scheduleDate, ...schedulingWindow(scheduleDate).searchDays]);
  const absenceEntries = (await repository.listAbsences()).filter((a) => windowDays.has(a.date));
  const scoped =
    options.mode === "unassigned_review"
      ? await prepareUnassignedReviewScope(repository, scheduleDate, inspections, absenceEntries, options.baselineRunId)
      : options.mode === "targeted_review"
        ? await prepareTargetedReviewScope(repository, scheduleDate, inspections, absenceEntries, options.baselineRunId, options.inspectionNos ?? [])
        : await prepareRevisionScope(repository, scheduleDate, inspections, absenceEntries, options.mode);
  const previous = scoped ? null : await repository.getLatestCompletedRun(scheduleDate);
  // Data-quality gate (initial runs): invalid records get a needs_clarification decision and are never offered to the agent.
  const quality = scoped ? [] : inspections.map((i) => ({ inspection: i, result: checkInspectionDataQuality(i) })).filter((q) => !q.result.ok);
  const qualityDecisions = quality.map((q) => dataQualityDecision(q.inspection, q.result));
  const qualityNote = quality.length ? ` Data-quality check: ${quality.length} record(s) need clarification before scheduling and are not sent to the agent (${quality.map((q) => q.inspection.inspectionNo).join(", ")}).` : "";
  const scopeNote = runScope ? ` POC scope v${runScope.manifestVersion}: ${runScope.excludedInspectionNos.length} capacity exception(s) excluded.` : "";
  const logMessage = (!scoped
    ? `Preparing source data: ${inspections.length} inspections, ${absenceEntries.length} absence entr${absenceEntries.length === 1 ? "y" : "ies"}` +
      (previous ? `, previous proposal ${previous.runId} as context.` : ".")
    : scoped.scope.kind === "absence"
      ? `Preparing scoped absence revision of approved proposal ${scoped.scope.baselineRunId}: ${scoped.scope.affectedInspectionNos.length} affected inspection(s) of absent ${scoped.scope.absentInspectorIds.join(", ")} opened for re-decision; ${scoped.carriedAssignments.length} carried forward unchanged.`
      : scoped.scope.kind === "targeted_review"
        ? `Preparing targeted review of proposal ${scoped.scope.baselineRunId}: ${scoped.scope.affectedInspectionNos.length} listed inspection(s) opened for re-decision (${scoped.scope.affectedInspectionNos.join(", ")}); ${scoped.carriedAssignments.length} carried forward unchanged.`
        : `Preparing unassigned review of proposal ${scoped.scope.baselineRunId}: ${scoped.scope.affectedInspectionNos.length} unassigned inspection(s) opened for re-decision; ${scoped.carriedAssignments.length} carried forward unchanged.`) + scopeNote + qualityNote;
  // A scoped revision follows its baseline's travel rules: over a proposal planned before the POC travel
  // simulator, carried-forward and reopened trips keep that proposal's travel instead of mixing two methods.
  const baselineAssumptions = scoped ? (await repository.getRun(scoped.scope.baselineRunId))?.assumptions : undefined;
  const runAssumptions =
    baselineAssumptions && !baselineAssumptions.travelSimulation
      ? (({ travelSimulation: _unused, ...rest }) => rest)(assumptions)
      : assumptions;
  return repository.createRun({
    runId: `run-${now.slice(0, 19).replace(/[-:T]/g, "")}-${randomUUID().slice(0, 8)}`,
    scheduleDate,
    createdAt: now,
    updatedAt: now,
    state: "preparing_source_data",
    errorMessage: null,
    mode: !scoped ? "initial" : scoped.scope.kind === "absence" ? "absence_revision" : scoped.scope.kind,
    revisionScope: scoped?.scope ?? null,
    previousRunId: scoped ? scoped.scope.baselineRunId : (previous?.runId ?? null),
    assumptions: runAssumptions,
    absenceEntries,
    totalInspections: inspections.length,
    batches: [],
    draftAssignments: scoped?.carriedAssignments ?? qualityDecisions.map((d) => d.assignment),
    draftUnresolvedItems: scoped?.carriedUnresolved ?? qualityDecisions.map((d) => d.unresolved),
    proposal: null,
    agent: {
      name: null,
      version: null,
      model: runtime === "claude" ? `claude:${modelName}` : modelName,
      conversationIds: [],
      responseCount: 0,
      inputTokens: 0,
      outputTokens: 0,
    },
    log: [{ at: now, message: logMessage }],
    pocScope: runScope,
    dataQuality: scoped ? null : { invalid: quality.map((q) => ({ inspectionNo: q.inspection.inspectionNo, issues: q.result.issues })) },
  });
}

/**
 * Scope of a scoped absence revision: storage lookups only. It finds the
 * approved baseline, lists the baseline inspections assigned to an absent
 * inspector (the only ones reopened), and copies every other baseline
 * decision forward verbatim. It makes no scheduling decision; the agent
 * re-decides every reopened inspection.
 */
async function prepareRevisionScope(
  repository: P2Repository,
  scheduleDate: string,
  inspections: { inspectionNo: string }[],
  absenceEntries: P2AbsenceEntry[],
  mode: P2RunMode | undefined,
): Promise<PreparedScope | null> {
  if (mode === "initial" || mode === "unassigned_review" || mode === "targeted_review") return null;
  const approved = await repository.getLatestApprovedRun(scheduleDate);
  const baseline = approved?.run.proposal;
  // Reopened: baseline bookings (today or a proposed later day) whose inspector is absent on that booking's day.
  const affected = baseline ? affectedByAbsence(baseline, absenceEntries, scheduleDate) : [];
  const absentIds = [...new Set(affected.map((a) => a.proposedInspectorId!))];

  if (!approved || !baseline || affected.length === 0) {
    if (mode !== "absence_revision") return null;
    // An explicit absence recovery never falls back to a full-day run.
    throw new P2InputError(
      !approved
        ? NO_APPROVED_PROPOSAL
        : absenceEntries.length === 0
          ? `No inspector is marked absent for ${scheduleDate}; absence recovery cannot start.`
          : "The inspector marked absent has no assigned inspections in the approved proposal, so there is nothing to recover.",
    );
  }
  return carryForward(
    { kind: "absence", baselineRunId: approved.run.runId, baselineApprovedAt: approved.approvedAt, absentInspectorIds: absentIds, affectedInspectionNos: affected.map((a) => a.inspectionNo) },
    baseline,
    inspections,
  );
}

/**
 * Scope of an unassigned review: the given (or latest completed) proposal is
 * the baseline and only its "unassigned" inspections are reopened. Lookups
 * and copying only; the agent re-decides each reopened inspection. Needs no
 * approval — it produces a new proposal for the supervisor to review.
 */
async function prepareUnassignedReviewScope(
  repository: P2Repository,
  scheduleDate: string,
  inspections: { inspectionNo: string }[],
  absenceEntries: P2AbsenceEntry[],
  baselineRunId: string | undefined,
): Promise<PreparedScope> {
  const baselineRun = baselineRunId ? await repository.getRun(baselineRunId) : await repository.getLatestCompletedRun(scheduleDate);
  if (!baselineRun?.proposal || baselineRun.state !== "completed" || baselineRun.scheduleDate !== scheduleDate) {
    throw new P2InputError(`An unassigned review needs a finalised proposal for ${scheduleDate}${baselineRunId ? ` (run ${baselineRunId} is not one)` : ""}.`);
  }
  const affected = baselineRun.proposal.assignments.filter((a) => a.result === "unassigned");
  if (affected.length === 0) throw new P2InputError("The baseline proposal has no unassigned inspections to review.");
  return carryForward(
    {
      kind: "unassigned_review",
      baselineRunId: baselineRun.runId,
      baselineApprovedAt: null,
      absentInspectorIds: [...new Set(absenceEntries.map((a) => a.inspectorId))],
      affectedInspectionNos: affected.map((a) => a.inspectionNo),
    },
    baselineRun.proposal,
    inspections,
  );
}

/**
 * Targeted review: reopen exactly the InspectionNos a supervisor listed from a
 * finalised proposal; every other decision is carried forward unchanged. It
 * only selects what the agent re-decides — it decides nothing itself.
 */
async function prepareTargetedReviewScope(
  repository: P2Repository,
  scheduleDate: string,
  inspections: { inspectionNo: string }[],
  absenceEntries: P2AbsenceEntry[],
  baselineRunId: string | undefined,
  inspectionNos: string[],
): Promise<PreparedScope> {
  const baselineRun = baselineRunId ? await repository.getRun(baselineRunId) : await repository.getLatestCompletedRun(scheduleDate);
  if (!baselineRun?.proposal || baselineRun.state !== "completed" || baselineRun.scheduleDate !== scheduleDate) {
    throw new P2InputError(`A targeted review needs a finalised proposal for ${scheduleDate}${baselineRunId ? ` (run ${baselineRunId} is not one)` : ""}.`);
  }
  const listed = [...new Set(inspectionNos.map((no) => no.trim()).filter(Boolean))];
  if (listed.length === 0) throw new P2InputError("A targeted review needs the InspectionNos to reopen.");
  const inBaseline = new Set(baselineRun.proposal.assignments.map((a) => a.inspectionNo));
  const unknown = listed.filter((no) => !inBaseline.has(no));
  if (unknown.length) throw new P2InputError(`Not in proposal ${baselineRun.runId}: ${unknown.join(", ")}.`);
  return carryForward(
    {
      kind: "targeted_review",
      baselineRunId: baselineRun.runId,
      baselineApprovedAt: null,
      absentInspectorIds: [...new Set(absenceEntries.map((a) => a.inspectorId))],
      affectedInspectionNos: listed,
    },
    baselineRun.proposal,
    inspections,
  );
}

interface PreparedScope {
  scope: P2RevisionScope;
  carriedAssignments: P2ProposedAssignment[];
  carriedUnresolved: P2UnresolvedItem[];
}

/**
 * Copies every baseline decision outside the scope forward verbatim; the
 * scoped ones are left for the agent. `inspections` is the run's POC scope, so
 * a baseline decision for an inspection now excluded from scope is not
 * carried into the new run (its source record and the baseline stay as they are).
 */
function carryForward(scope: P2RevisionScope, baseline: P2ScheduleProposal, inspections: { inspectionNo: string }[]): PreparedScope {
  const covered = new Set(baseline.assignments.map((a) => a.inspectionNo));
  if (inspections.some((i) => !covered.has(i.inspectionNo))) {
    throw new P2InputError("The source data has changed since the baseline proposal. Create a new initial proposal instead.");
  }
  const inScope = new Set(inspections.map((i) => i.inspectionNo));
  const affectedNos = new Set(scope.affectedInspectionNos.filter((no) => inScope.has(no)));
  return {
    scope: { ...scope, affectedInspectionNos: [...affectedNos] },
    // Unchanged relative to the baseline, so no change explanation applies to them.
    carriedAssignments: baseline.assignments
      .filter((a) => inScope.has(a.inspectionNo) && !affectedNos.has(a.inspectionNo))
      .map((a) => ({ ...a, changeFromPreviousProposal: null })),
    carriedUnresolved: baseline.unresolvedItems.filter(
      (u) => u.inspectionNo === null || (inScope.has(u.inspectionNo) && !affectedNos.has(u.inspectionNo)),
    ),
  };
}

// ── Agent version ────────────────────────────────────────────────────────────

const agentCacheKey = Symbol.for("inspectiq.p2.agentVersion");
type GlobalWithAgent = typeof globalThis & { [agentCacheKey]?: Map<string, Promise<{ name: string; version: string }>> };

/** Creates (once per process and definition) the agent version this app runs against. */
function ensureAgentVersion(client: AIProjectClient, config: P2FoundryConfig): Promise<{ name: string; version: string }> {
  const instructions = buildP2AgentInstructions();
  const definitionHash = createHash("sha256")
    .update(JSON.stringify([instructions, P2_AGENT_TOOLS, config.modelDeployment, config.reasoningEffort]))
    .digest("hex")
    .slice(0, 16);

  const g = globalThis as GlobalWithAgent;
  const cache = (g[agentCacheKey] ??= new Map());
  let pending = cache.get(definitionHash);
  if (!pending) {
    pending = client.agents
      .createVersion(
        P2_AGENT_NAME,
        {
          kind: "prompt",
          model: config.modelDeployment,
          instructions,
          tools: P2_AGENT_TOOLS,
          reasoning: { effort: config.reasoningEffort },
        },
        {
          description: "P2 Foundry Inspection Scheduling Agent (POC). Proposes a daily inspection schedule for supervisor review; does not update Accela.",
          metadata: { definitionHash },
        },
      )
      .then((v) => ({ name: v.name, version: v.version }));
    pending.catch(() => cache.delete(definitionHash));
    cache.set(definitionHash, pending);
  }
  return pending;
}

// ── Execution ────────────────────────────────────────────────────────────────

export class AgentTurnRunner {
  private readonly trace = new TraceAccumulator();
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;

  constructor(
    private readonly openai: OpenAIClient,
    private readonly agent: { name: string; version: string },
    private readonly repository: P2Repository,
    private readonly ctx: P2ToolContext,
    /** Tests replace the waits between retries. */
    options: { sleep?: (ms: number, signal?: AbortSignal) => Promise<void> } = {},
  ) {
    this.sleep = options.sleep ?? sleepUnlessStopped;
  }

  /**
   * One Responses call. Rate limits (429) and transient server errors are
   * retried after the server's Retry-After (or a growing back-off), logged on
   * the run so the UI shows the pause. Retrying resends the identical request;
   * it never alters what the agent is asked or given. A request that runs past
   * MODEL_REQUEST_TIMEOUT_MS is abandoned and, like a dropped connection,
   * continued from the saved conversation rather than blindly resent.
   */
  private async respond(body: Record<string, unknown>): Promise<AgentResponse> {
    let recheck = 0;
    for (let attempt = 1; ; attempt += 1) {
      throwIfStopped(this.ctx.signal);
      try {
        this.trace.add({ modelRequests: 1 });
        return (await this.trace.time("modelMs", () =>
          this.openai.responses.create(body as never, {
            body: { agent_reference: { name: this.agent.name, version: this.agent.version, type: "agent_reference" } },
            maxRetries: 0,
            timeout: MODEL_REQUEST_TIMEOUT_MS,
            signal: this.ctx.signal,
          }),
        )) as unknown as AgentResponse;
      } catch (err) {
        throwIfStopped(this.ctx.signal);
        const status = (err as { status?: number }).status;
        const timedOut = isRequestTimeout(err);
        const retryable = status === 429 || status === 408 || (status !== undefined && status >= 500) || isDroppedConnection(err);
        if (timedOut) this.trace.add({ timeouts: 1 });
        if (!retryable || attempt >= MAX_RESPONSE_ATTEMPTS) {
          if (timedOut) {
            await this.log(`Model request timed out after ${MODEL_REQUEST_TIMEOUT_MS / 1000}s and could not be continued safely.`);
            throw new Error(`Model request timed out after ${MODEL_REQUEST_TIMEOUT_MS / 1000}s. The agent's saved decisions are kept; resume this run to continue.`);
          }
          throw err;
        }
        const waitMs = retryDelayMs(err, attempt);
        this.trace.add({ retries: 1, rateLimitWaits: status === 429 ? 1 : 0, retryWaitMs: waitMs });
        const delta = this.trace.flush();
        await this.repository.updateRun(this.ctx.runId, (r) => ({
          ...addTrace(r, delta),
          log: appendLog(
            r.log,
            status === 429
              ? `Model rate limit reached (deployment tokens-per-minute quota); waiting ${Math.round(waitMs / 1000)}s before retrying.`
              : timedOut
                ? `Model request timed out after ${MODEL_REQUEST_TIMEOUT_MS / 1000}s; stopped waiting. Checking the saved conversation in ${Math.round(waitMs / 1000)}s before continuing (saved decisions are kept).`
                : `Foundry request failed (${status ?? "connection"}); retrying in ${Math.round(waitMs / 1000)}s.`,
          ),
        }));
        await this.sleep(waitMs, this.ctx.signal);

        // A dropped connection (or a timeout) may have lost a reply the server still stored: continue from the conversation instead of resending blindly.
        if (status === undefined && isDroppedConnection(err) && typeof body.conversation === "string") {
          const sent = Array.isArray(body.input) ? (body.input as { call_id?: string }[]).map((i) => i.call_id ?? "") : [];
          for (;;) {
            const page = await this.openai.conversations.items.list(body.conversation, { order: "desc", limit: 40 }, { signal: this.ctx.signal });
            const recovery = recoverFromConversation(page.data as unknown as ConversationItemView[], sent);
            if (recovery.kind === "reply") {
              await this.log("Connection recovered: the agent's reply was already saved in the conversation; continuing from it.");
              return { id: "recovered", status: "completed", output: recovery.output, usage: null };
            }
            if (recovery.kind === "resend") break;
            if (recheck >= DROP_RECHECKS) {
              // Our input is in the conversation but no reply arrived: ask for the reply without resending the input.
              await this.log("Connection recovered: no reply was saved; asking the agent to continue from the conversation.");
              body = { conversation: body.conversation };
              break;
            }
            recheck += 1;
            await this.sleep(DROP_RECHECK_MS, this.ctx.signal);
          }
        }
      }
    }
  }

  private async log(message: string): Promise<void> {
    await this.repository.updateRun(this.ctx.runId, (r) => ({ ...r, log: appendLog(r.log, message) }));
  }

  /** One turn: a fresh conversation with a single task message, run until the agent stops calling tools (or its save ends the turn). */
  async run(taskMessage: string, options: TurnOptions = {}): Promise<void> {
    throwIfStopped(this.ctx.signal);
    const conversation = await this.openai.conversations.create(
      { items: [{ type: "message", role: "user", content: taskMessage }] },
      { signal: this.ctx.signal },
    );
    await this.repository.updateRun(this.ctx.runId, (r) => ({
      ...r,
      agent: { ...r.agent, conversationIds: [...r.agent.conversationIds, conversation.id] },
    }));

    let response = await this.respond({ conversation: conversation.id });
    for (let round = 0; ; round += 1) {
      if (response.status === "failed") {
        throw new Error(`Foundry response failed: ${response.error?.message ?? "no error message"}`);
      }
      throwIfStopped(this.ctx.signal);
      const calls = response.output.filter((o) => o.type === "function_call" && o.call_id && o.name);
      const usage = response.usage;

      if (calls.length === 0) {
        await this.repository.updateRun(this.ctx.runId, (r) => ({
          ...this.withUsage(r, usage),
          log:
            response.status === "incomplete"
              ? appendLog(r.log, `Agent response was cut short (${response.incomplete_details?.reason ?? "unknown reason"}).`)
              : r.log,
        }));
        return;
      }
      if (round >= MAX_TOOL_ROUNDS_PER_TURN) {
        throw new Error(`The agent exceeded ${MAX_TOOL_ROUNDS_PER_TURN} tool rounds in one turn.`);
      }

      const outputs: { type: "function_call_output"; call_id: string; output: string }[] = [];
      const results: { name: string; output: string }[] = [];
      const messages: string[] = [];
      for (const call of calls) {
        const result = await this.trace.time("toolMs", () => executeP2Tool(call.name!, call.arguments ?? "{}", this.ctx));
        this.trace.add({ toolCalls: 1, toolResponseChars: result.output.length });
        outputs.push({ type: "function_call_output", call_id: call.call_id!, output: result.output });
        results.push({ name: call.name!, output: result.output });
        if (result.logMessage) messages.push(result.logMessage);
        else if (result.output.includes('"errors"') || result.output.startsWith('{"error"')) {
          messages.push(`Agent's ${call.name} call was rejected (shape/reference check); returned to the agent to correct.`);
        }
      }
      const reads = calls.filter((c) => c.name!.startsWith("get_")).map((c) => c.name!);
      if (reads.length) messages.unshift(`Agent reviewing: ${[...new Set(reads)].join(", ")}`);

      await this.trace.time("storageMs", () =>
        this.repository.updateRun(this.ctx.runId, (r) => ({ ...this.withUsage(r, usage), log: appendLog(r.log, ...messages) })),
      );
      if (turnEndsAfterSave(results, options)) return;
      response = await this.respond({ conversation: conversation.id, input: outputs });
    }
  }

  private withUsage(run: P2ScheduleRun, usage: AgentResponse["usage"]): P2ScheduleRun {
    const traced = addTrace(run, this.trace.flush());
    return {
      ...traced,
      agent: {
        ...traced.agent,
        responseCount: traced.agent.responseCount + 1,
        inputTokens: traced.agent.inputTokens + (usage?.input_tokens ?? 0),
        outputTokens: traced.agent.outputTokens + (usage?.output_tokens ?? 0),
        cacheReadInputTokens: (traced.agent.cacheReadInputTokens ?? 0) + (usage?.input_tokens_details?.cached_tokens ?? 0),
      },
    };
  }
}

function savedCount(run: P2ScheduleRun): number {
  return new Set(run.draftAssignments.map((a) => a.inspectionNo)).size;
}

async function requireRun(repository: P2Repository, runId: string): Promise<P2ScheduleRun> {
  const run = await repository.getRun(runId);
  if (!run) throw new Error(`Run ${runId} disappeared from storage.`);
  return run;
}

export interface TurnOptions {
  /**
   * End the turn once a save_schedule_proposal_batch call succeeds, instead of
   * sending one more (full-context) request only for the agent's closing reply.
   * The next turn starts a fresh conversation that reads the saved draft back.
   */
  endAfterBatchSave?: boolean;
}

interface TurnRunner {
  run(taskMessage: string, options?: TurnOptions): Promise<void>;
}

/**
 * Whether a tool round ends the turn: a saved final proposal always does; a
 * saved batch does when the turn asks for that. Orchestration only — it never
 * changes what the agent saved.
 */
export function turnEndsAfterSave(results: { name: string; output: string }[], options: TurnOptions = {}): boolean {
  const saved = (name: string) =>
    results.some((r) => {
      if (r.name !== name) return false;
      try {
        return (JSON.parse(r.output) as { saved?: unknown }).saved === true;
      } catch {
        return false;
      }
    });
  return saved("save_schedule_proposal") || (options.endAfterBatchSave === true && saved("save_schedule_proposal_batch"));
}

/**
 * Optional reasoning effort for scoped revisions (absence recovery), which decide only a few inspections:
 * P2_RECOVERY_REASONING_EFFORT=low|medium|high. Unset = the same effort as full runs.
 */
function recoveryEffort(): P2FoundryConfig["reasoningEffort"] | undefined {
  const v = process.env.P2_RECOVERY_REASONING_EFFORT?.trim().toLowerCase();
  return v === "low" || v === "medium" || v === "high" ? v : undefined;
}

/** GPT runtime (Foundry Agent Service). */
async function startFoundryOpenAIRunner(
  repository: P2Repository,
  ctx: P2ToolContext,
  effortOverride?: P2FoundryConfig["reasoningEffort"],
): Promise<TurnRunner> {
  const config = readP2FoundryConfig();
  if (!config.ok) throw new Error(`Foundry is not configured (${config.missing.join(", ")}).`);
  const client = new AIProjectClient(config.config.projectEndpoint, new DefaultAzureCredential());
  const agent = await ensureAgentVersion(client, effortOverride ? { ...config.config, reasoningEffort: effortOverride } : config.config);
  await repository.updateRun(ctx.runId, (r) => ({
    ...r,
    state: "agent_reviewing",
    agent: { ...r.agent, name: agent.name, version: agent.version },
    log: appendLog(r.log, `Agent reviewing: ${agent.name} v${agent.version} on ${config.config.modelDeployment}.`),
  }));
  return new AgentTurnRunner(client.getOpenAIClient(), agent, repository, ctx);
}

/** Claude runtime (Messages API on a Foundry Claude deployment): same instructions, tools, and validation. */
async function startClaudeRunner(repository: P2Repository, ctx: P2ToolContext): Promise<TurnRunner> {
  const config = readP2ClaudeConfig();
  if (!config.ok) throw new Error(`Claude runtime is not configured (${config.missing.join(", ")}).`);
  const version = `claude-${createHash("sha256")
    .update(JSON.stringify([buildP2AgentInstructions(), P2_AGENT_TOOLS, config.config.deployment, config.config.effort]))
    .digest("hex")
    .slice(0, 12)}`;
  await repository.updateRun(ctx.runId, (r) => ({
    ...r,
    state: "agent_reviewing",
    agent: { ...r.agent, name: P2_AGENT_NAME, version },
    log: appendLog(
      r.log,
      `Agent reviewing: ${P2_AGENT_NAME} (${version}) on Claude deployment ${config.config.deployment} (effort ${config.config.effort}).`,
    ),
  }));
  return new ClaudeTurnRunner(createP2ClaudeClient(config.config), config.config, repository, ctx, {
    appendLog,
    retryDelayMs,
    maxAttempts: MAX_RESPONSE_ATTEMPTS,
  });
}

/**
 * Re-opens a run that ended in error before the agent finalised it, so
 * executeP2ScheduleRun can continue from the agent's saved draft (each turn
 * reads the draft back; nothing is re-decided by code). Used after an
 * infrastructure failure such as the machine sleeping mid-run.
 */
export async function resumeP2ScheduleRun(repository: P2Repository, runId: string): Promise<P2ScheduleRun> {
  const run = await repository.getRun(runId);
  if (!run) throw new P2InputError(`Unknown run "${runId}".`);
  if ((run.state !== "error" && run.state !== "cancelled") || run.proposal) {
    throw new P2InputError("Only a run that ended in error or was stopped, without a proposal, can be resumed.");
  }
  await reconcileInterruptedRuns(repository, run.scheduleDate);
  if ((await repository.listRuns(run.scheduleDate)).some((r) => r.runId !== runId && isRunActive(r))) {
    throw new P2InputError(`Another proposal for ${run.scheduleDate} is being prepared. Wait for it to finish.`);
  }
  const decided = savedCount(run);
  return repository.updateRun(runId, (r) => ({
    ...r,
    state: "agent_reviewing",
    errorMessage: null,
    cancelRequestedAt: null,
    log: appendLog(r.log, `Resuming after an interruption (${r.errorMessage ?? "error"}): ${decided} of ${r.totalInspections} decisions already saved by the agent.`),
  }));
}

const STOP_POLL_MS = 3000;
export const STOPPED_MESSAGE = "Stopped by the supervisor. The agent's partial draft is kept; no proposal was saved.";

/**
 * Supervisor "Stop": records the request on the run, marks it stopped at once,
 * and aborts it immediately if it executes in this process (its in-flight model
 * request and any retry wait are cancelled). A run executing elsewhere notices
 * the stored request within a few seconds. Only a preparing or reviewing run
 * can be stopped; what the agent already saved stays as it is.
 */
export async function requestRunStop(repository: P2Repository, runId: string): Promise<P2ScheduleRun> {
  const run = await repository.getRun(runId);
  if (!run) throw new P2InputError(`Unknown run "${runId}".`);
  if (run.state !== "preparing_source_data" && run.state !== "agent_reviewing") {
    throw new P2InputError("Only a run that is still being prepared or reviewed can be stopped.");
  }
  const now = new Date().toISOString();
  const stopped = await repository.updateRun(runId, (r) => ({
    ...r,
    cancelRequestedAt: now,
    state: "cancelled",
    errorMessage: STOPPED_MESSAGE,
    trace: r.trace ? { ...r.trace, finishedAt: now } : r.trace,
    log: appendLog(r.log, "Stop requested by the supervisor. Agent stopped. No further processing."),
  }));
  abortRegisteredRun(runId);
  return stopped;
}

/** Drives the agent through batch turns and a final turn. Never throws: failures are recorded on the run. */
export async function executeP2ScheduleRun(repository: P2Repository, runId: string): Promise<P2ScheduleRun> {
  const controller = registerRunController(runId);
  // A stop requested from another process (e.g. the portal while the CLI runs this) is noticed within a few seconds.
  const watcher = setInterval(() => {
    void repository.getRun(runId).then((r) => {
      if (r?.cancelRequestedAt) controller.abort();
    });
  }, STOP_POLL_MS);
  try {
    const initial = await repository.updateRun(runId, (r) => (r.trace ? r : { ...r, trace: emptyTrace(new Date().toISOString()) }));
    const ctx: P2ToolContext = { repository, runId, scheduleDate: initial.scheduleDate, signal: controller.signal };
    const runner =
      readP2AgentRuntime() === "claude"
        ? await startClaudeRunner(repository, ctx)
        : await startFoundryOpenAIRunner(repository, ctx, initial.revisionScope ? recoveryEffort() : undefined);
    const mode = initial.previousRunId ? "revision" : "initial";
    const maxTurns = Math.ceil(initial.totalInspections / MIN_BATCH_FOR_TURN_LIMIT) + EXTRA_TURNS;
    let turnsWithoutProgress = 0;

    for (let turn = 1; turn <= maxTurns; turn += 1) {
      throwIfStopped(controller.signal);
      const before = savedCount(await requireRun(repository, runId));
      if (before >= initial.totalInspections) break;
      await runner.run(
        initial.revisionScope
          ? scopedRevisionTurnMessage({
              runId,
              scheduleDate: initial.scheduleDate,
              kind: initial.revisionScope.kind,
              absentInspectorIds: initial.revisionScope.absentInspectorIds,
              affectedCount: initial.revisionScope.affectedInspectionNos.length,
              remainingCount: initial.totalInspections - before,
            })
          : batchTurnMessage({
              runId,
              scheduleDate: initial.scheduleDate,
              mode,
              absenceCount: initial.absenceEntries.length,
              savedCount: before,
              totalInspections: initial.totalInspections,
            }),
        // A batch turn is done once its batch is saved; a scoped revision saves and finalises in the same turn.
        { endAfterBatchSave: !initial.revisionScope },
      );
      const after = savedCount(await requireRun(repository, runId));
      turnsWithoutProgress = after > before ? 0 : turnsWithoutProgress + 1;
      if (turnsWithoutProgress >= 2) throw new Error("The agent saved no new decisions in two consecutive turns.");
    }

    const decided = savedCount(await requireRun(repository, runId));
    if (decided < initial.totalInspections) {
      throw new Error(`The agent decided ${decided} of ${initial.totalInspections} inspections within ${maxTurns} turns.`);
    }

    // A scoped revision usually finalises in the same turn as its only batch; ask separately only if it has not.
    if (!(await requireRun(repository, runId)).proposal) {
      await repository.updateRun(runId, (r) => ({ ...r, log: appendLog(r.log, "All inspections decided. Asking the agent to review and finalise.") }));
    }
    for (let attempt = 1; attempt <= 2 && !(await requireRun(repository, runId)).proposal; attempt += 1) {
      throwIfStopped(controller.signal);
      await runner.run(
        initial.revisionScope
          ? scopedRevisionFinalMessage({ runId, scheduleDate: initial.scheduleDate, kind: initial.revisionScope.kind })
          : finalTurnMessage({ runId, scheduleDate: initial.scheduleDate, totalInspections: initial.totalInspections }),
      );
    }
    if (!(await requireRun(repository, runId)).proposal) throw new Error("The agent did not finalise the proposal.");

    throwIfStopped(controller.signal);
    return await repository.updateRun(runId, (r) => ({
      ...r,
      state: "completed",
      trace: r.trace ? { ...r.trace, finishedAt: new Date().toISOString() } : r.trace,
      log: appendLog(r.log, `Proposal ready (agent status: ${r.proposal?.status}).`),
    }));
  } catch (err) {
    if (isStopError(err, controller.signal)) {
      return repository.updateRun(runId, (r) => ({
        ...r,
        trace: r.trace ? { ...r.trace, finishedAt: r.trace.finishedAt ?? new Date().toISOString() } : r.trace,
        state: "cancelled",
        errorMessage: STOPPED_MESSAGE,
        log: r.state === "cancelled" ? r.log : appendLog(r.log, "Agent stopped. No further processing."),
      }));
    }
    const message = err instanceof Error ? err.message : String(err);
    try {
      return await repository.updateRun(runId, (r) =>
        // A run the supervisor stopped stays stopped, whatever failed while it wound down.
        r.state === "cancelled"
          ? r
          : {
              ...r,
              trace: r.trace ? { ...r.trace, finishedAt: new Date().toISOString() } : r.trace,
              state: "error",
              errorMessage: message,
              log: appendLog(r.log, `Error: ${message}`),
            },
      );
    } catch {
      throw err;
    }
  } finally {
    clearInterval(watcher);
    unregisterRunController(runId, controller);
  }
}
