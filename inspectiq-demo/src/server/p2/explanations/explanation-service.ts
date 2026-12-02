import { createHash, randomUUID } from "node:crypto";
import { P2InputError, type P2Repository } from "@/server/p2/repository-core";
import type { P2Explanation, P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

/**
 * On-demand Explanation Agent (read-only). Called only when a supervisor asks
 * "Why?" about one saved decision. It reads that decision and the source rows
 * named by the decision's own IDs, and asks the model for a plain-English
 * explanation. It has no tools and no write path other than saving the
 * explanation text: it cannot create or change a schedule, approve, reject,
 * publish, notify, or touch Accela.
 *
 * Saved once per run + inspection + decision version; asking again returns the
 * saved text without a model call.
 */

export interface ExplanationModel {
  /** Model/deployment label recorded with the explanation. */
  readonly label: string;
  explain(input: { instructions: string; prompt: string }): Promise<{ text: string; inputTokens: number; outputTokens: number }>;
}

export const EXPLANATION_INSTRUCTIONS = [
  "You are the P2 Explanation Agent. You explain one scheduling decision that the P2 Scheduling Agent already made and saved.",
  "Use only the JSON you are given: the saved decision, the inspection's source row, the listed inspectors' source rows and saved schedules, the unresolved items, and the POC assumptions.",
  "Explain in plain English, for a County supervisor, why the decision is what it is: the required discipline, why this inspector and time (or why no safe slot / what source data is missing), travel, and district.",
  "Do not recommend a different assignment, do not say the schedule should or will change, and do not re-decide anything. If the data given does not support part of the decision, say that plainly.",
  "Never state or imply that Accela, any schedule, or any inspector was updated or notified.",
  "Keep it under 180 words. Use short paragraphs or a few bullet points.",
].join("\n");

const MAX_INSPECTORS_IN_CONTEXT = 20;

/** Stable hash of a saved decision: the cache key's version part. A changed decision gets a new explanation. */
export function decisionVersion(decision: P2ProposedAssignment): string {
  const canonical = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(canonical)
      : value && typeof value === "object"
        ? Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, canonical(v)]))
        : value;
  return createHash("sha256").update(JSON.stringify(canonical(decision))).digest("hex").slice(0, 16);
}

function findDecision(run: P2ScheduleRun, inspectionNo: string): P2ProposedAssignment {
  const decisions = run.proposal?.assignments ?? run.draftAssignments;
  const decision = decisions.find((a) => a.inspectionNo === inspectionNo);
  if (!decision) throw new P2InputError(`Run ${run.runId} has no saved decision for inspection ${inspectionNo}.`);
  return decision;
}

