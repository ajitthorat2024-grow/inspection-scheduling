import {
  isBookedResult,
  P2_ASSIGNED_REASON_CODES,
  P2_ASSIGNMENT_RESULTS,
  P2_CURRENT_COMPARISONS,
  P2_REASON_CODES,
  P2_PROPOSAL_STATUSES,
  type P2AbsenceInput,
  type P2ComparisonSummary,
  type P2InspectorSummary,
  type P2ProposalStatus,
  type P2ProposedAssignment,
  type P2TravelSimulationConfig,
  type P2TravelType,
  type P2UnresolvedItem,
} from "@/types/p2";

/**
 * Response-shape validation for the agent's output — the only checking code
 * is allowed to do. It confirms fields exist with the right types, enums, and
 * formats, and that an item is internally well-formed (e.g. an "assigned"
 * item names an inspector and times). It never judges whether a decision is
 * good — discipline fit, shift capacity, district, travel, and ordering are
 * the agent's responsibility — and it never modifies a value: a failure is
 * returned to the agent to correct itself.
 */

export type Validation<T> = { ok: true; value: T } | { ok: false; errors: string[] };

const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

class Checker {
  readonly errors: string[] = [];

  constructor(private readonly obj: Obj, private readonly path: string) {}

  private fail(field: string, message: string): void {
    this.errors.push(`${this.path}.${field} ${message}`);
  }

  string(field: string, { nonEmpty = true } = {}): string {
    const v = this.obj[field];
    if (typeof v !== "string") this.fail(field, "must be a string");
    else if (nonEmpty && v.trim() === "") this.fail(field, "must not be empty");
    return typeof v === "string" ? v : "";
  }

  nullableString(field: string): string | null {
    const v = this.obj[field];
    if (v === null) return null;
    if (typeof v !== "string") this.fail(field, "must be a string or null");
    return typeof v === "string" ? v : null;
  }

  time(field: string): string | null {
    const v = this.nullableString(field);
    if (v !== null && !HH_MM.test(v)) this.fail(field, `must be HH:MM (24-hour) or null, got "${v}"`);
    return v;
  }

  date(field: string): string {
    const v = this.string(field);
    if (v && !ISO_DATE.test(v)) this.fail(field, `must be YYYY-MM-DD, got "${v}"`);
    return v;
  }

  count(field: string): number {
    const v = this.obj[field];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0) this.fail(field, "must be a whole number ≥ 0");
    return typeof v === "number" ? v : 0;
  }

  boolean(field: string): boolean {
    const v = this.obj[field];
    if (typeof v !== "boolean") this.fail(field, "must be true or false");
    return v === true;
  }

  oneOf<T extends string>(field: string, allowed: readonly T[]): T {
    const v = this.obj[field];
    if (typeof v !== "string" || !(allowed as readonly string[]).includes(v)) {
      this.fail(field, `must be one of ${allowed.join(" | ")}`);
    }
    return v as T;
  }

  stringArray(field: string, { minItems = 0 } = {}): string[] {
    const v = this.obj[field];
    if (!Array.isArray(v) || v.some((s) => typeof s !== "string" || s.trim() === "")) {
      this.fail(field, "must be an array of non-empty strings");
      return [];
    }
    if (v.length < minItems) this.fail(field, `must contain at least ${minItems} item(s)`);
    return v as string[];
  }

  array(field: string): unknown[] {
    const v = this.obj[field];
    if (!Array.isArray(v)) {
      this.fail(field, "must be an array");
      return [];
    }
    return v;
  }
}

function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Maximum length of the one free-text field kept per decision; longer text belongs in an on-demand explanation. */
export const MAX_CHANGE_NOTE_CHARS = 240;
/** A compact source reference: PREFIX:value, e.g. INSP:705110, DISC:MCCANPJ, DISTRICT:219. */
export const SOURCE_REF_PATTERN = /^(INSP|DISC|DISTRICT|ABSENT|ASSUMPTION|LOGIC):\S.*$/;

/**
 * Compact decision contract (v2). Checks types, enums, formats, the controlled
 * reason code, and that the item is internally consistent (e.g. an "assigned"
 * item names an inspector and times, and uses an assignment reason code). It
 * never judges whether the decision is good and never changes a value.
 */
