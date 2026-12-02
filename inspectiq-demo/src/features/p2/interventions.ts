import { isBusinessDay, schedulingWindow } from "@/server/p2/business-days";
import { REASON_CODE_LABELS } from "@/features/p2/decision-text";
import { describeValues, shortDataIssue } from "@/features/p2/source-corrections";
import { checkInspectionDataQuality, type DataQualityIssue } from "@/server/p2/data-quality";
import {
  P2_INTERVENTION_ACTIONS,
  P2_INTERVENTION_CATEGORIES,
  type P2Inspection,
  type P2InspectorDiscipline,
  type P2InspectorDistrict,
  type P2InterventionAction,
  type P2InterventionCategory,
  type P2ProposedAssignment,
  type P2ScheduleRun,
  type P2SourceCorrection,
  type P2SupervisorIntervention,
} from "@/types/p2";

/**
 * Supervisor intervention: the queue of items in a proposal that need a human
 * decision, factual validation of the agent's saved bookings against the source
 * rows, checks on a supervisor's manual override, and a display overlay of the
 * supervisor's actions. Nothing here chooses, ranks or suggests an inspector,
 * date or time: the agent's decisions are listed as saved, and a manual
 * override is only checked for the facts the supervisor entered.
 */

export const INTERVENTION_ACTION_LABELS: Record<P2InterventionAction, string> = {
  confirm_future_day: "Confirm future-day move",
  assign_manually: "Assign manually",
  reschedule_manually: "Reschedule manually",
  correct_source: "Correct source information",
  keep_unassigned: "Keep unassigned",
};

export const INTERVENTION_STATUS = {
  open: "Open — supervisor decision required",
  pending: "Resolved — pending proposal approval",
  approved: "Resolved — approved with the proposal",
  corrected: "Resolved — source data corrected; agent re-scheduling",
  inherited: "Inherited approved — no action required",
} as const;

/** Groups of a recovery (or other revision) of an approved schedule. */
export const INTERVENTION_GROUPS = {
  changed: "Changed by this recovery",
  inheritedIssue: "Inherited issues requiring action",
  inheritedApproved: "Inherited approved decisions",
} as const;
export type InterventionGroup = (typeof INTERVENTION_GROUPS)[keyof typeof INTERVENTION_GROUPS];
export type InterventionStatus = (typeof INTERVENTION_STATUS)[keyof typeof INTERVENTION_STATUS];

/**
 * The Intervention Required workflow is hidden for now: no navigation item, no
 * links or markers, the route returns "not found", and — because nothing on
 * screen can resolve items — open items do not block approval. Set to true to
 * show the page and enforce the approval block again.
 */
export const INTERVENTION_PAGE_ENABLED = false;

export const APPROVAL_BLOCKED_MESSAGE = "Approval blocked — resolve intervention items first";
export const SUPERVISOR_EXCEPTION_LABEL = "Supervisor exception";
export const SUPERVISOR_OVERRIDE_LABEL = "Supervisor override";
export const INTERVENTION_REQUIRED_LABEL = "Intervention required";

export interface InterventionFacts {
  run: P2ScheduleRun;
  /** Source inspections due on the run's date. */
  inspections: P2Inspection[];
  disciplines: P2InspectorDiscipline[];
  districts: P2InspectorDistrict[];
  /** Supervisor actions recorded for this run (any order). */
  interventions: P2SupervisorIntervention[];
  inspectorNames: Record<string, string | null>;
  /** The supervisor approved the proposal. */
  approved: boolean;
  /** Absences recorded now (merged with the run's own). */
  absences?: { inspectorId: string; date: string }[];
  /** Supervisor source-data corrections for the date. */
  corrections?: P2SourceCorrection[];
  /** For a revision (e.g. absence recovery): its baseline proposal, only when that baseline is approved. */
  approvedBaseline?: P2ScheduleRun | null;
}

