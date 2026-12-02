import { randomUUID } from "node:crypto";
import {
  approvalBlockSummary,
  buildInterventionQueue,
  checkManualOverride,
  INTERVENTION_PAGE_ENABLED,
  type InterventionFacts,
  type OverrideInput,
} from "@/features/p2/interventions";
import { applySourceCorrections, fieldValue, withCorrectedValues } from "@/features/p2/source-corrections";
import { checkInspectionDataQuality } from "@/server/p2/data-quality";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import type { P2CollectionStore } from "@/server/p2/store/collections";
import { P2_CORRECTABLE_FIELDS } from "@/types/p2";
import type {
  P2AbsenceEntry,
  P2AssignmentLogicReference,
  P2DecisionValue,
  P2Explanation,
  P2Inspection,
  P2InspectorDiscipline,
  P2InspectorDistrict,
  P2PocAssumptions,
  P2ProposedAssignment,
  P2SupervisorIntervention,
  P2SourceCorrection,
  P2CorrectableField,
  P2ScheduleRun,
  P2ScopeManifest,
  P2SourceManifest,
  P2SupervisorDecision,
} from "@/types/p2";

export interface P2SourceSummary {
  manifest: P2SourceManifest;
  inspectorIdCount: number;
  disciplineCount: number;
  districtCount: number;
  inspectionTeamCount: number;
  assignmentLogicReference: { available: boolean; fileName: string | null };
}

export interface P2KnownInspector {
  inspectorId: string;
  inspectorName: string | null;
}

export class P2InputError extends Error {}

/**
 * Domain-level read/write access to P2 data. Pages, API routes, and agent
 * tools use this — never the collection store or files directly — so the
 * storage backend can change without touching them.
 *
 * Reads return source data as imported: no filtering beyond what the caller
 * asked for (a date, a list of IDs) and no derived recommendations.
 *
 * Writes to the same collection are serialised in-process, so concurrent
 * agent tool calls and API requests can't lose each other's updates.
 * App code imports this via ./repository (server-only); tests and the CLI
 * runner may use it directly.
 */
export class P2Repository {
  private writeQueue: Promise<unknown> = Promise.resolve();

  /**
   * options.interventionApprovalGate: open Intervention Required items block a
   * supervisor approval. Defaults to INTERVENTION_PAGE_ENABLED (off while the
   * page is hidden, since nothing on screen could resolve them).
   */
  constructor(
    private readonly store: P2CollectionStore,
    private readonly options: { interventionApprovalGate?: boolean } = {},
  ) {}

  private serialise<T>(work: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(work, work);
    this.writeQueue = next.catch(() => undefined);
    return next;
  }

  // ── Source data ────────────────────────────────────────────────────────────

  /** Null until `npm run p2:import` has been run. */
  getSourceManifest(): Promise<P2SourceManifest | null> {
    return this.store.read("p2_source_manifest");
  }

  /** Inspections as the app uses them: the imported rows with any supervisor source corrections applied on top. */
  async getInspections(): Promise<P2Inspection[]> {
    return applySourceCorrections((await this.store.read("p2_inspections")) ?? [], await this.listSourceCorrections());
  }

  async getInspectionsForDate(date: string): Promise<P2Inspection[]> {
    return (await this.getInspections()).filter((i) => i.scheduleDate === date);
  }

  async getInspectorDisciplines(): Promise<P2InspectorDiscipline[]> {
    return (await this.store.read("p2_inspector_disciplines")) ?? [];
  }

  async getInspectorDistricts(): Promise<P2InspectorDistrict[]> {
    return (await this.store.read("p2_inspector_districts")) ?? [];
  }

  getAssignmentLogicReference(): Promise<P2AssignmentLogicReference | null> {
    return this.store.read("p2_assignment_logic_reference");
  }

  /** Stored assumptions; fields added after an import (e.g. working days) come from the current POC constants. */
  async getPocAssumptions(): Promise<P2PocAssumptions | null> {
    const stored = await this.store.read("p2_poc_assumptions");
    return stored ? { ...P2_POC_ASSUMPTIONS, ...stored } : null;
  }