export function validateAssignment(input: unknown, path: string): Validation<P2ProposedAssignment> {
  if (!isObj(input)) return { ok: false, errors: [`${path} must be an object`] };
  const c = new Checker(input, path);
  const value: P2ProposedAssignment = {
    inspectionNo: c.string("inspectionNo"),
    result: c.oneOf("result", P2_ASSIGNMENT_RESULTS),
    proposedInspectorId: c.nullableString("proposedInspectorId"),
    startTime: c.time("startTime"),
    endTime: c.time("endTime"),
    travelMinutesBefore: c.count("travelMinutesBefore"),
    requiredDiscipline: c.string("requiredDiscipline"),
    originalDate: c.date("originalDate"),
    proposedDate: c.nullableString("proposedDate"),
    changeNote: c.nullableString("changeNote"),
    reasonCode: c.oneOf("reasonCode", P2_REASON_CODES),
    sourceRefs: c.stringArray("sourceRefs", { minItems: 1 }),
    comparisonWithCurrentAssignment: c.oneOf("comparisonWithCurrentAssignment", P2_CURRENT_COMPARISONS),
    changeFromPreviousProposal: c.nullableString("changeFromPreviousProposal"),
  };
  for (const ref of value.sourceRefs ?? []) {
    if (!SOURCE_REF_PATTERN.test(ref)) {
      c.errors.push(`${path}.sourceRefs: "${ref}" must be PREFIX:value with PREFIX one of INSP, DISC, DISTRICT, ABSENT, ASSUMPTION, LOGIC`);
    }
  }
  if (value.proposedDate && !ISO_DATE.test(value.proposedDate)) c.errors.push(`${path}.proposedDate must be YYYY-MM-DD or null`);
  if ((value.changeNote ?? "").length > MAX_CHANGE_NOTE_CHARS) {
    c.errors.push(`${path}.changeNote must be one short sentence (at most ${MAX_CHANGE_NOTE_CHARS} characters)`);
  }
  if ((value.changeFromPreviousProposal ?? "").length > MAX_CHANGE_NOTE_CHARS) {
    c.errors.push(`${path}.changeFromPreviousProposal must be one short sentence (at most ${MAX_CHANGE_NOTE_CHARS} characters)`);
  }

  // unassignedEvidence: required (non-empty) for "unassigned", null/absent otherwise.
  const rawEvidence = input.unassignedEvidence;
  if (rawEvidence !== undefined) {
    if (rawEvidence === null) {
      value.unassignedEvidence = null;
    } else if (!isObj(rawEvidence)) {
      c.errors.push(`${path}.unassignedEvidence must be an object or null`);
    } else {
      const e = new Checker(rawEvidence, `${path}.unassignedEvidence`);
      value.unassignedEvidence = {
        qualifiedInspectorsConsidered: e.stringArray("qualifiedInspectorsConsidered"),
        availableWindowsChecked: e.stringArray("availableWindowsChecked"),
      };
      c.errors.push(...e.errors);
    }
  }
  const needsEvidence = value.result === "unassigned" || value.result === "rescheduled_next_available";
  if (needsEvidence) {
    const ev = value.unassignedEvidence;
    if (!ev || ev.qualifiedInspectorsConsidered.length === 0 || ev.availableWindowsChecked.length === 0) {
      c.errors.push(
        `${path}: an "${value.result}" item must include unassignedEvidence listing the qualified inspectors considered and the windows checked with why each was not safe (use needs_clarification if no qualified inspector can be established)`,
      );
    }
  } else if (value.unassignedEvidence) {
    c.errors.push(`${path}: unassignedEvidence applies only to "unassigned" and "rescheduled_next_available" items; set it to null`);
  }

  // Internal consistency of one item — not a judgement of the decision.
  const booked = value.result === "assigned" || value.result === "rescheduled_next_available";
  if (booked) {
    if (!value.proposedInspectorId || !value.startTime || !value.endTime || !value.proposedDate) {
      c.errors.push(`${path}: an "${value.result}" item must include proposedInspectorId, proposedDate, startTime, and endTime`);
    } else if (HH_MM.test(value.startTime) && HH_MM.test(value.endTime) && minutes(value.endTime) <= minutes(value.startTime)) {
      c.errors.push(`${path}: endTime must be later than startTime`);
    }
  } else if (value.proposedInspectorId !== null || value.startTime !== null || value.endTime !== null || value.proposedDate !== null) {
    c.errors.push(`${path}: an "${value.result}" item must have proposedInspectorId, proposedDate, startTime, and endTime set to null`);
  }
  if (value.result === "assigned") {
    if (value.reasonCode && !P2_ASSIGNED_REASON_CODES.includes(value.reasonCode)) {
      c.errors.push(`${path}: reasonCode ${value.reasonCode} does not describe a same-day assignment; use one of ${P2_ASSIGNED_REASON_CODES.join(" | ")}`);
    }
    if (value.proposedDate && value.originalDate && value.proposedDate !== value.originalDate) {
      c.errors.push(`${path}: an "assigned" item is on its original date; use "rescheduled_next_available" for a later business day`);
    }
  } else {
    const expected: string[] =
      value.result === "rescheduled_next_available"
        ? ["NEXT_AVAILABLE_BUSINESS_DAY"]
        : value.result === "unassigned"
          ? ["UNASSIGNED_NO_SAFE_WINDOW", "UNASSIGNED_NO_QUALIFIED_INSPECTOR"]
          : ["NEEDS_SOURCE_CLARIFICATION"];
    if (value.reasonCode && !expected.includes(value.reasonCode)) c.errors.push(`${path}: a "${value.result}" item uses reasonCode ${expected.join(" or ")}`);
  }
  if (value.result === "rescheduled_next_available") {
    if (!(value.changeNote ?? "").trim()) c.errors.push(`${path}: a "rescheduled_next_available" item must include a short changeNote`);
  } else if (value.changeNote) {
    c.errors.push(`${path}: changeNote applies only to "rescheduled_next_available" items; set it to null`);
  }

  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, value };
}