export interface InterventionItem {
  inspectionNo: string;
  recordId: string | null;
  recordType: string | null;
  recordTypeAlias: string | null;
  inspectionType: string | null;
  inspectionTeam: string | null;
  requiredDiscipline: string;
  scheduleDate: string;
  /** The source ScheduledStartTime, when the inspection has a fixed time. */
  fixedSourceTime: string | null;
  proposedDate: string | null;
  proposedStart: string | null;
  proposedEnd: string | null;
  proposedInspectorId: string | null;
  proposedInspectorName: string | null;
  siteAddress: string | null;
  parcelNumber: string | null;
  inspectionDistrict: string | null;
  category: P2InterventionCategory;
  /** A factual validation alert on a saved booking (not an agent-reported issue). */
  validationAlert: boolean;
  /** The exact issue or reason. */
  issue: string;
  agentResult: P2ProposedAssignment["result"];
  agentReasonCode: P2ProposedAssignment["reasonCode"];
  /** The agent's evidence, as saved. */
  evidence: string[];
  sourceRefs: string[];
  status: InterventionStatus;
  /** Source fields that fail the data-quality check (the supervisor can correct them). */
  dataIssues: DataQualityIssue[];
  /** The supervisor's latest correction of this inspection's source data made after this proposal, if any. */
  correction: P2SourceCorrection | null;
  /** The latest supervisor action, if any. */
  lastAction: P2SupervisorIntervention | null;
  /** Every supervisor action on this item, oldest first. */
  actions: P2SupervisorIntervention[];
  /** For a revision of an approved schedule: changed by it, an inherited issue, or an inherited approved decision; null otherwise. */
  group: InterventionGroup | null;
}

const isBooked = (a: Pick<P2ProposedAssignment, "result" | "proposedInspectorId" | "startTime" | "endTime">) =>
  (a.result === "assigned" || a.result === "rescheduled_next_available") && !!a.proposedInspectorId && !!a.startTime && !!a.endTime;

const blank = (v: string | null | undefined) => !v || v.trim() === "";

/** The fields that identify an agent decision (an action on it applies wherever it is carried forward unchanged). */
const decisionKey = (a: P2ProposedAssignment) =>
  JSON.stringify([a.result, a.proposedInspectorId, a.proposedDate ?? null, a.startTime, a.endTime, a.reasonCode, a.requiredDiscipline]);

/** The actions a supervisor can take on an item ("Confirm future-day move" only for the agent's later-day moves). */
export function actionsFor(item: Pick<InterventionItem, "agentResult" | "validationAlert">): P2InterventionAction[] {
  return P2_INTERVENTION_ACTIONS.filter((a) => a !== "confirm_future_day" || (item.agentResult === "rescheduled_next_available" && !item.validationAlert));
}

/** Whether a supervisor action applies to this decision of this run: recorded on the run, or on an identical earlier decision carried forward. */
export const actionApplies = (x: P2SupervisorIntervention, run: P2ScheduleRun, a: P2ProposedAssignment) =>
  x.inspectionNo === a.inspectionNo && (x.runId === run.runId || (!!x.originalDecision && decisionKey(x.originalDecision) === decisionKey(a)));

/** The booking fields an inherited decision must keep, unchanged, to count as approved with its baseline. */
const inheritedKey = (a: P2ProposedAssignment, scheduleDate: string) =>
  JSON.stringify([a.inspectionNo, a.result, a.proposedInspectorId, a.proposedDate ?? scheduleDate, a.startTime, a.endTime, a.travelType ?? null, a.travelMinutesBefore]);

/**
 * Decisions of a revision that are "Inherited approved": carried forward from
 * an approved baseline with the inspection, result, inspector, date, times and
 * travel unchanged, not reopened by the revision, booked, and with no
 * validation alert. They need no new approval. needs_clarification,
 * unassigned and invalid bookings are never inherited approved: the parent
 * approval alone does not resolve them.
 */
export function inheritedApprovedNos(facts: Pick<InterventionFacts, "run" | "approvedBaseline" | "inspections" | "disciplines" | "districts">): Set<string> {
  const { run, approvedBaseline } = facts;
  const out = new Set<string>();
  if (!run.revisionScope || !approvedBaseline?.proposal) return out;
  const reopened = new Set(run.revisionScope.affectedInspectionNos);
  const before = new Map(approvedBaseline.proposal.assignments.map((b) => [b.inspectionNo, inheritedKey(b, approvedBaseline.scheduleDate)]));
  const byNo = new Map(facts.inspections.map((i) => [i.inspectionNo, i]));
  for (const a of agentAssignments(run)) {
    if (reopened.has(a.inspectionNo) || !isBooked(a)) continue;
    if (before.get(a.inspectionNo) !== inheritedKey(a, run.scheduleDate)) continue;
    if (bookingAlerts(a, byNo.get(a.inspectionNo), facts).length) continue;
    out.add(a.inspectionNo);
  }
  return out;
}