/** Everything the model sees: the saved decision and source rows selected only by the IDs that decision names. */
export async function buildExplanationPrompt(repository: P2Repository, run: P2ScheduleRun, decision: P2ProposedAssignment): Promise<string> {
  const [inspections, disciplines, districts, known] = await Promise.all([
    repository.getInspectionsForDate(run.scheduleDate),
    repository.getInspectorDisciplines(),
    repository.getInspectorDistricts(),
    repository.getKnownInspectors(),
  ]);
  const districtOf = (no: string) => inspections.find((i) => i.inspectionNo === no)?.inspectionDistrict ?? null;
  const inspection = inspections.find((i) => i.inspectionNo === decision.inspectionNo) ?? null;
  const refIds = (decision.sourceRefs ?? []).filter((r) => r.startsWith("DISC:")).map((r) => r.slice(5));
  const ids = [
    ...new Set([
      ...(decision.proposedInspectorId ? [decision.proposedInspectorId] : []),
      ...refIds,
      ...(decision.unassignedEvidence?.qualifiedInspectorsConsidered ?? []),
    ]),
  ].slice(0, MAX_INSPECTORS_IN_CONTEXT);
  const assignments = run.proposal?.assignments ?? run.draftAssignments;
  const previous = run.previousRunId ? (await repository.getRun(run.previousRunId))?.proposal ?? null : null;

  return JSON.stringify({
    question:
      decision.result === "assigned"
        ? "Why this assignment, and why was this inspector selected?"
        : "Why was this inspection unresolved?",
    savedDecision: decision,
    inspectionSourceRow: inspection,
    inspectors: ids.map((id) => ({
      inspectorId: id,
      inspectorName: known.find((k) => k.inspectorId === id)?.inspectorName ?? null,
      disciplines: disciplines.filter((d) => d.inspectorId === id).map((d) => d.discipline),
      coversInspectionDistrict: inspection?.inspectionDistrict
        ? districts.some((d) => d.inspectorId === id && d.district === inspection.inspectionDistrict)
        : null,
      savedSchedule: assignments
        .filter((a) => a.result === "assigned" && a.proposedInspectorId === id)
        .sort((a, b) => (a.startTime ?? "").localeCompare(b.startTime ?? ""))
        .map((a) => ({
          inspectionNo: a.inspectionNo,
          inspectionDistrict: districtOf(a.inspectionNo),
          parcelNumber: inspections.find((i) => i.inspectionNo === a.inspectionNo)?.parcelNumber ?? null,
          travelType: a.travelType ?? null,
          travelMinutesBefore: a.travelMinutesBefore,
          startTime: a.startTime,
          endTime: a.endTime,
        })),
      recordedAbsent: run.absenceEntries.some((a) => a.inspectorId === id),
    })),
    unresolvedItems: (run.proposal?.unresolvedItems ?? run.draftUnresolvedItems).filter((u) => u.inspectionNo === decision.inspectionNo),
    previousDecision: previous?.assignments.find((a) => a.inspectionNo === decision.inspectionNo) ?? null,
    // Travel is a saved POC simulation value (see pocAssumptions.travelSimulation), not map or traffic data.
    pocAssumptions: run.assumptions,
  });
}

const inFlightKey = Symbol.for("inspectiq.p2.explanationsInFlight");
type GlobalWithInFlight = typeof globalThis & { [inFlightKey]?: Map<string, Promise<P2Explanation>> };

/** Returns the saved explanation for this decision version, or makes one (at most one model call per key, even for concurrent requests). */
export async function getOrCreateExplanation(
  repository: P2Repository,
  model: ExplanationModel,
  input: { runId: string; inspectionNo: string },
): Promise<{ explanation: P2Explanation; cached: boolean }> {
  const run = await repository.getRun(input.runId);
  if (!run) throw new P2InputError(`Unknown run "${input.runId}".`);
  const decision = findDecision(run, input.inspectionNo);
  const version = decisionVersion(decision);

  const saved = await repository.findExplanation(run.runId, decision.inspectionNo, version);
  if (saved) return { explanation: saved, cached: true };

  const key = `${run.runId}|${decision.inspectionNo}|${version}`;
  const inFlight = ((globalThis as GlobalWithInFlight)[inFlightKey] ??= new Map());
  let pending = inFlight.get(key);
  if (!pending) {
    pending = (async () => {
      const prompt = await buildExplanationPrompt(repository, run, decision);
      const result = await model.explain({ instructions: EXPLANATION_INSTRUCTIONS, prompt });
      return repository.saveExplanation({
        id: randomUUID(),
        runId: run.runId,
        inspectionNo: decision.inspectionNo,
        decisionVersion: version,
        text: result.text.trim(),
        model: model.label,
        createdAt: new Date().toISOString(),
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      });
    })().finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  return { explanation: await pending, cached: false };
}

/** Saved explanation for the decision as it is now, or null — never calls a model. */
export async function findSavedExplanation(repository: P2Repository, input: { runId: string; inspectionNo: string }): Promise<P2Explanation | null> {
  const run = await repository.getRun(input.runId);
  if (!run) throw new P2InputError(`Unknown run "${input.runId}".`);
  const decision = findDecision(run, input.inspectionNo);
  return repository.findExplanation(run.runId, decision.inspectionNo, decisionVersion(decision));
}