/** Unresolved items stay one short sentence each; detail comes from an on-demand explanation. */
export const MAX_UNRESOLVED_TEXT_CHARS = 300;

export function validateUnresolvedItem(input: unknown, path: string): Validation<P2UnresolvedItem> {
  if (!isObj(input)) return { ok: false, errors: [`${path} must be an object`] };
  const c = new Checker(input, path);
  const value: P2UnresolvedItem = {
    inspectionNo: c.nullableString("inspectionNo"),
    issue: c.string("issue"),
    requiredClientInput: c.string("requiredClientInput"),
  };
  for (const field of ["issue", "requiredClientInput"] as const) {
    if (value[field].length > MAX_UNRESOLVED_TEXT_CHARS) c.errors.push(`${path}.${field} must be one short sentence (at most ${MAX_UNRESOLVED_TEXT_CHARS} characters)`);
  }
  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, value };
}

function validateInspectorSummary(input: unknown, path: string): Validation<P2InspectorSummary> {
  if (!isObj(input)) return { ok: false, errors: [`${path} must be an object`] };
  const c = new Checker(input, path);
  const value: P2InspectorSummary = {
    inspectorId: c.string("inspectorId"),
    inspectorName: c.string("inspectorName"),
    assignedInspectionCount: c.count("assignedInspectionCount"),
    plannedWorkMinutes: c.count("plannedWorkMinutes"),
    plannedTravelMinutes: c.count("plannedTravelMinutes"),
    totalPlannedMinutes: c.count("totalPlannedMinutes"),
    withinShift: c.boolean("withinShift"),
  };
  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, value };
}

function validateAbsenceInput(input: unknown, path: string): Validation<P2AbsenceInput> {
  if (!isObj(input)) return { ok: false, errors: [`${path} must be an object`] };
  const c = new Checker(input, path);
  const value: P2AbsenceInput = {
    inspectorId: c.string("inspectorId"),
    inspectorName: c.string("inspectorName"),
    date: c.date("date"),
    note: c.nullableString("note"),
  };
  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, value };
}