/** The agent's saved decisions (the proposal once finalised, else the draft). */
export function agentAssignments(run: P2ScheduleRun): P2ProposedAssignment[] {
  return run.proposal?.assignments ?? run.draftAssignments;
}

function coverage(facts: Pick<InterventionFacts, "disciplines" | "districts">) {
  const districts = new Set(facts.districts.map((d) => `${d.inspectorId}|${(d.district ?? "").trim()}`));
  const disciplines = new Set(facts.disciplines.map((d) => `${d.inspectorId}|${d.discipline ?? ""}`));
  const holders = new Set(facts.disciplines.map((d) => d.discipline ?? ""));
  return {
    coversDistrict: (id: string, district: string) => districts.has(`${id}|${district.trim()}`),
    holdsDiscipline: (id: string, discipline: string) => disciplines.has(`${id}|${discipline}`),
    anyHolder: (discipline: string) => holders.has(discipline),
  };
}

/**
 * Factual validation of one saved booking against the source rows: the
 * inspector must cover the inspection's non-blank district and hold the
 * discipline the agent named. Returns the alerts (empty when valid).
 */
export function bookingAlerts(
  a: P2ProposedAssignment,
  inspection: Pick<P2Inspection, "inspectionDistrict"> | undefined,
  facts: Pick<InterventionFacts, "disciplines" | "districts">,
): string[] {
  if (!isBooked(a)) return [];
  const c = coverage(facts);
  const alerts: string[] = [];
  const district = inspection?.inspectionDistrict?.trim() ?? "";
  if (district && !c.coversDistrict(a.proposedInspectorId!, district)) alerts.push(`Invalid assignment — inspector does not cover District ${district}`);
  if (a.requiredDiscipline && a.requiredDiscipline !== "unresolved" && !c.holdsDiscipline(a.proposedInspectorId!, a.requiredDiscipline)) {
    alerts.push(`Invalid assignment — inspector does not hold ${a.requiredDiscipline}`);
  }
  return alerts;
}

function categoryOf(a: P2ProposedAssignment, inspection: P2Inspection | undefined, gated: boolean, anyHolder: (d: string) => boolean): P2InterventionCategory {
  const fixed = !!inspection?.scheduledStartTime;
  const disciplineKnown = !!a.requiredDiscipline && a.requiredDiscipline !== "unresolved";
  if (a.result === "rescheduled_next_available") return "Capacity / future-day review";
  if (gated || !disciplineKnown || blank(inspection?.inspectionTeam) || blank(inspection?.inspectionDistrict)) return "Missing source information";
  if (a.reasonCode === "UNASSIGNED_NO_QUALIFIED_INSPECTOR" || !anyHolder(a.requiredDiscipline)) return "No qualified inspector";
  if (fixed) return "Fixed-time conflict";
  return a.result === "unassigned" ? "No safe in-district slot" : "Missing source information";
}