  /** Every inspector ID in either inspector sheet, with the first name seen for it. Sorted by name for pickers. */
  async getKnownInspectors(): Promise<P2KnownInspector[]> {
    const [disciplines, districts] = await Promise.all([this.getInspectorDisciplines(), this.getInspectorDistricts()]);
    const byId = new Map<string, string | null>();
    for (const row of [...disciplines, ...districts]) {
      if (!byId.has(row.inspectorId) || byId.get(row.inspectorId) === null) byId.set(row.inspectorId, row.inspectorName);
    }
    return [...byId.entries()]
      .map(([inspectorId, inspectorName]) => ({ inspectorId, inspectorName }))
      .sort((a, b) => (a.inspectorName ?? a.inspectorId).localeCompare(b.inspectorName ?? b.inspectorId));
  }

  /** Display counts for the workspace. Null until the import has run. */
  async getSourceSummary(): Promise<P2SourceSummary | null> {
    const manifest = await this.getSourceManifest();
    if (!manifest) return null;
    const [inspections, disciplines, districts, reference] = await Promise.all([
      this.getInspections(),
      this.getInspectorDisciplines(),
      this.getInspectorDistricts(),
      this.getAssignmentLogicReference(),
    ]);
    const distinct = (values: (string | null)[]) => new Set(values.filter((v) => v !== null)).size;
    return {
      manifest,
      inspectorIdCount: distinct([...disciplines, ...districts].map((r) => r.inspectorId)),
      disciplineCount: distinct(disciplines.map((d) => d.discipline)),
      districtCount: distinct(districts.map((d) => d.district)),
      inspectionTeamCount: distinct(inspections.map((i) => i.inspectionTeam)),
      assignmentLogicReference: {
        available: reference?.available ?? false,
        fileName: reference?.fileName ?? null,
      },
    };
  }

  // ── Absences (p2_inspector_availability) ───────────────────────────────────

  async listAbsences(date?: string): Promise<P2AbsenceEntry[]> {
    const all = (await this.store.read("p2_inspector_availability")) ?? [];
    return date ? all.filter((a) => a.date === date) : all;
  }