function validateComparisonSummary(input: unknown, path: string): Validation<P2ComparisonSummary> {
  if (!isObj(input)) return { ok: false, errors: [`${path} must be an object`] };
  const c = new Checker(input, path);
  const value: P2ComparisonSummary = {
    sameInspector: c.count("sameInspector"),
    changedInspector: c.count("changedInspector"),
    newlyAssigned: c.count("newlyAssigned"),
    unassigned: c.count("unassigned"),
    notComparable: c.count("notComparable"),
  };
  return c.errors.length ? { ok: false, errors: c.errors } : { ok: true, value };
}

function validateList<T>(items: unknown[], path: string, one: (item: unknown, path: string) => Validation<T>): Validation<T[]> {
  const values: T[] = [];
  const errors: string[] = [];
  items.forEach((item, i) => {
    const r = one(item, `${path}[${i}]`);
    if (r.ok) values.push(r.value);
    else errors.push(...r.errors);
  });
  return errors.length ? { ok: false, errors } : { ok: true, value: values };
}

export interface P2BatchSubmission {
  runId: string;
  assignments: P2ProposedAssignment[];
  unresolvedItems: P2UnresolvedItem[];
}

export function validateBatchSubmission(input: unknown): Validation<P2BatchSubmission> {
  if (!isObj(input)) return { ok: false, errors: ["arguments must be an object"] };
  const c = new Checker(input, "batch");
  const runId = c.string("runId");
  const assignments = validateList(c.array("assignments"), "assignments", validateAssignment);
  const unresolved = validateList(c.array("unresolvedItems"), "unresolvedItems", validateUnresolvedItem);
  const errors = [...c.errors, ...(assignments.ok ? [] : assignments.errors), ...(unresolved.ok ? [] : unresolved.errors)];
  if (errors.length || !assignments.ok || !unresolved.ok) return { ok: false, errors };
  return { ok: true, value: { runId, assignments: assignments.value, unresolvedItems: unresolved.value } };
}

/** Which per-item comparisonWithCurrentAssignment value each comparisonSummary field counts (1:1). */
export const P2_COMPARISON_SUMMARY_FIELDS: Record<keyof P2ComparisonSummary, P2ProposedAssignment["comparisonWithCurrentAssignment"]> = {
  sameInspector: "same",
  changedInspector: "changed",
  newlyAssigned: "newly_assigned",
  unassigned: "currently_unassigned",
  notComparable: "not_comparable",
};

/**
 * Contract integrity: the agent's comparisonSummary must equal a plain count
 * of its own per-item comparison values. Reports mismatches only — it never
 * edits the summary or any assignment; the agent must correct one or the other.
 */
export function checkComparisonSummary(
  assignments: Pick<P2ProposedAssignment, "comparisonWithCurrentAssignment">[],
  summary: P2ComparisonSummary,
): string[] {
  const errors: string[] = [];
  for (const [field, value] of Object.entries(P2_COMPARISON_SUMMARY_FIELDS) as [keyof P2ComparisonSummary, string][]) {
    const counted = assignments.filter((a) => a.comparisonWithCurrentAssignment === value).length;
    if (summary[field] !== counted) {
      errors.push(
        `comparisonSummary.${field} is ${summary[field]}, but ${counted} of your saved items have comparisonWithCurrentAssignment "${value}". Correct the summary or the items.`,
      );
    }
  }
  return errors;
}

export interface P2FinalSubmission {
  runId: string;
  status: P2ProposalStatus;
  assumptionsUsed: string[];
  absenceInputs: P2AbsenceInput[];
  inspectorSummary: P2InspectorSummary[];
  unresolvedItems: P2UnresolvedItem[];
  comparisonSummary: P2ComparisonSummary;
}