/** The intervention queue for a proposal: every item needing a human decision, with its status. */
export function buildInterventionQueue(facts: InterventionFacts): InterventionItem[] {
  const { run } = facts;
  const byNo = new Map(facts.inspections.map((i) => [i.inspectionNo, i]));
  const unresolved = run.proposal?.unresolvedItems ?? run.draftUnresolvedItems;
  const gated = new Set((run.dataQuality?.invalid ?? []).map((i) => i.inspectionNo));
  const c = coverage(facts);
  const sortedActions = [...facts.interventions].sort((p, q) => p.recordedAt.localeCompare(q.recordedAt));
  const inherited = inheritedApprovedNos(facts);
  const revisionOfApproved = !!run.revisionScope && !!facts.approvedBaseline?.proposal;
  const reopened = new Set(run.revisionScope?.affectedInspectionNos ?? []);
  const baselineKeys = new Map((facts.approvedBaseline?.proposal?.assignments ?? []).map((b) => [b.inspectionNo, inheritedKey(b, facts.approvedBaseline!.scheduleDate)]));
  const correctionOf = (no: string) =>
    [...(facts.corrections ?? [])].filter((c) => c.inspectionNo === no && c.recordedAt > run.createdAt).sort((p, q) => p.recordedAt.localeCompare(q.recordedAt)).at(-1) ?? null;

  const items: InterventionItem[] = [];
  for (const a of agentAssignments(run)) {
    const inspection = byNo.get(a.inspectionNo);
    const alerts = bookingAlerts(a, inspection, facts);
    const needsHuman = alerts.length > 0 || a.result === "needs_clarification" || a.result === "unassigned" || a.result === "rescheduled_next_available";
    if (!needsHuman) continue;
    const u = unresolved.filter((x) => x.inspectionNo === a.inspectionNo);
    const dataIssues = inspection && a.result === "needs_clarification" ? checkInspectionDataQuality(inspection).fields : [];
    const correction = correctionOf(a.inspectionNo);
    const agentIssue = u.length
      ? u.map((x) => `${x.issue}${x.requiredClientInput ? ` — ${x.requiredClientInput}` : ""}`).join(" | ")
      : a.result === "rescheduled_next_available"
        ? `Moved to ${a.proposedDate} ${a.startTime}–${a.endTime}: ${a.changeNote ?? (a.reasonCode ? REASON_CODE_LABELS[a.reasonCode] : "")}`
        : a.reasonCode ? REASON_CODE_LABELS[a.reasonCode] : a.result;
    const evidence = [
      ...(dataIssues.length || correction ? u.map((x) => `${x.issue}${x.requiredClientInput ? ` — ${x.requiredClientInput}` : ""}`) : []),
      ...(a.unassignedEvidence?.qualifiedInspectorsConsidered.length ? [`Qualified inspectors checked: ${a.unassignedEvidence.qualifiedInspectorsConsidered.join(", ")}`] : []),
      ...(a.unassignedEvidence?.availableWindowsChecked ?? []),
      ...(a.changeNote ? [`Agent note: ${a.changeNote}`] : []),
      ...(a.changeFromPreviousProposal ? [`Change: ${a.changeFromPreviousProposal}`] : []),
    ];
    const actions = sortedActions.filter((x) => actionApplies(x, run, a));
    const lastAction = actions.at(-1) ?? null;
    const isInherited = inherited.has(a.inspectionNo);
    const changed = reopened.has(a.inspectionNo) || baselineKeys.get(a.inspectionNo) !== inheritedKey(a, run.scheduleDate);
    const group: InterventionGroup | null = !revisionOfApproved
      ? null
      : isInherited
        ? INTERVENTION_GROUPS.inheritedApproved
        : changed
          ? INTERVENTION_GROUPS.changed
          : INTERVENTION_GROUPS.inheritedIssue;
    items.push({
      inspectionNo: a.inspectionNo,
      recordId: inspection?.recordId ?? null,
      recordType: inspection?.recordType ?? null,
      recordTypeAlias: inspection?.recordTypeAlias ?? null,
      inspectionType: inspection?.inspectionType ?? null,
      inspectionTeam: inspection?.inspectionTeam ?? null,
      requiredDiscipline: a.requiredDiscipline,
      scheduleDate: a.originalDate ?? run.scheduleDate,
      fixedSourceTime: inspection?.scheduledStartTime ?? null,
      proposedDate: isBooked(a) ? (a.proposedDate ?? run.scheduleDate) : null,
      proposedStart: isBooked(a) ? a.startTime : null,
      proposedEnd: isBooked(a) ? a.endTime : null,
      proposedInspectorId: a.proposedInspectorId,
      proposedInspectorName: a.proposedInspectorId ? (facts.inspectorNames[a.proposedInspectorId] ?? null) : null,
      siteAddress: inspection?.siteAddress ?? null,
      parcelNumber: inspection?.parcelNumber ?? null,
      inspectionDistrict: inspection?.inspectionDistrict ?? null,
      category: alerts.length ? "Invalid proposal assignment" : categoryOf(a, inspection, gated.has(a.inspectionNo), c.anyHolder),
      validationAlert: alerts.length > 0,
      issue: alerts.length
        ? alerts.join("; ")
        : correction
          ? `Source data corrected by ${correction.supervisor}: ${describeValues(correction.values)}`
          : dataIssues.length
            ? shortDataIssue(dataIssues)
            : agentIssue,
      agentResult: a.result,
      agentReasonCode: a.reasonCode,
      evidence,
      sourceRefs: a.sourceRefs ?? [],
      status: isInherited
        ? INTERVENTION_STATUS.inherited
        : correction
        ? INTERVENTION_STATUS.corrected
        : lastAction
          ? facts.approved
            ? INTERVENTION_STATUS.approved
            : INTERVENTION_STATUS.pending
          : // Approving the proposal confirms the agent's valid later-day moves.
            facts.approved && a.result === "rescheduled_next_available" && alerts.length === 0
            ? INTERVENTION_STATUS.approved
            : INTERVENTION_STATUS.open,
      dataIssues,
      correction,
      lastAction,
      actions,
      group,
    });
  }
  const order = (x: InterventionItem) => P2_INTERVENTION_CATEGORIES.indexOf(x.category);
  return items.sort((x, y) => order(x) - order(y) || x.inspectionNo.localeCompare(y.inspectionNo, undefined, { numeric: true }));
}