  /** Records an absence. Rejects unknown inspector IDs and duplicates for the same date. */
  addAbsence(input: { inspectorId: string; date: string; note: string | null }): Promise<P2AbsenceEntry> {
    return this.serialise(async () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new P2InputError("Date must be YYYY-MM-DD.");
      const inspector = (await this.getKnownInspectors()).find((i) => i.inspectorId === input.inspectorId);
      if (!inspector) throw new P2InputError(`Unknown inspector ID "${input.inspectorId}".`);
      const all = await this.listAbsences();
      if (all.some((a) => a.inspectorId === input.inspectorId && a.date === input.date)) {
        throw new P2InputError(`${inspector.inspectorName ?? input.inspectorId} is already marked absent on ${input.date}.`);
      }
      const entry: P2AbsenceEntry = {
        id: randomUUID(),
        inspectorId: input.inspectorId,
        inspectorName: inspector.inspectorName,
        date: input.date,
        note: input.note?.trim() ? input.note.trim() : null,
        createdAt: new Date().toISOString(),
      };
      await this.store.write("p2_inspector_availability", [...all, entry]);
      return entry;
    });
  }

  removeAbsence(id: string): Promise<boolean> {
    return this.serialise(async () => {
      const all = await this.listAbsences();
      const remaining = all.filter((a) => a.id !== id);
      if (remaining.length === all.length) return false;
      await this.store.write("p2_inspector_availability", remaining);
      return true;
    });
  }

  // ── Runs (p2_schedule_proposals) ───────────────────────────────────────────

  async listRuns(date?: string): Promise<P2ScheduleRun[]> {
    const all = (await this.store.read("p2_schedule_proposals")) ?? [];
    const runs = date ? all.filter((r) => r.scheduleDate === date) : all;
    return [...runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getRun(runId: string): Promise<P2ScheduleRun | null> {
    return (await this.listRuns()).find((r) => r.runId === runId) ?? null;
  }

  /** Most recent run for the date whose proposal the agent finalised. */
  async getLatestCompletedRun(date: string, excludeRunId?: string): Promise<P2ScheduleRun | null> {
    return (
      (await this.listRuns(date)).find((r) => r.state === "completed" && r.proposal !== null && r.runId !== excludeRunId) ??
      null
    );
  }

  /**
   * The proposal the screens show by default: the most recent finalised
   * proposal for the date that the supervisor has not rejected (pending or
   * approved). A rejected proposal stays in History but is no longer current.
   */
  async getCurrentProposalRun(date: string): Promise<P2ScheduleRun | null> {
    const [runs, decisions] = await Promise.all([this.listRuns(date), this.listDecisions()]); // both newest first
    const latestDecision = (runId: string) => decisions.find((d) => d.runId === runId)?.decision;
    return runs.find((r) => r.state === "completed" && r.proposal !== null && latestDecision(r.runId) !== "rejected") ?? null;
  }

  /**
   * Most recent finalised proposal for the date whose latest supervisor
   * decision is "approved" (a later rejection withdraws it). Null if none.
   */
  async getLatestApprovedRun(date: string): Promise<{ run: P2ScheduleRun; approvedAt: string } | null> {
    const decisions = await this.listDecisions(); // newest first
    for (const run of await this.listRuns(date)) {
      if (run.state !== "completed" || !run.proposal) continue;
      const latest = decisions.find((d) => d.runId === run.runId);
      if (latest?.decision === "approved") return { run, approvedAt: latest.decidedAt };
    }
    return null;
  }

  createRun(run: P2ScheduleRun): Promise<P2ScheduleRun> {
    return this.serialise(async () => {
      const all = (await this.store.read("p2_schedule_proposals")) ?? [];
      await this.store.write("p2_schedule_proposals", [...all, run]);
      return run;
    });
  }

  /** Applies `change` to the stored run atomically and returns the updated run. */
  updateRun(runId: string, change: (run: P2ScheduleRun) => P2ScheduleRun): Promise<P2ScheduleRun> {
    return this.serialise(async () => {
      const all = (await this.store.read("p2_schedule_proposals")) ?? [];
      const index = all.findIndex((r) => r.runId === runId);
      if (index === -1) throw new P2InputError(`Unknown run "${runId}".`);
      const updated = { ...change(all[index]), updatedAt: new Date().toISOString() };
      const next = [...all];
      next[index] = updated;
      await this.store.write("p2_schedule_proposals", next);
      return updated;
    });
  }

  // ── Supervisor decisions (p2_supervisor_decisions) ─────────────────────────

  async listDecisions(runId?: string): Promise<P2SupervisorDecision[]> {
    const all = (await this.store.read("p2_supervisor_decisions")) ?? [];
    return (runId ? all.filter((d) => d.runId === runId) : all).sort((a, b) => b.decidedAt.localeCompare(a.decidedAt));
  }

  /** Records a review decision on a finalised proposal. Internal POC record only — never sent to Accela. */
  saveSupervisorDecision(input: {
    runId: string;
    decision: P2DecisionValue;
    note: string | null;
    kind?: P2SupervisorDecision["kind"];
  }): Promise<P2SupervisorDecision> {
    return this.serialise(async () => {
      if (input.decision !== "approved" && input.decision !== "rejected") {
        throw new P2InputError('Decision must be "approved" or "rejected".');
      }
      const run = await this.getRun(input.runId);
      if (!run) throw new P2InputError(`Unknown run "${input.runId}".`);
      if (run.state !== "completed" || !run.proposal) {
        throw new P2InputError("Only a proposal the agent has finalised can be approved or rejected.");
      }
      const latest = (await this.listDecisions(input.runId))[0];
      if (latest?.decision === "approved") {
        throw new P2InputError("This proposal is already approved; it cannot be approved or rejected again.");
      }
      if (input.decision === "approved" && (input.kind ?? "supervisor") === "supervisor" && (this.options.interventionApprovalGate ?? INTERVENTION_PAGE_ENABLED)) {
        const blocked = approvalBlockSummary(buildInterventionQueue(await this.interventionFacts(run)));
        if (blocked) throw new P2InputError(blocked.message);
      }
      const decision: P2SupervisorDecision = {
        id: randomUUID(),
        runId: input.runId,
        decision: input.decision,
        note: input.note?.trim() ? input.note.trim() : null,
        decidedAt: new Date().toISOString(),
        kind: input.kind ?? "supervisor",
      };
      const all = (await this.store.read("p2_supervisor_decisions")) ?? [];
      await this.store.write("p2_supervisor_decisions", [...all, decision]);
      return decision;
    });
  }

  // ── POC scope (p2_poc_scope) ───────────────────────────────────────────────

  // ── Supervisor interventions (p2_supervisor_interventions) ─────────────────

  async listInterventions(runId?: string): Promise<P2SupervisorIntervention[]> {
    const all = (await this.store.read("p2_supervisor_interventions")) ?? [];
    return runId ? all.filter((x) => x.runId === runId) : all;
  }

  async listSourceCorrections(date?: string): Promise<P2SourceCorrection[]> {
    const all = (await this.store.read("p2_source_corrections")) ?? [];
    return date ? all.filter((c) => c.scheduleDate === date) : all;
  }

  /**
   * Records a supervisor's correction of an inspection's source data that
   * failed the data-quality check. The corrected record must pass that check.
   * The imported rows are not changed (corrections are applied on read). The
   * caller then starts a targeted review in which the agent re-schedules only
   * this inspection (setCorrectionReviewRun), or removes the correction if that
   * cannot start (removeSourceCorrection).
   */
  saveSourceCorrection(input: {
    runId: string;
    inspectionNo: string;
    values: Record<string, unknown>;
    reason: string;
    supervisor: string;
    actedAt: string;
  }): Promise<P2SourceCorrection> {
    return this.serialise(async () => {
      const run = await this.getRun(input.runId);
      if (!run?.proposal || run.state !== "completed") throw new P2InputError("Source data can be corrected only from a finalised proposal.");
      const active = (await this.listRuns(run.scheduleDate)).find((r) => r.state === "preparing_source_data" || r.state === "agent_reviewing");
      if (active) throw new P2InputError(`Run ${active.runId} is still in progress for ${run.scheduleDate}; wait for it to finish.`);
      const inspection = (await this.getInspectionsForDate(run.scheduleDate)).find((i) => i.inspectionNo === input.inspectionNo);
      if (!inspection || !run.proposal.assignments.some((a) => a.inspectionNo === input.inspectionNo)) {
        throw new P2InputError(`Inspection ${input.inspectionNo} is not in proposal ${run.runId}.`);
      }
      const failing = checkInspectionDataQuality(inspection).fields.map((f) => f.field);
      if (failing.length === 0) throw new P2InputError(`Inspection ${input.inspectionNo} has no source data that fails the data-quality check.`);
      const errors: string[] = [];
      if (!input.reason?.trim()) errors.push("A supervisor reason is required.");
      if (!input.supervisor?.trim()) errors.push("The supervisor name is required.");
      if (!input.actedAt || Number.isNaN(Date.parse(input.actedAt))) errors.push("The action date and time are required.");
      const values: Partial<Record<P2CorrectableField, string>> = {};
      for (const [field, raw] of Object.entries(input.values ?? {})) {
        if (!(P2_CORRECTABLE_FIELDS as readonly string[]).includes(field)) errors.push(`${field} cannot be corrected here.`);
        else if (typeof raw !== "string" || raw.trim() === "") errors.push(`Enter a value for ${field}.`);
        else values[field as P2CorrectableField] = raw.trim();
      }
      const missing = failing.filter((f) => !(f in values));
      if (missing.length) errors.push(`Correct every failing field: ${[...new Set(missing)].join(", ")}.`);
      if (errors.length === 0) {
        const still = checkInspectionDataQuality(withCorrectedValues(inspection, values)).issues;
        if (still.length) errors.push(`The corrected record still fails the data-quality check: ${still.join("; ")}.`);
      }
      if (errors.length) throw new P2InputError(errors.join(" "));
      const record: P2SourceCorrection = {
        id: randomUUID(),
        inspectionNo: input.inspectionNo,
        scheduleDate: run.scheduleDate,
        values,
        previous: Object.fromEntries(Object.keys(values).map((f) => [f, fieldValue(inspection, f as P2CorrectableField)])),
        reason: input.reason.trim(),
        supervisor: input.supervisor.trim(),
        actedAt: new Date(input.actedAt).toISOString(),
        recordedAt: new Date().toISOString(),
        baselineRunId: run.runId,
        reviewRunId: null,
      };
      const all = (await this.store.read("p2_source_corrections")) ?? [];
      await this.store.write("p2_source_corrections", [...all, record]);
      return record;
    });
  }

  setCorrectionReviewRun(id: string, reviewRunId: string): Promise<void> {
    return this.serialise(async () => {
      const all = (await this.store.read("p2_source_corrections")) ?? [];
      await this.store.write("p2_source_corrections", all.map((c) => (c.id === id ? { ...c, reviewRunId } : c)));
    });
  }

  removeSourceCorrection(id: string): Promise<void> {
    return this.serialise(async () => {
      const all = (await this.store.read("p2_source_corrections")) ?? [];
      await this.store.write("p2_source_corrections", all.filter((c) => c.id !== id));
    });
  }

  /** Everything the intervention queue and override checks read for one run (source rows, actions, approval). */
  async interventionFacts(run: P2ScheduleRun): Promise<InterventionFacts> {
    const baselineId = run.revisionScope?.baselineRunId ?? null;
    const [inspections, disciplines, districts, allInterventions, known, decisions, absences, corrections, dateRuns, baseline, baselineDecisions] = await Promise.all([
      this.getInspectionsForDate(run.scheduleDate),
      this.getInspectorDisciplines(),
      this.getInspectorDistricts(),
      this.listInterventions(),
      this.getKnownInspectors(),
      this.listDecisions(run.runId),
      this.listAbsences(),
      this.listSourceCorrections(run.scheduleDate),
      this.listRuns(run.scheduleDate),
      baselineId ? this.getRun(baselineId) : Promise.resolve(null),
      baselineId ? this.listDecisions(baselineId) : Promise.resolve([]),
    ]);
    // Actions on any proposal of this date (one carried forward unchanged still applies).
    const dateRunIds = new Set(dateRuns.map((r) => r.runId));
    const interventions = allInterventions.filter((x) => dateRunIds.has(x.runId));
    return {
      run,
      inspections,
      disciplines,
      districts,
      interventions,
      inspectorNames: Object.fromEntries(known.map((k) => [k.inspectorId, k.inspectorName])),
      approved: decisions[0]?.decision === "approved",
      absences,
      corrections,
      approvedBaseline: baseline && baselineDecisions[0]?.decision === "approved" ? baseline : null,
    };
  }

  /**
   * Records a supervisor action on an intervention item of a pending proposal
   * (dryRun: checks only, for the confirmation step). The run and the agent's
   * decisions are never changed; the agent's decision is copied into the record.
   * Overrides of a safety condition need an explicit exception reason and are
   * saved as a supervisor exception. Nothing is sent to Accela.
   */
  saveSupervisorIntervention(
    input: OverrideInput & { runId: string },
    options: { dryRun?: boolean } = {},
  ): Promise<{ intervention: P2SupervisorIntervention | null; warnings: string[] }> {
    return this.serialise(async () => {
      const run = await this.getRun(input.runId);
      if (!run) throw new P2InputError(`Unknown run "${input.runId}".`);
      if (run.state !== "completed" || !run.proposal) throw new P2InputError("Only a finalised proposal has intervention items.");
      const latest = (await this.listDecisions(run.runId))[0];
      if (latest) throw new P2InputError(`This proposal is already ${latest.decision}; supervisor actions apply only to a pending proposal.`);
      const facts = await this.interventionFacts(run);
      const check = checkManualOverride(input, facts, { review: options.dryRun === true });
      if (check.errors.length) throw new P2InputError(check.errors.join(" "));
      if (options.dryRun) return { intervention: null, warnings: check.warnings };
      const booking = input.action === "assign_manually" || input.action === "reschedule_manually";
      const text = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
      const record: P2SupervisorIntervention = {
        id: randomUUID(),
        runId: run.runId,
        inspectionNo: input.inspectionNo,
        action: input.action as P2SupervisorIntervention["action"],
        reason: input.reason.trim(),
        actedAt: new Date(input.actedAt).toISOString(),
        recordedAt: new Date().toISOString(),
        supervisor: input.supervisor.trim(),
        inspectorId: booking ? text(input.inspectorId) : null,
        proposedDate: booking ? text(input.proposedDate) : null,
        startTime: booking ? text(input.startTime) : null,
        endTime: booking ? text(input.endTime) : null,
        exception: check.warnings.length > 0,
        exceptionReason: check.warnings.length > 0 ? text(input.exceptionReason) : null,
        exceptionWarnings: check.warnings,
        originalDecision: (run.proposal.assignments.find((a) => a.inspectionNo === input.inspectionNo) ?? null) as P2ProposedAssignment | null,
      };
      const all = (await this.store.read("p2_supervisor_interventions")) ?? [];
      await this.store.write("p2_supervisor_interventions", [...all, record]);
      return { intervention: record, warnings: check.warnings };
    });
  }

  async listPocScopes(): Promise<P2ScopeManifest[]> {
    return [...((await this.store.read("p2_poc_scope")) ?? [])].sort((a, b) => b.version - a.version);
  }

  /** The highest-version manifest, or null when no POC scope has been recorded (every source inspection is in scope). */
  async getActivePocScope(): Promise<P2ScopeManifest | null> {
    return (await this.listPocScopes())[0] ?? null;
  }

  /** Stores a new manifest version. Earlier versions are kept for audit. */
  savePocScope(manifest: Omit<P2ScopeManifest, "version" | "createdAt">): Promise<P2ScopeManifest> {
    return this.serialise(async () => {
      const all = (await this.store.read("p2_poc_scope")) ?? [];
      const saved: P2ScopeManifest = {
        ...manifest,
        version: all.reduce((max, m) => Math.max(max, m.version), 0) + 1,
        createdAt: new Date().toISOString(),
      };
      await this.store.write("p2_poc_scope", [...all, saved]);
      return saved;
    });
  }

  // ── Explanations (p2_explanations) ─────────────────────────────────────────

  async findExplanation(runId: string, inspectionNo: string, decisionVersion: string): Promise<P2Explanation | null> {
    const all = (await this.store.read("p2_explanations")) ?? [];
    return all.find((e) => e.runId === runId && e.inspectionNo === inspectionNo && e.decisionVersion === decisionVersion) ?? null;
  }

  /** Saves once per run + inspection + decision version; a second save for the same key returns the stored one. */
  saveExplanation(explanation: P2Explanation): Promise<P2Explanation> {
    return this.serialise(async () => {
      const all = (await this.store.read("p2_explanations")) ?? [];
      const existing = all.find(
        (e) => e.runId === explanation.runId && e.inspectionNo === explanation.inspectionNo && e.decisionVersion === explanation.decisionVersion,
      );
      if (existing) return existing;
      await this.store.write("p2_explanations", [...all, explanation]);
      return explanation;
    });
  }
}