/** The agent's closing save: everything in the contract except assignments, which it saved in batches. */
export function validateFinalSubmission(input: unknown): Validation<P2FinalSubmission> {
  if (!isObj(input)) return { ok: false, errors: ["arguments must be an object"] };
  const c = new Checker(input, "proposal");
  const runId = c.string("runId");
  const status = c.oneOf("status", P2_PROPOSAL_STATUSES);
  const assumptionsUsed = c.stringArray("assumptionsUsed", { minItems: 1 });
  const absences = validateList(c.array("absenceInputs"), "absenceInputs", validateAbsenceInput);
  const summary = validateList(c.array("inspectorSummary"), "inspectorSummary", validateInspectorSummary);
  const unresolved = validateList(c.array("unresolvedItems"), "unresolvedItems", validateUnresolvedItem);
  const comparison = validateComparisonSummary(input.comparisonSummary, "proposal.comparisonSummary");

  const errors = [
    ...c.errors,
    ...(absences.ok ? [] : absences.errors),
    ...(summary.ok ? [] : summary.errors),
    ...(unresolved.ok ? [] : unresolved.errors),
    ...(comparison.ok ? [] : comparison.errors),
  ];
  if (errors.length || !absences.ok || !summary.ok || !unresolved.ok || !comparison.ok) return { ok: false, errors };
  return {
    ok: true,
    value: {
      runId,
      status,
      assumptionsUsed,
      absenceInputs: absences.value,
      inspectorSummary: summary.value,
      unresolvedItems: unresolved.value,
      comparisonSummary: comparison.value,
    },
  };
}

// ── Overlap consistency guardrail ────────────────────────────────────────────

const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** An assigned item's full occupied window: travel before it plus the inspection itself, in minutes of the day. */
function occupiedWindow(a: Pick<P2ProposedAssignment, "startTime" | "endTime" | "travelMinutesBefore">): { from: number; to: number } | null {
  if (!a.startTime || !a.endTime || !HH_MM.test(a.startTime) || !HH_MM.test(a.endTime)) return null;
  return { from: minutes(a.startTime) - a.travelMinutesBefore, to: minutes(a.endTime) };
}

/**
 * Reports every pair of assigned items for the same inspector whose occupied
 * windows (travel + inspection) overlap. Touching windows (one ends when the
 * next one's travel begins) do not overlap. When `onlyInvolving` is given,
 * only pairs that include one of those InspectionNos are reported (the items
 * being saved now). Reports only: it never moves, reassigns, or reorders anything.
 */
export function findOverlaps(
  assignments: Pick<
    P2ProposedAssignment,
    "inspectionNo" | "result" | "proposedInspectorId" | "proposedDate" | "startTime" | "endTime" | "travelMinutesBefore"
  >[],
  onlyInvolving?: ReadonlySet<string>,
  runScheduleDate = "",
): string[] {
  // Keyed by inspector AND day: the same inspector may hold the same time on different business days.
  const byInspectorDay = new Map<string, { no: string; from: number; to: number; start: string; end: string; travel: number }[]>();
  for (const a of assignments) {
    if ((a.result !== "assigned" && a.result !== "rescheduled_next_available") || !a.proposedInspectorId) continue;
    const w = occupiedWindow(a);
    if (!w) continue;
    const key = `${a.proposedInspectorId}|${a.proposedDate ?? runScheduleDate}`;
    const list = byInspectorDay.get(key) ?? [];
    list.push({ no: a.inspectionNo, ...w, start: a.startTime!, end: a.endTime!, travel: a.travelMinutesBefore });
    byInspectorDay.set(key, list);
  }
  const errors: string[] = [];
  for (const [key, list] of byInspectorDay) {
    const [inspectorId, day] = key.split("|");
    list.sort((x, y) => x.from - y.from);
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length && list[j].from < list[i].to; j += 1) {
        const [x, y] = [list[i], list[j]];
        if (onlyInvolving && !onlyInvolving.has(x.no) && !onlyInvolving.has(y.no)) continue;
        errors.push(
          `${inspectorId} is double-booked${day ? ` on ${day}` : ""}: ${x.no} occupies ${clock(x.from)}–${x.end} (${x.travel} min travel + ${x.start}–${x.end}) and ${y.no} occupies ${clock(y.from)}–${y.end} (${y.travel} min travel + ${y.start}–${y.end}). Change one of your decisions so they do not overlap.`,
        );
      }
    }
  }
  return errors;
}


// ── POC simulated travel guardrail ──────────────────────────────────────────

type TravelItem = Pick<
  P2ProposedAssignment,
  "inspectionNo" | "result" | "proposedInspectorId" | "proposedDate" | "startTime" | "endTime" | "travelMinutesBefore" | "travelType"
>;

/** What the app records with a saved trip (never changes the agent's decision). */
export interface P2TravelStamp {
  travelType: P2TravelType;
  travelFromInspectionNo: string | null;
  travelConfigVersion: string;
}