export const openInterventionCount = (items: InterventionItem[]) => items.filter((i) => i.status === INTERVENTION_STATUS.open).length;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Why approval is blocked, by category — e.g. "Approval blocked: 1 recovery
 * change and 5 inherited validation issues require supervisor action." — or
 * null when nothing is open. Inherited approved decisions are never counted.
 */
export function approvalBlockSummary(items: InterventionItem[]): { count: number; message: string } | null {
  const open = items.filter((i) => i.status === INTERVENTION_STATUS.open);
  if (open.length === 0) return null;
  const changed = open.filter((i) => i.group === INTERVENTION_GROUPS.changed).length;
  const inheritedAlerts = open.filter((i) => i.group === INTERVENTION_GROUPS.inheritedIssue && i.validationAlert).length;
  const inheritedOther = open.filter((i) => i.group === INTERVENTION_GROUPS.inheritedIssue && !i.validationAlert).length;
  const alerts = open.filter((i) => i.group === null && i.validationAlert).length;
  const other = open.filter((i) => i.group === null && !i.validationAlert).length;
  const parts = [
    changed && plural(changed, "recovery change", "recovery changes"),
    inheritedAlerts && plural(inheritedAlerts, "inherited validation issue", "inherited validation issues"),
    inheritedOther && plural(inheritedOther, "inherited unresolved item", "inherited unresolved items"),
    alerts && plural(alerts, "validation issue", "validation issues"),
    other && plural(other, "unresolved item", "unresolved items"),
  ].filter((p): p is string => !!p);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return { count: open.length, message: `Approval blocked: ${list} ${open.length === 1 ? "requires" : "require"} supervisor action.` };
}

// ── Display overlay ─────────────────────────────────────────────────────────

/**
 * The schedule as it would stand with the supervisor's recorded actions, for
 * display and export only. The stored run is never changed: this returns a copy
 * whose assignments carry the latest manual assignment / rescheduling, or no
 * booking after "Keep unassigned". "Correct source information" leaves the
 * agent's decision as saved.
 */
export function applyInterventions(run: P2ScheduleRun, interventions: P2SupervisorIntervention[]): { run: P2ScheduleRun; overrides: Map<string, P2SupervisorIntervention> } {
  const latest = new Map<string, P2SupervisorIntervention>();
  const sorted = [...interventions].sort((p, q) => p.recordedAt.localeCompare(q.recordedAt));
  for (const a of agentAssignments(run)) {
    const x = sorted.filter((i) => actionApplies(i, run, a)).at(-1);
    if (x) latest.set(a.inspectionNo, x);
  }
  const overlay = (a: P2ProposedAssignment): P2ProposedAssignment => {
    const x = latest.get(a.inspectionNo);
    if (!x || x.action === "correct_source" || x.action === "confirm_future_day") return a;
    if (x.action === "keep_unassigned") {
      return { ...a, result: "unassigned", proposedDate: null, proposedInspectorId: null, startTime: null, endTime: null, travelMinutesBefore: 0, travelType: undefined, travelFromInspectionNo: undefined };
    }
    // The supervisor confirmed the agent's own booking: it keeps its saved travel.
    const same = isBooked(a) && a.proposedInspectorId === x.inspectorId && (a.proposedDate ?? run.scheduleDate) === x.proposedDate && a.startTime === x.startTime && a.endTime === x.endTime;
    if (same) return a;
    return {
      ...a,
      result: x.action === "assign_manually" ? "assigned" : "rescheduled_next_available",
      proposedInspectorId: x.inspectorId,
      proposedDate: x.proposedDate,
      startTime: x.startTime,
      endTime: x.endTime,
      // A manual booking has no simulated travel: none is invented for it.
      travelMinutesBefore: 0,
      travelType: undefined,
      travelFromInspectionNo: undefined,
    };
  };
  if (latest.size === 0) return { run, overrides: latest };
  return {
    run: {
      ...run,
      draftAssignments: run.draftAssignments.map(overlay),
      proposal: run.proposal ? { ...run.proposal, assignments: run.proposal.assignments.map(overlay) } : null,
    },
    overrides: latest,
  };
}