export interface P2TravelFacts {
  parcelOf: (inspectionNo: string) => string | null;
  isRemote: (inspectionNo: string) => boolean;
}

/**
 * Checks each saved trip's travel against the POC travel simulator. Like the
 * overlap guardrail it only reports — it never picks an inspector, an order, a
 * day, or a time, and a mismatch goes back to the agent to fix.
 *
 * Per inspector and day, in the agent's own start-time order, a trip starts at
 * the previous physical stop (remote / LRI stops do not move the inspector) or,
 * for the first physical stop, at the start of the day. The minutes must equal
 * the simulator's value for that movement. With `onlyInvolving`, the stops being
 * saved are checked, plus the next physical stop after each (its incoming trip
 * changes); without it, every stop that already carries a saved travel type.
 * Decisions saved before the simulator (no travelType) are left as they are.
 * Returns the travel type to record with each checked stop.
 */
export function checkSimulatedTravel(
  assignments: TravelItem[],
  facts: P2TravelFacts,
  simulate: (movement: {
    inspectorId: string;
    scheduleDate: string;
    fromInspectionNo: string | null;
    toInspectionNo: string;
    fromParcelNumber: string | null;
    toParcelNumber: string | null;
    toIsRemote: boolean;
  }) => { travelType: P2TravelType; travelMinutes: number; configVersion: string },
  onlyInvolving?: ReadonlySet<string>,
  runScheduleDate = "",
): { errors: string[]; stamps: Map<string, P2TravelStamp> } {
  const byInspectorDay = new Map<string, TravelItem[]>();
  for (const a of assignments) {
    if ((a.result !== "assigned" && a.result !== "rescheduled_next_available") || !a.proposedInspectorId || !a.startTime) continue;
    const key = `${a.proposedInspectorId}|${a.proposedDate ?? runScheduleDate}`;
    byInspectorDay.set(key, [...(byInspectorDay.get(key) ?? []), a]);
  }
  const errors: string[] = [];
  const stamps = new Map<string, P2TravelStamp>();
  for (const [key, stops] of byInspectorDay) {
    const [inspectorId, day] = key.split("|");
    stops.sort((x, y) => minutes(x.startTime!) - minutes(y.startTime!));
    let previous: TravelItem | null = null;
    let previousChanged = false;
    for (const stop of stops) {
      const remote = facts.isRemote(stop.inspectionNo);
      const involved = onlyInvolving ? onlyInvolving.has(stop.inspectionNo) : stop.travelType !== undefined;
      const check = involved || (!remote && previousChanged && stop.travelType !== undefined);
      if (check) {
        const expected = simulate({
          inspectorId,
          scheduleDate: day,
          fromInspectionNo: previous?.inspectionNo ?? null,
          toInspectionNo: stop.inspectionNo,
          fromParcelNumber: previous ? facts.parcelOf(previous.inspectionNo) : null,
          toParcelNumber: facts.parcelOf(stop.inspectionNo),
          toIsRemote: remote,
        });
        if (stop.travelMinutesBefore !== expected.travelMinutes) {
          const from = previous ? `from ${previous.inspectionNo}` : "as the first physical inspection of the day";
          errors.push(
            `${stop.inspectionNo} (${inspectorId}${day ? ` on ${day}` : ""} ${stop.startTime}): travel ${from} is ${expected.travelMinutes} min (${expected.travelType}) in the POC travel simulator, not ${stop.travelMinutesBefore}.` +
              (involved ? " Use get_poc_travel_times for this movement." : " Inserting a stop before it changed its incoming trip: re-save it with that travel and a time that still fits."),
          );
        } else {
          stamps.set(stop.inspectionNo, { travelType: expected.travelType, travelFromInspectionNo: previous?.inspectionNo ?? null, travelConfigVersion: expected.configVersion });
        }
      }
      if (!remote) {
        previousChanged = involved;
        previous = stop;
      }
    }
  }
  return { errors, stamps };
}

/** The simulator settings a run uses. */
export type { P2TravelSimulationConfig };

// ── Pre-fixed-time window evidence guardrail ────────────────────────────────

/** Shortest window worth checking before a fixed-time inspection: one 15-minute inspection plus the minimum 5-minute trip. */
export const MIN_PRE_FIXED_WINDOW_MINUTES = 20;
const SHIFT_START_MINUTES = 8 * 60;

type WindowItem = Pick<
  P2ProposedAssignment,
  "inspectionNo" | "result" | "proposedInspectorId" | "proposedDate" | "startTime" | "travelMinutesBefore" | "unassignedEvidence"
>;

/**
 * For "rescheduled_next_available" decisions being saved: when the assigned
 * inspector's first inspection on the original date has a fixed start time and
 * leaves usable time from 08:00 until travel to it begins, the agent's
 * availableWindowsChecked must show it checked that window
 * ("PRE-FIXED WINDOW <INSPECTOR_ID> 08:00-<HH:MM>: ..."). Reports only: it
 * never chooses an inspection, inspector or time, and never moves anything.
 */
export function findMissingPreFixedWindowEvidence(
  assignments: WindowItem[],
  onlyInvolving: ReadonlySet<string>,
  runScheduleDate: string,
  fixedStartOf: (inspectionNo: string) => string | null,
): string[] {
  const errors: string[] = [];
  for (const a of assignments) {
    if (!onlyInvolving.has(a.inspectionNo) || a.result !== "rescheduled_next_available" || !a.proposedInspectorId) continue;
    const inspector = a.proposedInspectorId;
    const firstStop = assignments
      .filter(
        (s) =>
          (s.result === "assigned" || s.result === "rescheduled_next_available") &&
          s.proposedInspectorId === inspector &&
          (s.proposedDate ?? runScheduleDate) === runScheduleDate &&
          s.startTime &&
          HH_MM.test(s.startTime),
      )
      .sort((x, y) => minutes(x.startTime!) - minutes(y.startTime!))[0];
    if (!firstStop || fixedStartOf(firstStop.inspectionNo) === null) continue;
    const travelBegins = minutes(firstStop.startTime!) - firstStop.travelMinutesBefore;
    if (travelBegins - SHIFT_START_MINUTES < MIN_PRE_FIXED_WINDOW_MINUTES) continue;
    const until = clock(travelBegins);
    const prefix = `PRE-FIXED WINDOW ${inspector} 08:00-`;
    const recorded = (w: string) => w.trim().startsWith(prefix) && /^\d{2}:\d{2}:/.test(w.trim().slice(prefix.length));
    if (!(a.unassignedEvidence?.availableWindowsChecked ?? []).some(recorded)) {
      errors.push(
        `${a.inspectionNo} (moved to ${a.proposedDate} with ${inspector}): on ${runScheduleDate} ${inspector} is free from 08:00 until travel to the fixed-time inspection ${firstStop.inspectionNo} begins at ${until}. Check that window first (rule 15); if nothing more fits, add to availableWindowsChecked "PRE-FIXED WINDOW ${inspector} 08:00-${until}: <why nothing more fits>".`,
      );
    }
  }
  return errors;
}

// ── Original appointment time guardrail (next-business-day moves) ───────────

/** The explained exception a later-day move may carry when its original time is unsafe on the new date. */
export const TIME_EXCEPTION_PREFIX = "TIME EXCEPTION:";

type MoveItem = Pick<P2ProposedAssignment, "inspectionNo" | "result" | "proposedDate" | "startTime" | "endTime" | "changeNote">;

/**
 * For "rescheduled_next_available" decisions being saved (reports only; it
 * never chooses a time, an inspector or a day, and never moves anything):
 * - an inspection with an original appointment (its booking on the original
 *   date in the proposal a revision starts from) keeps that start time and
 *   duration on the new business day, unless the agent records an explained
 *   exception in changeNote ("TIME EXCEPTION: original HH:MM-HH:MM conflicts
 *   with <InspectionNo or reason>");
 * - an inspection whose source start time is present but ambiguous is never
 *   given a time: it stays needs_clarification.
 */