/** Short text for a supervisor action (queue, calendar tooltip, history, export). */
export function describeIntervention(x: P2SupervisorIntervention): string {
  const what =
    x.action === "assign_manually" || x.action === "reschedule_manually"
      ? `${INTERVENTION_ACTION_LABELS[x.action]}: ${x.inspectorId} ${x.proposedDate} ${x.startTime}–${x.endTime}`
      : INTERVENTION_ACTION_LABELS[x.action];
  return `${what}${x.exception ? ` (${SUPERVISOR_EXCEPTION_LABEL})` : ""}`;
}

// ── Manual override checks ──────────────────────────────────────────────────

export interface OverrideInput {
  inspectionNo: string;
  action: string;
  reason: string;
  actedAt: string;
  supervisor: string;
  inspectorId?: string | null;
  proposedDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  exceptionReason?: string | null;
}

export interface OverrideCheck {
  /** Input that cannot be saved (invalid IDs or formats, overlap, missing reason). */
  errors: string[];
  /** Safety conditions the override bypasses: allowed only with an explicit exception reason. */
  warnings: string[];
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/**
 * Checks a supervisor's action. It validates only what the supervisor entered
 * (IDs, formats, overlap with the schedule as it stands, source facts) and lists
 * the safety conditions it overrides. It never proposes another inspector, date
 * or time.
 */
export function checkManualOverride(input: OverrideInput, facts: InterventionFacts, options: { review?: boolean } = {}): OverrideCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const { run } = facts;
  if (!(P2_INTERVENTION_ACTIONS as readonly string[]).includes(input.action)) errors.push(`Unknown action "${input.action}".`);
  if (blank(input.reason)) errors.push("A supervisor reason is required.");
  if (blank(input.supervisor)) errors.push("The supervisor name is required.");
  if (blank(input.actedAt) || Number.isNaN(Date.parse(input.actedAt))) errors.push("The action date and time are required.");
  const item = buildInterventionQueue(facts).find((i) => i.inspectionNo === input.inspectionNo);
  if (!item) errors.push(`Inspection ${input.inspectionNo} is not an intervention item of proposal ${run.runId}.`);
  else if (input.action === "confirm_future_day" && !actionsFor(item).includes("confirm_future_day")) {
    errors.push(`Only a valid move to a later business day can be confirmed; inspection ${input.inspectionNo} is ${item.agentResult}.`);
  }