export function findChangedOriginalTimes(
  assignments: MoveItem[],
  onlyInvolving: ReadonlySet<string>,
  originalOf: (inspectionNo: string) => { start: string; end: string } | null,
  hasAmbiguousSourceTime: (inspectionNo: string) => boolean,
): string[] {
  const errors: string[] = [];
  for (const a of assignments) {
    if (!onlyInvolving.has(a.inspectionNo) || a.result !== "rescheduled_next_available") continue;
    if (hasAmbiguousSourceTime(a.inspectionNo)) {
      errors.push(`${a.inspectionNo}: its source start time is ambiguous, so it must stay needs_clarification (rule 13). Never give it an invented time.`);
      continue;
    }
    const original = originalOf(a.inspectionNo);
    if (!original || (a.startTime === original.start && a.endTime === original.end)) continue;
    const note = (a.changeNote ?? "").trim();
    if (note.startsWith(TIME_EXCEPTION_PREFIX) && note.includes(original.start)) continue;
    errors.push(
      `${a.inspectionNo}: moved to ${a.proposedDate} at ${a.startTime}-${a.endTime}, but its original appointment is ${original.start}-${original.end}. Keep ${original.start}-${original.end} on the new business day (rule 14). If that time is genuinely unsafe there, return needs_clarification, or explain the exception in changeNote as "${TIME_EXCEPTION_PREFIX} original ${original.start}-${original.end} conflicts with <InspectionNo or reason>".`,
    );
  }
  return errors;
}

// ── Same-district guardrail ─────────────────────────────────────────────────

/**
 * Same-district guardrail (factual check only). A booked decision (assigned or
 * rescheduled_next_available) is rejected when its inspection has a non-blank
 * InspectionDistrict that the proposed inspector's Inspector-District rows do
 * not include. It only verifies the agent's stated assignment against the
 * source rows: it never names, selects or ranks another inspector and offers
 * no out-of-district fallback — the agent corrects its own decision.
 * Inspections without a district are outside this check (they stay
 * needs_clarification).
 */
export function findOutOfDistrictAssignments(
  assignments: Pick<P2ProposedAssignment, "inspectionNo" | "result" | "proposedInspectorId">[],
  onlyInvolving: ReadonlySet<string>,
  districtOf: (inspectionNo: string) => string | null,
  covers: (inspectorId: string, district: string) => boolean,
): string[] {
  const errors: string[] = [];
  for (const a of assignments) {
    if (!onlyInvolving.has(a.inspectionNo) || !isBookedResult(a.result) || !a.proposedInspectorId) continue;
    const district = (districtOf(a.inspectionNo) ?? "").trim();
    if (district === "" || covers(a.proposedInspectorId, district)) continue;
    errors.push(
      `${a.inspectionNo}: requires district ${district}, but proposed inspector ${a.proposedInspectorId} does not cover district ${district} in Inspector-District. Out-of-district assignment is not allowed (rule 3): correct this decision yourself — a qualified inspector who covers district ${district}, or unassigned with evidence.`,
    );
  }
  return errors;
}

// ── Fixed source time guardrail ─────────────────────────────────────────────

/**
 * Fixed source time guardrail (factual check only). A booked decision for an
 * inspection with a valid ScheduledStartTime must start at exactly that time,
 * on the original date or on a later business day (rule 21). It never picks a
 * date, inspector or time; the agent corrects its own decision.
 */
export function findChangedFixedTimes(
  assignments: Pick<P2ProposedAssignment, "inspectionNo" | "result" | "proposedInspectorId" | "startTime" | "endTime" | "proposedDate">[],
  onlyInvolving: ReadonlySet<string>,
  fixedTimeOf: (inspectionNo: string) => string | null,
): string[] {
  const errors: string[] = [];
  for (const a of assignments) {
    if (!onlyInvolving.has(a.inspectionNo) || !isBookedResult(a.result) || !a.startTime) continue;
    const fixed = fixedTimeOf(a.inspectionNo);
    if (!fixed || a.startTime === fixed) continue;
    errors.push(
      `${a.inspectionNo}: its source ScheduledStartTime is ${fixed}, a fixed appointment time, but it is booked at ${a.startTime} on ${a.proposedDate ?? "the original date"}. A fixed time never changes (rule 21): book it at exactly ${fixed} on the original date or on a later business day, or return unassigned / needs_clarification with evidence.`,
    );
  }
  return errors;
}