  if (input.action === "assign_manually" || input.action === "reschedule_manually") {
    const inspection = facts.inspections.find((i) => i.inspectionNo === input.inspectionNo);
    const id = (input.inspectorId ?? "").trim();
    const date = (input.proposedDate ?? "").trim();
    const start = (input.startTime ?? "").trim();
    const end = (input.endTime ?? "").trim();
    const known = new Set([...facts.disciplines.map((d) => d.inspectorId), ...facts.districts.map((d) => d.inspectorId)]);
    if (!id) errors.push("Choose an inspector.");
    else if (!known.has(id)) errors.push(`"${id}" is not an INSPECTOR_ID in the inspector sheets.`);
    if (!YMD.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) errors.push("Enter the proposed date as YYYY-MM-DD.");
    else if (input.action === "assign_manually" && date !== run.scheduleDate) errors.push(`A manual assignment is on the schedule date ${run.scheduleDate}; use "Reschedule manually" for another day.`);
    else if (input.action === "reschedule_manually" && date <= run.scheduleDate) errors.push(`A manual reschedule must be after the schedule date ${run.scheduleDate}.`);
    if (!HHMM.test(start) || !HHMM.test(end)) errors.push("Enter start and end times as HH:MM (24-hour).");
    else if (mins(end) <= mins(start)) errors.push("The end time must be after the start time.");

    if (errors.length === 0 && item) {
      // Overlap with the schedule as it stands (agent bookings with their saved travel, and other supervisor actions).
      const { run: effective } = applyInterventions(run, facts.interventions);
      const clash = agentAssignments(effective).filter(
        (b) =>
          b.inspectionNo !== input.inspectionNo &&
          isBooked(b) &&
          b.proposedInspectorId === id &&
          (b.proposedDate ?? run.scheduleDate) === date &&
          mins(b.startTime!) - b.travelMinutesBefore < mins(end) &&
          mins(start) < mins(b.endTime!),
      );
      for (const b of clash) errors.push(`${id} is already booked ${b.startTime}–${b.endTime} on ${date} (inspection ${b.inspectionNo}, travel ${b.travelMinutesBefore} min); the times overlap.`);

      const c = coverage(facts);
      const district = inspection?.inspectionDistrict?.trim() ?? "";
      if (!district) warnings.push("The inspection has no district in the source data.");
      else if (!c.coversDistrict(id, district)) warnings.push(`Out of district: ${id} does not cover District ${district}.`);
      if (!item.requiredDiscipline || item.requiredDiscipline === "unresolved") warnings.push("The required discipline is not established by the source data.");
      else if (!c.holdsDiscipline(id, item.requiredDiscipline)) warnings.push(`${id} does not hold ${item.requiredDiscipline}.`);
      if (mins(start) < mins(run.assumptions.shiftStart) || mins(end) > mins(run.assumptions.shiftEnd)) {
        warnings.push(`Outside the ${run.assumptions.shiftStart}–${run.assumptions.shiftEnd} working day.`);
      }
      if (mins(end) - mins(start) !== run.assumptions.defaultInspectionDurationMinutes) warnings.push(`Duration is not ${run.assumptions.defaultInspectionDurationMinutes} minutes.`);
      const absent = [...run.absenceEntries, ...(facts.absences ?? [])].some((a) => a.inspectorId === id && a.date === date);
      if (absent) warnings.push(`${id} is marked absent on ${date}.`);
      if (inspection?.scheduledStartTime && start !== inspection.scheduledStartTime) warnings.push(`Changes the fixed source time ${inspection.scheduledStartTime}.`);
      if (input.action === "reschedule_manually") {
        if (!isBusinessDay(date)) warnings.push(`${date} is not a business day.`);
        else if (!schedulingWindow(run.scheduleDate).searchDays.includes(date)) warnings.push(`${date} is outside the five-business-day window.`);
      }
    }
  }
  // At the review step the supervisor is shown the warnings first; the exception reason is required to save.
  if (!options.review && errors.length === 0 && warnings.length > 0 && blank(input.exceptionReason)) {
    errors.push(`This override bypasses a safety condition (${warnings.join(" ")}). Enter an explicit exception reason to save it as a ${SUPERVISOR_EXCEPTION_LABEL}.`);
  }
  return { errors, warnings };
}

// ── Dashboard counts ────────────────────────────────────────────────────────

export interface DashboardCounts {
  /** Valid same-day bookings (a booking with a validation alert is counted under intervention instead). */
  scheduledToday: number;
  /** Valid moves to a later business day. */
  futureDays: number;
  futureCaption: string;
  /** Open items other than later-day moves. */
  interventionOpen: number;
  /** All items other than later-day moves (open or resolved). */
  interventionTotal: number;
}

/** Dashboard counts in which every inspection of the proposal is counted in exactly one card. */
export function dashboardCounts(assignments: P2ProposedAssignment[], items: InterventionItem[], approved: boolean): DashboardCounts {
  const invalid = new Set(items.filter((i) => i.validationAlert).map((i) => i.inspectionNo));
  const valid = (a: P2ProposedAssignment) => isBooked(a) && !invalid.has(a.inspectionNo);
  const future = items.filter((i) => i.category === "Capacity / future-day review");
  const futureOpen = future.filter((i) => i.status === INTERVENTION_STATUS.open).length;
  const others = items.filter((i) => i.category !== "Capacity / future-day review");
  return {
    scheduledToday: assignments.filter((a) => a.result === "assigned" && valid(a)).length,
    futureDays: assignments.filter((a) => a.result === "rescheduled_next_available" && valid(a)).length,
    futureCaption: futureOpen > 0 ? `${futureOpen} awaiting supervisor confirmation` : approved ? "Approved with the proposal" : "Confirmed — pending proposal approval",
    interventionOpen: others.filter((i) => i.status === INTERVENTION_STATUS.open).length,
    interventionTotal: others.length,
  };
}
