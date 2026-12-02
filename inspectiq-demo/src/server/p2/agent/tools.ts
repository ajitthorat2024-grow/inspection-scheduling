import type { FunctionTool } from "@azure/ai-projects";
import type { P2Repository } from "@/server/p2/repository-core";
import { schedulingWindow } from "@/server/p2/business-days";
import {
  checkComparisonSummary,
  findOverlaps,
  checkSimulatedTravel,
  findChangedOriginalTimes,
  findChangedFixedTimes,
  findMissingPreFixedWindowEvidence,
  findOutOfDistrictAssignments,
  validateBatchSubmission,
  validateFinalSubmission,
  type P2BatchSubmission,
  type P2TravelFacts,
  type P2TravelStamp,
} from "@/server/p2/agent/validate-proposal";
import { P2_TRAVEL_SIMULATION, isRemoteInspection, movementKey, simulateTravel } from "@/server/p2/travel-simulation";
import { P2_REASON_CODES, type P2Inspection, type P2ProposedAssignment, type P2ScheduleRun, type P2UnresolvedItem } from "@/types/p2";

/**
 * The Foundry agent's tools. Narrow and run-scoped: the agent never gets
 * general data access.
 *
 * Read tools return source-derived fields with sheet/row references exactly
 * as imported. They do not filter candidates, map disciplines, rank
 * inspectors, or compute schedules or capacity. The only selection they do
 * is what the agent itself asks for (a date, a page, a list of IDs).
 *
 * Save tools validate the response shape (validate-proposal.ts) plus that the
 * agent refers to real source IDs, then store the agent's output unchanged.
 * A failure goes back to the agent to fix; code never corrects it.
 */

export const MAX_BATCH_SIZE = 40;
const MAX_PAGE_SIZE = 200;
const MAX_SCHEDULE_IDS = 30;
const MAX_LOOKUP_IDS = 40;
/** Inspector-Discipline rows per get_inspector_disciplines call; more matches are paged with a cursor. */
export const MAX_DISCIPLINE_ROWS = 40;
export const MAX_TRAVEL_TRIPS = 40;

// ── JSON-schema helpers (strict function calling: every property required,
// no additional properties, nullability via a type union) ─────────────────

const str = (description: string) => ({ type: "string", description });
const nullableStr = (description: string) => ({ type: ["string", "null"], description });
const int = (description: string) => ({ type: "integer", description });
const obj = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

const ASSIGNMENT_SCHEMA = obj({
  inspectionNo: str("InspectionNo exactly as returned by the inspection tools."),
  result: { type: "string", enum: ["assigned", "rescheduled_next_available", "unassigned", "needs_clarification"] },
  originalDate: str("The inspection's original schedule date (YYYY-MM-DD), as in the source."),
  proposedDate: nullableStr(
    'The day you propose (YYYY-MM-DD): the original date for "assigned"; a business day from get_scheduling_window for "rescheduled_next_available"; null otherwise.',
  ),
  proposedInspectorId: nullableStr("INSPECTOR_ID from the inspector sheets; null unless the result books an inspector."),
  startTime: nullableStr("Inspection start, HH:MM 24-hour, on proposedDate; null unless the result books an inspector."),
  endTime: nullableStr("Inspection end, HH:MM 24-hour, on proposedDate; null unless the result books an inspector."),
  travelMinutesBefore: int("Travel minutes immediately before this inspection (0 when not assigned)."),
  requiredDiscipline: str('The required discipline you identified, or "unresolved".'),
  reasonCode: { type: "string", enum: [...P2_REASON_CODES], description: "Your controlled reason for this decision." },
  sourceRefs: {
    type: "array",
    items: { type: "string" },
    description:
      "Compact source references you relied on: INSP:<InspectionNo>, DISC:<INSPECTOR_ID>, DISTRICT:<district>, ABSENT:<INSPECTOR_ID>, ASSUMPTION:<name>, LOGIC:<rule>.",
  },
  comparisonWithCurrentAssignment: {
    type: "string",
    enum: ["same", "changed", "newly_assigned", "currently_unassigned", "not_comparable"],
  },
  changeFromPreviousProposal: nullableStr(
    "Revision runs only: one short sentence on how this differs from the previous proposal; null if unchanged or no previous proposal.",
  ),
  changeNote: nullableStr('"rescheduled_next_available" only: one short sentence on why and to which day it moved; null otherwise.'),
  unassignedEvidence: {
    anyOf: [
      obj({
        qualifiedInspectorsConsidered: {
          type: "array",
          items: { type: "string" },
          description: "Every INSPECTOR_ID you assessed as holding the required discipline.",
        },
        availableWindowsChecked: {
          type: "array",
          items: { type: "string" },
          description: 'Each window checked and why it was not safe, compact, e.g. "MCCANPJ 14:00-14:30: travel+15 min exceeds gap".',
        },
      }),
      { type: "null" },
    ],
    description: 'Required when result is "unassigned" or "rescheduled_next_available" (the original day\'s full check, plus the later days for "unassigned"); null otherwise.',
  },
});

const UNRESOLVED_SCHEMA = obj({
  inspectionNo: nullableStr("Affected InspectionNo, or null for a general issue."),
  issue: str("One short sentence: what prevents a safe decision."),
  requiredClientInput: str("One short sentence: exactly what the client must supply or confirm."),
});

export const P2_AGENT_TOOLS: FunctionTool[] = [
  {
    type: "function",
    name: "get_poc_assumptions",
    description: "Returns the visible POC assumptions (shift, durations, travel, availability, comparison rules).",
    strict: true,
    parameters: obj({}),
  },
  {
    type: "function",
    name: "get_assignment_logic_reference",
    description:
      "Returns the client's current Accela inspector-assignment script as reference text. It is an extract for understanding the business process; it is not executed.",
    strict: true,
    parameters: obj({}),
  },
  {
    type: "function",
    name: "get_inspections_for_date",
    description:
      "Returns one page of the inspections due on a date, in source row order, with source row references. Current inspector is not included; use get_current_assignment_baseline for comparison.",
    strict: true,
    parameters: obj({
      date: str("YYYY-MM-DD"),
      offset: int("Zero-based index of the first inspection to return."),
      limit: int(`Page size, 1–${MAX_PAGE_SIZE}.`),
    }),
  },
  {
    type: "function",
    name: "get_discipline_names",
    description:
      "Returns the distinct discipline names used in Inspector-Discipline (names only, no inspector rows), so you can name a discipline exactly in find_qualified_inspectors or get_inspector_disciplines.",
    strict: true,
    parameters: obj({}),
  },
  {
    type: "function",
    name: "get_inspector_disciplines",
    description: `Returns only the Inspector-Discipline rows matching the filter you give (inspector ID, name, discipline, source row): a discipline, a list of INSPECTOR_IDs (at most ${MAX_LOOKUP_IDS}), or both. At least one filter is required — the whole sheet is never returned. At most ${MAX_DISCIPLINE_ROWS} rows per call; pass nextCursor back as cursor for more. It does not rank or choose.`,
    strict: true,
    parameters: obj({
      discipline: nullableStr("Discipline name exactly as in Inspector-Discipline (see get_discipline_names), or null."),
      inspectorIds: { type: ["array", "null"], items: { type: "string" }, description: `INSPECTOR_IDs, at most ${MAX_LOOKUP_IDS}, or null.` },
      cursor: { type: ["integer", "null"], description: "null for the first page; otherwise nextCursor from the previous call." },
    }),
  },
  {
    type: "function",
    name: "get_inspections_by_id",
    description: `Returns the source details of only the InspectionNos you list (at most ${MAX_LOOKUP_IDS}), with source row references.`,
    strict: true,
    parameters: obj({
      inspectionNos: { type: "array", items: { type: "string" }, description: `InspectionNos, at most ${MAX_LOOKUP_IDS}.` },
    }),
  },
  {
    type: "function",
    name: "get_inspector_profiles",
    description: `Returns the Inspector-Discipline and Inspector-District rows of only the INSPECTOR_IDs you list (at most ${MAX_LOOKUP_IDS}). It does not rank or choose.`,
    strict: true,
    parameters: obj({
      inspectorIds: { type: "array", items: { type: "string" }, description: `INSPECTOR_IDs, at most ${MAX_LOOKUP_IDS}.` },
    }),
  },
  {
    type: "function",
    name: "get_inspector_districts",
    description: `Returns the Inspector-District rows of only the INSPECTOR_IDs you list (at most ${MAX_LOOKUP_IDS}), grouped by inspector, with source rows. Request only the inspectors you are considering.`,
    strict: true,
    parameters: obj({
      inspectorIds: { type: "array", items: { type: "string" }, description: `INSPECTOR_IDs, 1–${MAX_LOOKUP_IDS}.` },
    }),
  },
  {
    type: "function",
    name: "get_scheduling_window",
    description:
      "Returns the original schedule date and the next business days (Monday–Friday, no holiday calendar) you may search, in date order, when no safe slot exists on the original day.",
    strict: true,
    parameters: obj({ runId: str("The run ID given in the task message.") }),
  },
  {
    type: "function",
    name: "get_absent_inspectors",
    description:
      "Returns inspectors a supervisor marked absent on the original date or on any day of the scheduling window, each with its date, as recorded when this run started.",
    strict: true,
    parameters: obj({ date: str("YYYY-MM-DD") }),
  },
  {
    type: "function",
    name: "get_current_assignment_baseline",
    description:
      "Returns the current Accela InspectorName per inspection from the workbook. Comparison baseline only — not a starting schedule. Pass inspectionNos to limit the response, or null for all on the date.",
    strict: true,
    parameters: obj({
      date: str("YYYY-MM-DD"),
      inspectionNos: { type: ["array", "null"], items: { type: "string" }, description: "InspectionNos, or null for all." },
    }),
  },
  {
    type: "function",
    name: "get_previous_proposal",
    description:
      "Returns the most recent earlier finalised proposal for the date (null if none), for context when revising after an absence.",
    strict: true,
    parameters: obj({ date: str("YYYY-MM-DD") }),
  },
  {
    type: "function",
    name: "get_schedule_draft",
    description:
      "Returns what you have saved so far in this run: each inspector's saved stops ordered by your start times, items you left unassigned or needing clarification, unresolved items, and the InspectionNos not yet saved.",
    strict: true,
    parameters: obj({ runId: str("The run ID given in the task message.") }),
  },
  {
    type: "function",
    name: "get_absence_recovery_context",
    description:
      "Scoped revision only — everything normally needed in ONE call: the POC assumptions, the scheduling window, recorded absences, ONLY the reopened inspections (source fields, baseline decision, current Accela name), and for each discipline those inspections were decided under, the inspectors holding it (district coverage for the reopened inspections' districts, absence dates, and their saved bookings on the schedule date and the window days). It lists source data only; it does not rank or choose.",
    strict: true,
    parameters: obj({ runId: str("The run ID given in the task message.") }),
  },
  {
    type: "function",
    name: "get_revision_scope",
    description:
      "Scoped revision only (absence revision or unassigned review): the baseline, any absent inspectors, and ONLY the reopened inspections — each with its source fields (team, record type, district, fixed time) and baseline decision — plus which of them you have not re-decided yet. All other inspections are carried forward unchanged from the baseline.",
    strict: true,
    parameters: obj({ runId: str("The run ID given in the task message.") }),
  },
  {
    type: "function",
    name: "find_qualified_inspectors",
    description:
      "Returns the Inspector-Discipline rows for exactly the discipline you name, one entry per inspector, in source order, each marked with whether their Inspector-District rows include the district you name and whether they are recorded absent. It does not rank or choose.",
    strict: true,
    parameters: obj({
      discipline: str("Discipline name exactly as in Inspector-Discipline."),
      district: nullableStr("InspectionDistrict to check coverage for, or null."),
    }),
  },
  {
    type: "function",
    name: "get_inspector_schedules",
    description:
      "Returns the saved stops (travel, start, end, inspection) in this run on one day for only the inspectors you list, with whether each is recorded absent that day, so you can check availability, shift, travel, and overlap for your candidates.",
    strict: true,
    parameters: obj({
      runId: str("The run ID given in the task message."),
      date: nullableStr("YYYY-MM-DD: the original date or a day of the scheduling window; null for the original date."),
      inspectorIds: { type: "array", items: { type: "string" }, description: `INSPECTOR_IDs, at most ${MAX_SCHEDULE_IDS}.` },
    }),
  },
  {
    type: "function",
    name: "get_poc_travel_times",
    description: `POC travel-time simulator (no maps, GPS or traffic) for up to ${MAX_TRAVEL_TRIPS} trips in ONE call — gather every trip a batch needs (candidate checks, and incoming and outgoing trips for insertions) and ask for them together. Per trip: 0 for a remote / LRI inspection, 0 for consecutive physical inspections of the same inspector on the same day at the same non-empty ParcelNumber, otherwise a stable simulated value of 5–45 minutes. Use each travelMinutes as that stop's travelMinutesBefore. It does not choose an inspector, order, day or time.`,
    strict: true,
    parameters: obj({
      trips: {
        type: "array",
        description: `1–${MAX_TRAVEL_TRIPS} trips.`,
        items: obj({
          inspectorId: str("INSPECTOR_ID making the trip."),
          scheduleDate: str("YYYY-MM-DD: the day of the trip (the original date or a day of the scheduling window)."),
          fromParcelNumber: nullableStr("ParcelNumber of the inspector's previous physical inspection that day; null for the first physical inspection of the day."),
          toParcelNumber: nullableStr("ParcelNumber of the inspection being travelled to."),
          fromInspectionNo: nullableStr("InspectionNo of the inspector's previous physical inspection that day; null for the first physical inspection of the day."),
          toInspectionNo: str("InspectionNo being travelled to."),
        }),
      },
    }),
  },
  {
    type: "function",
    name: "get_inspector_daily_schedule",
    description:
      "One inspector's day in this run — any completed inspections and their saved stops in time order (district, parcel, saved travel type and minutes, start, end) — so you can see the previous and next stop around a new inspection.",
    strict: true,
    parameters: obj({
      inspectorId: str("INSPECTOR_ID"),
      date: str("YYYY-MM-DD: the original date or a day of the scheduling window."),
    }),
  },
  {
    type: "function",
    name: "save_schedule_proposal_batch",
    description: `Saves up to ${MAX_BATCH_SIZE} of your inspection decisions to this run's draft, plus any unresolved items for them. Re-saving an InspectionNo replaces your earlier decision for it.`,
    strict: true,
    parameters: obj({
      runId: str("The run ID given in the task message."),
      assignments: { type: "array", items: ASSIGNMENT_SCHEMA },
      unresolvedItems: { type: "array", items: UNRESOLVED_SCHEMA },
    }),
  },
  {
    type: "function",
    name: "save_schedule_proposal",
    description:
      "Finalises the run's proposal once every inspection for the date is saved in the draft. Provide the summary parts of the response contract; assignments are taken from your saved draft. In a scoped revision, give inspectorSummary entries only for inspectors whose schedule changed (including any absent inspector); the baseline's entries for everyone else are kept unchanged.",
    strict: true,
    parameters: obj({
      runId: str("The run ID given in the task message."),
      status: { type: "string", enum: ["proposed", "needs_clarification", "incomplete"] },
      assumptionsUsed: { type: "array", items: { type: "string" } },
      absenceInputs: {
        type: "array",
        items: obj({
          inspectorId: str("INSPECTOR_ID"),
          inspectorName: str("INSPECTOR_NAME"),
          date: str("YYYY-MM-DD"),
          note: nullableStr("Supervisor note, or null."),
        }),
      },
      inspectorSummary: {
        type: "array",
        items: obj({
          inspectorId: str("INSPECTOR_ID"),
          inspectorName: str("INSPECTOR_NAME"),
          assignedInspectionCount: int("Inspections assigned to this inspector."),
          plannedWorkMinutes: int("Total inspection minutes."),
          plannedTravelMinutes: int("Total travel minutes."),
          totalPlannedMinutes: int("Work plus travel minutes."),
          withinShift: { type: "boolean" },
        }),
      },
      unresolvedItems: {
        type: "array",
        items: UNRESOLVED_SCHEMA,
        description: "Additional unresolved items not already saved with a batch (e.g. general data issues).",
      },
      comparisonSummary: obj({
        sameInspector: int('Number of saved items with comparisonWithCurrentAssignment "same" (all inspections, including carried-forward ones).'),
        changedInspector: int('Number of saved items with comparisonWithCurrentAssignment "changed".'),
        newlyAssigned: int('Number of saved items with comparisonWithCurrentAssignment "newly_assigned".'),
        unassigned: int('Number of saved items with comparisonWithCurrentAssignment "currently_unassigned".'),
        notComparable: int('Number of saved items with comparisonWithCurrentAssignment "not_comparable".'),
      }),
    }),
  },
];

// ── Execution ────────────────────────────────────────────────────────────────

export interface P2ToolContext {
  repository: P2Repository;
  runId: string;
  scheduleDate: string;
  /** Aborted when a supervisor stops the run. */
  signal?: AbortSignal;
}

export interface P2ToolResult {
  /** JSON string returned to the agent. */
  output: string;
  /** Short progress note for the run log, when the call changed the draft. */
  logMessage?: string;
}

class ToolInputError extends Error {}

function toolInspection(i: P2Inspection) {
  return {
    inspectionNo: i.inspectionNo,
    sourceRow: `${i.sourceRef.sheet} row ${i.sourceRef.row}`,
    recordId: i.recordId,
    recordType: i.recordType,
    recordTypeAlias: i.recordTypeAlias,
    inspectionTeam: i.inspectionTeam,
    inspectionType: i.inspectionType,
    scheduleDate: i.scheduleDate,
    hasFixedStartTime: i.scheduledStartTimeRaw !== null,
    scheduledStartTime: i.scheduledStartTime,
    scheduledStartTimeRaw: i.scheduledStartTimeRaw,
    scheduleDateRaw: i.scheduleDateRaw,
    inspectionDistrict: i.inspectionDistrict,
    siteAddress: i.siteAddress,
    siteCity: i.siteCity,
    siteZip: i.siteZip,
    parcelNumber: i.parcelNumber,
    normalisationNotes: i.normalisationNotes,
  };
}

interface DraftLookup {
  runDate: string;
  districtOf: (inspectionNo: string) => string | null;
  parcelOf: (inspectionNo: string) => string | null;
  nameOf: (inspectorId: string) => string | null;
}

async function draftLookup(ctx: P2ToolContext): Promise<DraftLookup> {
  const [inspections, inspectors] = await Promise.all([ctx.repository.getInspectionsForDate(ctx.scheduleDate), ctx.repository.getKnownInspectors()]);
  const district = new Map(inspections.map((i) => [i.inspectionNo, i.inspectionDistrict]));
  const name = new Map(inspectors.map((i) => [i.inspectorId, i.inspectorName]));
  const parcel = new Map(inspections.map((i) => [i.inspectionNo, i.parcelNumber]));
  return {
    runDate: ctx.scheduleDate,
    districtOf: (no) => district.get(no) ?? null,
    parcelOf: (no) => parcel.get(no) ?? null,
    nameOf: (id) => name.get(id) ?? null,
  };
}

/** Compact, read-back view of saved assignments. Ordering by the agent's own start times is presentation only. */
function draftView(assignments: P2ProposedAssignment[], lookup: DraftLookup) {
  const byInspector = new Map<string, { key: string; stop: unknown }[]>();
  const notAssigned: { inspectionNo: string; result: string; requiredDiscipline: string }[] = [];
  for (const a of assignments) {
    if ((a.result !== "assigned" && a.result !== "rescheduled_next_available") || !a.proposedInspectorId) {
      notAssigned.push({ inspectionNo: a.inspectionNo, result: a.result, requiredDiscipline: a.requiredDiscipline });
      continue;
    }
    const stops = byInspector.get(a.proposedInspectorId) ?? [];
    const date = a.proposedDate ?? lookup.runDate;
    stops.push({
      key: `${date} ${a.startTime ?? ""}`,
      stop: {
        date,
        result: a.result,
        inspectionNo: a.inspectionNo,
        travelMinutesBefore: a.travelMinutesBefore,
        travelType: a.travelType ?? null,
        startTime: a.startTime,
        endTime: a.endTime,
        requiredDiscipline: a.requiredDiscipline,
        inspectionDistrict: lookup.districtOf(a.inspectionNo),
        parcelNumber: lookup.parcelOf(a.inspectionNo),
      },
    });
    byInspector.set(a.proposedInspectorId, stops);
  }
  const inspectors = [...byInspector.entries()].map(([inspectorId, stops]) => ({
    inspectorId,
    inspectorName: lookup.nameOf(inspectorId),
    stops: stops.sort((x, y) => x.key.localeCompare(y.key)).map((x) => x.stop),
  }));
  return { inspectors, notAssigned };
}

/**
 * The inspections this run schedules: the date's source inspections minus the
 * POC scope exclusions snapshotted on the run when it started. The source
 * records themselves are never changed.
 */
async function scopedInspections(ctx: P2ToolContext, run: P2ScheduleRun | null): Promise<P2Inspection[]> {
  // POC scope exclusions and records that failed the data-quality gate are never offered to the agent.
  const excluded = new Set([...(run?.pocScope?.excludedInspectionNos ?? []), ...(run?.dataQuality?.invalid ?? []).map((i) => i.inspectionNo)]);
  return (await ctx.repository.getInspectionsForDate(ctx.scheduleDate)).filter((i) => !excluded.has(i.inspectionNo));
}

function requireDate(args: Record<string, unknown>, ctx: P2ToolContext): string {
  const date = args.date;
  if (typeof date !== "string") throw new ToolInputError("date is required (YYYY-MM-DD).");
  if (date !== ctx.scheduleDate) {
    throw new ToolInputError(`This run is for ${ctx.scheduleDate}; data for ${date} is not part of it.`);
  }
  return date;
}

function requireRunId(args: Record<string, unknown>, ctx: P2ToolContext): void {
  if (args.runId !== ctx.runId) throw new ToolInputError(`Unknown runId "${String(args.runId)}". This run is ${ctx.runId}.`);
}

/** Parcel and remote / LRI facts from the source inspections, for the travel simulator. */
async function travelFacts(ctx: P2ToolContext): Promise<P2TravelFacts> {
  const byNo = new Map((await ctx.repository.getInspectionsForDate(ctx.scheduleDate)).map((i) => [i.inspectionNo, i]));
  return { parcelOf: (no) => byNo.get(no)?.parcelNumber ?? null, isRemote: (no) => isRemoteInspection(byNo.get(no)) };
}

/** The run's simulator settings: the ones snapshotted when it started, so a saved proposal never changes. */
function travelConfig(run: P2ScheduleRun | null) {
  return run?.assumptions.travelSimulation ?? P2_TRAVEL_SIMULATION;
}

/** Whether the run was started with the POC travel simulator (runs started before it keep their original travel rules). */
function usesTravelSimulation(run: P2ScheduleRun | null): boolean {
  return run?.assumptions.travelSimulation !== undefined;
}

/**
 * One trip through the POC travel simulator — the single path both travel tools
 * use, so a batch returns exactly what single trips would. Parcels come from
 * the source record when the InspectionNo is known; the agent's value is used
 * only otherwise. It never chooses an inspector, order, day or time.
 */
function simulateTrip(raw: unknown, ctx: P2ToolContext, facts: P2TravelFacts, config: ReturnType<typeof travelConfig>) {
  const trip = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const inspectorId = typeof trip.inspectorId === "string" ? trip.inspectorId.trim() : "";
  const toNo = typeof trip.toInspectionNo === "string" ? trip.toInspectionNo.trim() : "";
  if (!inspectorId || !toNo) throw new ToolInputError("inspectorId and toInspectionNo are required.");
  const window = schedulingWindow(ctx.scheduleDate);
  const day = typeof trip.scheduleDate === "string" ? trip.scheduleDate : "";
  if (day !== ctx.scheduleDate && !window.searchDays.includes(day)) {
    throw new ToolInputError(`scheduleDate must be ${ctx.scheduleDate} or a day of the scheduling window (${window.searchDays.join(", ")}).`);
  }
  const fromNo = typeof trip.fromInspectionNo === "string" && trip.fromInspectionNo.trim() ? trip.fromInspectionNo.trim() : null;
  const parcel = (no: string | null, given: unknown) => (no ? (facts.parcelOf(no) ?? (typeof given === "string" ? given : null)) : null);
  const movement = {
    inspectorId,
    scheduleDate: day,
    fromInspectionNo: fromNo,
    toInspectionNo: toNo,
    fromParcelNumber: parcel(fromNo, trip.fromParcelNumber),
    toParcelNumber: parcel(toNo, trip.toParcelNumber),
    toIsRemote: facts.isRemote(toNo),
  };
  return { tripKey: movementKey(movement), inspectorId, scheduleDate: day, fromInspectionNo: fromNo, toInspectionNo: toNo, ...simulateTravel(movement, config) };
}

/** Records the simulator's travel type with each checked stop (never changes the agent's inspector, day, time or minutes). */
function withTravelStamps(assignments: P2ProposedAssignment[], stamps: Map<string, P2TravelStamp>): P2ProposedAssignment[] {
  return assignments.map((a) => {
    const stamp = stamps.get(a.inspectionNo);
    return stamp ? { ...a, ...stamp } : a;
  });
}

function stringList(value: unknown, name: string): string[] | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) {
    throw new ToolInputError(`${name} must be an array of strings or null.`);
  }
  return value as string[];
}

/** Referential checks against the source: the agent must cite real inspections, inspectors, and districts. */
async function checkBatchReferences(batch: P2BatchSubmission, ctx: P2ToolContext, run: P2ScheduleRun | null): Promise<string[]> {
  const errors: string[] = [];
  if (batch.assignments.length === 0 && batch.unresolvedItems.length === 0) errors.push("The batch is empty.");
  if (batch.assignments.length > MAX_BATCH_SIZE) {
    errors.push(`A batch may contain at most ${MAX_BATCH_SIZE} assignments; split it into smaller batches.`);
  }

  const dateInspections = await ctx.repository.getInspectionsForDate(ctx.scheduleDate);
  const inScope = new Set((await scopedInspections(ctx, run)).map((i) => i.inspectionNo));
  const allNos = new Set(dateInspections.map((i) => i.inspectionNo));
  const inspectorIds = new Set((await ctx.repository.getKnownInspectors()).map((i) => i.inspectorId));
  const districts = new Set<string | null>([
    ...(await ctx.repository.getInspectorDistricts()).map((d) => d.district),
    ...dateInspections.map((i) => i.inspectionDistrict),
  ]);
  const absentIds = new Set((run?.absenceEntries ?? []).map((a) => a.inspectorId));
  const window = schedulingWindow(ctx.scheduleDate);
  const seen = new Set<string>();

  const checkRef = (ref: string, at: string) => {
    const colon = ref.indexOf(":");
    const prefix = ref.slice(0, colon);
    const value = ref.slice(colon + 1).trim();
    const unknown =
      (prefix === "INSP" && !allNos.has(value)) ||
      (prefix === "DISC" && !inspectorIds.has(value)) ||
      (prefix === "DISTRICT" && !districts.has(value)) ||
      (prefix === "ABSENT" && !absentIds.has(value));
    if (unknown) errors.push(`${at}: source reference "${ref}" does not match a record in the source data for this run.`);
  };

  batch.assignments.forEach((a, index) => {
    const at = `assignments[${index}] (${a.inspectionNo})`;
    if (seen.has(a.inspectionNo)) errors.push(`${at}: InspectionNo appears more than once in this batch.`);
    seen.add(a.inspectionNo);

    if (!allNos.has(a.inspectionNo)) {
      errors.push(`${at}: no inspection with this InspectionNo is due on ${ctx.scheduleDate}.`);
      return;
    }
    if (!inScope.has(a.inspectionNo)) {
      const dq = run?.dataQuality?.invalid.find((i) => i.inspectionNo === a.inspectionNo);
      errors.push(
        dq
          ? `${at}: this inspection failed the data-quality check (${dq.issues.join("; ")}) and is not part of your scheduling; do not save a decision for it.`
          : `${at}: this inspection is excluded from the POC scheduling scope (capacity exception); do not save a decision for it.`,
      );
      return;
    }
    if (a.proposedInspectorId !== null && !inspectorIds.has(a.proposedInspectorId)) {
      errors.push(`${at}: proposedInspectorId "${a.proposedInspectorId}" is not an INSPECTOR_ID in the inspector sheets.`);
    }
    if (a.originalDate !== ctx.scheduleDate) errors.push(`${at}: originalDate must be the source schedule date ${ctx.scheduleDate}.`);
    if (a.result === "assigned" && a.proposedDate !== ctx.scheduleDate) {
      errors.push(`${at}: an "assigned" item's proposedDate must be the original date ${ctx.scheduleDate}.`);
    }
    if (a.result === "rescheduled_next_available" && (!a.proposedDate || !window.searchDays.includes(a.proposedDate))) {
      errors.push(`${at}: proposedDate ${a.proposedDate ?? "null"} is not in the scheduling window (${window.searchDays.join(", ")}).`);
    }
    for (const ref of a.sourceRefs ?? []) checkRef(ref, at);
  });

  batch.unresolvedItems.forEach((u, index) => {
    if (u.inspectionNo !== null && !inScope.has(u.inspectionNo)) {
      errors.push(`unresolvedItems[${index}]: no in-scope inspection "${u.inspectionNo}" is due on ${ctx.scheduleDate}.`);
    }
  });
  return errors;
}

/**
 * Response checks that depend on the run's recorded inputs. Like every check
 * here they only report; they never change or choose a decision:
 * - a proposed inspector must not be one recorded absent for this run;
 * - in a scoped revision, an inspection outside the scope was carried
 *   forward from the baseline and may be re-saved only with a
 *   specific reason recorded in changeFromPreviousProposal;
 * - in any revision, an item whose result, inspector, or start time differs
 *   from the previous proposal must explain that in changeFromPreviousProposal.
 */
async function checkRevisionRules(batch: P2BatchSubmission, run: P2ScheduleRun, repository: P2Repository): Promise<string[]> {
  const errors: string[] = [];
  const absent = new Set(run.absenceEntries.map((a) => `${a.inspectorId}|${a.date}`));
  const affected = run.revisionScope ? new Set(run.revisionScope.affectedInspectionNos) : null;
  const previous = run.previousRunId ? (await repository.getRun(run.previousRunId))?.proposal ?? null : null;
  const previousByNo = new Map((previous?.assignments ?? []).map((a) => [a.inspectionNo, a]));

  batch.assignments.forEach((a, index) => {
    const at = `assignments[${index}] (${a.inspectionNo})`;
    const explained = (a.changeFromPreviousProposal ?? "").trim() !== "";
    const day = a.proposedDate ?? run.scheduleDate;
    if (a.proposedInspectorId && absent.has(`${a.proposedInspectorId}|${day}`)) {
      errors.push(`${at}: ${a.proposedInspectorId} is recorded absent on ${day} (get_absent_inspectors).`);
    }
    if (affected && !affected.has(a.inspectionNo) && !explained) {
      errors.push(
        `${at}: this inspection is outside this revision's scope and is carried forward unchanged from the baseline. Re-save it only with the specific safety reason in changeFromPreviousProposal.`,
      );
    }
    const before = previousByNo.get(a.inspectionNo);
    const beforeDay = before ? (before.proposedDate ?? run.scheduleDate) : null;
    if (
      before &&
      !explained &&
      (before.result !== a.result || before.proposedInspectorId !== a.proposedInspectorId || before.startTime !== a.startTime || beforeDay !== day)
    ) {
      errors.push(`${at}: differs from the previous proposal (${before.proposedInspectorId ?? before.result} at ${before.startTime ?? "-"}); explain the change in changeFromPreviousProposal.`);
    }
  });
  return errors;
}

/** Tools that read the whole date are not needed in a scoped revision, which works from get_revision_scope. */
const SCOPED_REVISION_BROAD_TOOLS: Record<string, string> = {
  get_inspections_for_date: "get_revision_scope (affected inspections only) or get_inspections_by_id",
  get_inspector_disciplines: "find_qualified_inspectors or get_inspector_profiles",
  get_schedule_draft: "get_inspector_schedules (for your candidates only)",
  get_previous_proposal: "get_revision_scope (baseline decisions of the affected inspections)",
};

function applyBatch(run: P2ScheduleRun, batch: P2BatchSubmission, replaced: string[]): P2ScheduleRun {
  const incoming = new Set(batch.assignments.map((a) => a.inspectionNo));
  // A replaced decision's old unresolved items belong to that decision and go with it.
  const keptUnresolved = run.draftUnresolvedItems.filter((u) => u.inspectionNo === null || !incoming.has(u.inspectionNo));
  return {
    ...run,
    draftAssignments: [...run.draftAssignments.filter((a) => !incoming.has(a.inspectionNo)), ...batch.assignments],
    draftUnresolvedItems: [...keptUnresolved, ...batch.unresolvedItems],
    batches: [
      ...run.batches,
      {
        batchNo: run.batches.length + 1,
        savedAt: new Date().toISOString(),
        inspectionNos: batch.assignments.map((a) => a.inspectionNo),
        replacedInspectionNos: replaced,
      },
    ],
  };
}

function dedupeUnresolved(items: P2UnresolvedItem[]): P2UnresolvedItem[] {
  const seen = new Set<string>();
  return items.filter((u) => {
    const key = JSON.stringify([u.inspectionNo, u.issue, u.requiredClientInput]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function execute(name: string, args: Record<string, unknown>, ctx: P2ToolContext): Promise<P2ToolResult> {
  const { repository } = ctx;
  const json = (value: unknown, logMessage?: string): P2ToolResult => ({ output: JSON.stringify(value), logMessage });

  const current = await repository.getRun(ctx.runId);
  // A stopped run processes nothing further: no reads for the agent and no saves.
  if (ctx.signal?.aborted || current?.state === "cancelled" || current?.cancelRequestedAt) {
    throw new ToolInputError("This run was stopped by the supervisor. Do not continue.");
  }
  const scope = current?.revisionScope ?? null;
  if (scope) {
    const instead = SCOPED_REVISION_BROAD_TOOLS[name];
    if (instead) throw new ToolInputError(`${name} is not used in a scoped revision; use ${instead}.`);
    if (name === "get_current_assignment_baseline") {
      const nos = Array.isArray(args.inspectionNos) ? (args.inspectionNos as unknown[]) : null;
      if (!nos || nos.some((no) => !scope.affectedInspectionNos.includes(String(no)))) {
        throw new ToolInputError("In a scoped revision, request baseline rows only for affected inspectionNos.");
      }
    }
  }

  switch (name) {
    case "get_absence_recovery_context": {
      requireRunId(args, ctx);
      if (!current || !scope) throw new ToolInputError("This run is not a scoped revision.");
      const baseline = (await repository.getRun(scope.baselineRunId))?.proposal;
      if (!baseline) throw new ToolInputError("The baseline proposal could not be found.");
      const window = schedulingWindow(ctx.scheduleDate);
      const [dateInspections, disciplines, districts, known] = await Promise.all([
        repository.getInspectionsForDate(ctx.scheduleDate),
        repository.getInspectorDisciplines(),
        repository.getInspectorDistricts(),
        repository.getKnownInspectors(),
      ]);
      const byNo = new Map(dateInspections.map((i) => [i.inspectionNo, i]));
      const baselineByNo = new Map(baseline.assignments.map((a) => [a.inspectionNo, a]));
      const redecided = new Set(current.draftAssignments.filter((a) => scope.affectedInspectionNos.includes(a.inspectionNo)).map((a) => a.inspectionNo));
      const affected = scope.affectedInspectionNos.map((no) => {
        const i = byNo.get(no);
        const b = baselineByNo.get(no);
        return {
          ...(i ? toolInspection(i) : { inspectionNo: no }),
          currentAccelaInspectorName: i?.currentInspectorName ?? null,
          baselineDecision: b
            ? {
                result: b.result,
                requiredDiscipline: b.requiredDiscipline,
                proposedInspectorId: b.proposedInspectorId,
                proposedDate: b.proposedDate ?? ctx.scheduleDate,
                startTime: b.startTime,
                endTime: b.endTime,
                travelMinutesBefore: b.travelMinutesBefore,
                comparisonWithCurrentAssignment: b.comparisonWithCurrentAssignment,
              }
            : null,
        };
      });
      const affectedDistricts = [...new Set(affected.map((a) => ("inspectionDistrict" in a ? a.inspectionDistrict : null)).filter((d): d is string => !!d))];
      const days = new Set([ctx.scheduleDate, ...window.searchDays]);
      const bookingsOf = (id: string) =>
        current.draftAssignments
          .filter((a) => (a.result === "assigned" || a.result === "rescheduled_next_available") && a.proposedInspectorId === id && days.has(a.proposedDate ?? ctx.scheduleDate))
          .map((a) => ({
            date: a.proposedDate ?? ctx.scheduleDate,
            inspectionNo: a.inspectionNo,
            inspectionDistrict: byNo.get(a.inspectionNo)?.inspectionDistrict ?? null,
            parcelNumber: byNo.get(a.inspectionNo)?.parcelNumber ?? null,
            travelType: a.travelType ?? null,
            travelMinutesBefore: a.travelMinutesBefore,
            startTime: a.startTime,
            endTime: a.endTime,
          }))
          .sort((x, y) => `${x.date} ${x.startTime}`.localeCompare(`${y.date} ${y.startTime}`));
      // The disciplines the reopened inspections were decided under (the agent's own baseline decisions) are the lookup keys.
      const disciplineKeys = [...new Set(affected.map((a) => a.baselineDecision?.requiredDiscipline).filter((d): d is string => !!d && d !== "unresolved"))];
      const candidatesByDiscipline = disciplineKeys.map((discipline) => ({
        discipline,
        inspectors: [...new Set(disciplines.filter((d) => d.discipline === discipline).map((d) => d.inspectorId))].map((id) => ({
          inspectorId: id,
          inspectorName: known.find((k) => k.inspectorId === id)?.inspectorName ?? null,
          coversDistricts: affectedDistricts.filter((dist) => districts.some((r) => r.inspectorId === id && r.district === dist)),
          absentDates: current.absenceEntries.filter((a) => a.inspectorId === id).map((a) => a.date),
          bookings: bookingsOf(id),
        })),
      }));
      const affectedComparison = Object.fromEntries(
        ["same", "changed", "newly_assigned", "currently_unassigned", "not_comparable"].map((v) => [
          v,
          affected.filter((a) => a.baselineDecision?.comparisonWithCurrentAssignment === v).length,
        ]),
      );
      return json({
        runId: current.runId,
        scheduleDate: ctx.scheduleDate,
        scopeKind: scope.kind,
        baselineRunId: scope.baselineRunId,
        assumptions: current.assumptions,
        schedulingWindow: { originalDate: ctx.scheduleDate, searchBusinessDays: window.searchDays },
        absences: current.absenceEntries.map((a) => ({ inspectorId: a.inspectorId, inspectorName: a.inspectorName, date: a.date })),
        affectedInspections: affected,
        remainingAffectedInspectionNos: scope.affectedInspectionNos.filter((no) => !redecided.has(no)),
        candidatesByDiscipline,
        travelSimulation: travelConfig(current),
        baselineComparisonSummary: baseline.comparisonSummary,
        baselineComparisonOfAffectedItems: affectedComparison,
        baselineInspectorSummaryForAbsent: baseline.inspectorSummary.filter((s) => scope.absentInspectorIds.includes(s.inspectorId)),
        carriedForwardUnchanged: current.totalInspections - scope.affectedInspectionNos.length,
      });
    }

    case "get_revision_scope": {
      requireRunId(args, ctx);
      if (!current || !scope) throw new ToolInputError("This run is not a scoped revision.");
      const baseline = (await repository.getRun(scope.baselineRunId))?.proposal;
      if (!baseline) throw new ToolInputError("The baseline proposal could not be found.");
      const inspections = new Map((await repository.getInspectionsForDate(ctx.scheduleDate)).map((i) => [i.inspectionNo, i]));
      const baselineByNo = new Map(baseline.assignments.map((a) => [a.inspectionNo, a]));
      const redecided = new Set(current.draftAssignments.map((a) => a.inspectionNo));
      return json({
        mode: current.mode,
        scopeKind: scope.kind,
        scopeDescription:
          scope.kind === "absence"
            ? "Inspections the approved baseline assigned to an inspector now marked absent."
            : scope.kind === "targeted_review"
              ? "Inspections a supervisor listed for re-decision (targeted review)."
              : "Inspections the baseline proposal left unassigned, reopened for review.",
        baselineRunId: scope.baselineRunId,
        baselineApprovedAt: scope.baselineApprovedAt,
        absentInspectors: current.absenceEntries.map((a) => ({ inspectorId: a.inspectorId, inspectorName: a.inspectorName, note: a.note })),
        carriedForwardUnchanged: current.totalInspections - scope.affectedInspectionNos.length,
        affectedInspections: scope.affectedInspectionNos.map((no) => {
          const i = inspections.get(no);
          const b = baselineByNo.get(no);
          return {
            ...(i ? toolInspection(i) : { inspectionNo: no }),
            baselineDecision: b
              ? {
                  result: b.result,
                  requiredDiscipline: b.requiredDiscipline,
                  proposedInspectorId: b.proposedInspectorId,
                  travelMinutesBefore: b.travelMinutesBefore,
                  startTime: b.startTime,
                  endTime: b.endTime,
                  comparisonWithCurrentAssignment: b.comparisonWithCurrentAssignment,
                  reasonCode: b.reasonCode ?? null,
                  sourceRefs: b.sourceRefs ?? b.evidence ?? [],
                }
              : null,
          };
        }),
        remainingAffectedInspectionNos: scope.affectedInspectionNos.filter((no) => !redecided.has(no)),
        baselineComparisonSummary: baseline.comparisonSummary,
        baselineInspectorSummaryForAbsent: baseline.inspectorSummary.filter((s) => scope.absentInspectorIds.includes(s.inspectorId)),
      });
    }

    case "find_qualified_inspectors": {
      if (typeof args.discipline !== "string" || !args.discipline.trim()) throw new ToolInputError("discipline is required.");
      const district = typeof args.district === "string" && args.district.trim() ? args.district.trim() : null;
      const absences = current?.absenceEntries ?? [];
      const districts = await repository.getInspectorDistricts();
      const byId = new Map<string, { inspectorId: string; inspectorName: string | null; disciplineRow: number }>();
      for (const d of await repository.getInspectorDisciplines()) {
        if (d.discipline === args.discipline && !byId.has(d.inspectorId)) {
          byId.set(d.inspectorId, { inspectorId: d.inspectorId, inspectorName: d.inspectorName, disciplineRow: d.sourceRef.row });
        }
      }
      return json({
        discipline: args.discipline,
        district,
        inspectors: [...byId.values()].map((e) => {
          const row = district ? districts.find((r) => r.inspectorId === e.inspectorId && r.district === district) : undefined;
          return {
            ...e,
            coversDistrict: district ? row !== undefined : null,
            districtRow: row?.sourceRef.row ?? null,
            recordedAbsentDates: absences.filter((a) => a.inspectorId === e.inspectorId).map((a) => a.date),
          };
        }),
        note: byId.size === 0 ? "No Inspector-Discipline row has exactly this discipline." : undefined,
      });
    }

    case "get_inspector_schedules": {
      requireRunId(args, ctx);
      const ids = stringList(args.inspectorIds, "inspectorIds");
      if (!ids || ids.length === 0 || ids.length > MAX_SCHEDULE_IDS) {
        throw new ToolInputError(`inspectorIds must list 1–${MAX_SCHEDULE_IDS} inspectors.`);
      }
      const window = schedulingWindow(ctx.scheduleDate);
      const day = typeof args.date === "string" && args.date ? args.date : ctx.scheduleDate;
      if (day !== ctx.scheduleDate && !window.searchDays.includes(day)) {
        throw new ToolInputError(`date must be ${ctx.scheduleDate} or a day of the scheduling window (${window.searchDays.join(", ")}).`);
      }
      const view = draftView(
        (current?.draftAssignments ?? []).filter(
          (a) => a.proposedInspectorId && ids.includes(a.proposedInspectorId) && (a.proposedDate ?? ctx.scheduleDate) === day,
        ),
        await draftLookup(ctx),
      );
      const absentThatDay = new Set((current?.absenceEntries ?? []).filter((a) => a.date === day).map((a) => a.inspectorId));
      return json({
        date: day,
        inspectors: ids.map((id) => ({
          ...(view.inspectors.find((v) => v.inspectorId === id) ?? { inspectorId: id, inspectorName: null, stops: [] }),
          recordedAbsent: absentThatDay.has(id),
        })),
      });
    }

    case "get_poc_travel_times": {
      const trips = args.trips;
      if (!Array.isArray(trips) || trips.length === 0 || trips.length > MAX_TRAVEL_TRIPS) {
        throw new ToolInputError(`trips must list 1–${MAX_TRAVEL_TRIPS} trips; split a larger request into several calls.`);
      }
      const facts = await travelFacts(ctx);
      const config = travelConfig(current);
      return json({
        trips: trips.map((trip) => {
          try {
            return simulateTrip(trip, ctx, facts, config);
          } catch (err) {
            if (!(err instanceof ToolInputError)) throw err;
            return { error: err.message };
          }
        }),
        note: "POC simulation only — not live routing, GPS, maps, road distance or traffic.",
      });
    }

    // Single-trip compatibility path (not offered to the agent; get_poc_travel_times is the normal path).
    case "get_poc_travel_time":
      return json({ ...simulateTrip(args, ctx, await travelFacts(ctx), travelConfig(current)), note: "POC simulation only — not live routing, GPS, maps, road distance or traffic." });

    case "get_inspector_daily_schedule": {
      const inspectorId = typeof args.inspectorId === "string" ? args.inspectorId.trim() : "";
      if (!inspectorId) throw new ToolInputError("inspectorId is required.");
      const window = schedulingWindow(ctx.scheduleDate);
      const day = typeof args.date === "string" ? args.date : "";
      if (day !== ctx.scheduleDate && !window.searchDays.includes(day)) {
        throw new ToolInputError(`date must be ${ctx.scheduleDate} or a day of the scheduling window (${window.searchDays.join(", ")}).`);
      }
      const lookup = await draftLookup(ctx);
      const view = draftView(
        (current?.draftAssignments ?? []).filter((a) => a.proposedInspectorId === inspectorId && (a.proposedDate ?? ctx.scheduleDate) === day),
        lookup,
      );
      return json({
        inspectorId,
        inspectorName: lookup.nameOf(inspectorId),
        date: day,
        recordedAbsent: (current?.absenceEntries ?? []).some((a) => a.inspectorId === inspectorId && a.date === day),
        // A completed inspection's location takes priority over a planned stop as the next travel origin; this POC has no completion data yet.
        completedStops: [],
        completedStopsNote: "No completed-inspection data exists in this POC; travel origins come from the saved schedule below.",
        stops: view.inspectors[0]?.stops ?? [],
      });
    }

    case "get_scheduling_window": {
      requireRunId(args, ctx);
      const window = schedulingWindow(ctx.scheduleDate);
      return json({
        originalDate: window.originalDate,
        searchBusinessDays: window.searchDays,
        rules: "Monday–Friday working days; Saturday and Sunday excluded; no holiday calendar in this POC. Later-day slots are POC proposed availability pending supervisor approval.",
      });
    }

    case "get_poc_assumptions":
      return json({ assumptions: (await repository.getRun(ctx.runId))?.assumptions ?? null });

    case "get_assignment_logic_reference": {
      const ref = await repository.getAssignmentLogicReference();
      if (!ref?.available) throw new ToolInputError("The assignment logic reference file has not been imported.");
      return json({ fileName: ref.fileName, note: "Reference extract of the current Accela script. Not executed.", content: ref.content });
    }

    case "get_inspections_for_date": {
      const date = requireDate(args, ctx);
      const offset = Number(args.offset);
      const limit = Number(args.limit);
      if (!Number.isInteger(offset) || offset < 0) throw new ToolInputError("offset must be a whole number ≥ 0.");
      if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE) {
        throw new ToolInputError(`limit must be between 1 and ${MAX_PAGE_SIZE}.`);
      }
      const all = await scopedInspections({ ...ctx, scheduleDate: date }, current);
      const page = all.slice(offset, offset + limit);
      return json({ date, total: all.length, offset, returned: page.length, inspections: page.map(toolInspection) });
    }

    case "get_inspections_by_id": {
      const nos = stringList(args.inspectionNos, "inspectionNos");
      if (!nos || nos.length === 0 || nos.length > MAX_LOOKUP_IDS) throw new ToolInputError(`inspectionNos must list 1–${MAX_LOOKUP_IDS} InspectionNos.`);
      // In a scoped revision only the reopened inspections are readable.
      const readable = scope ? new Set(scope.affectedInspectionNos) : null;
      const byNo = new Map(
        (await scopedInspections(ctx, current)).filter((i) => !readable || readable.has(i.inspectionNo)).map((i) => [i.inspectionNo, i]),
      );
      return json({
        inspections: nos.filter((no) => byNo.has(no)).map((no) => toolInspection(byNo.get(no)!)),
        notInThisRun: nos.filter((no) => !byNo.has(no)),
      });
    }

    case "get_inspector_profiles": {
      const ids = stringList(args.inspectorIds, "inspectorIds");
      if (!ids || ids.length === 0 || ids.length > MAX_LOOKUP_IDS) throw new ToolInputError(`inspectorIds must list 1–${MAX_LOOKUP_IDS} INSPECTOR_IDs.`);
      const [disciplines, districts] = await Promise.all([repository.getInspectorDisciplines(), repository.getInspectorDistricts()]);
      return json({
        inspectors: ids.map((id) => ({
          inspectorId: id,
          disciplines: disciplines.filter((d) => d.inspectorId === id).map((d) => ({ discipline: d.discipline, sourceRow: d.sourceRef.row })),
          districts: districts.filter((d) => d.inspectorId === id).map((d) => ({ district: d.district, sourceRow: d.sourceRef.row })),
        })),
        sheets: ["Inspector-Discipline", "Inspector-District"],
      });
    }

    case "get_discipline_names": {
      const names = [...new Set((await repository.getInspectorDisciplines()).map((d) => d.discipline).filter((d): d is string => !!d))].sort();
      return json({ disciplines: names, sheet: "Inspector-Discipline" });
    }

    case "get_inspector_disciplines": {
      // Always filtered: the agent names the discipline and/or inspectors it needs; the whole sheet is never returned.
      const discipline = typeof args.discipline === "string" && args.discipline.trim() ? args.discipline.trim() : null;
      const ids = stringList(args.inspectorIds, "inspectorIds");
      if (!discipline && (!ids || ids.length === 0)) {
        throw new ToolInputError("Give a discipline, inspectorIds, or both; the whole Inspector-Discipline sheet is never returned. Use get_discipline_names for exact discipline names.");
      }
      if (ids && ids.length > MAX_LOOKUP_IDS) throw new ToolInputError(`inspectorIds must list at most ${MAX_LOOKUP_IDS} INSPECTOR_IDs.`);
      const cursor = args.cursor === null || args.cursor === undefined ? 0 : Number(args.cursor);
      if (!Number.isInteger(cursor) || cursor < 0) throw new ToolInputError("cursor must be null or a nextCursor value.");
      const wanted = ids && ids.length > 0 ? new Set(ids) : null;
      const matches = (await repository.getInspectorDisciplines()).filter(
        (d) => (!discipline || d.discipline === discipline) && (!wanted || wanted.has(d.inspectorId)),
      );
      const page = matches.slice(cursor, cursor + MAX_DISCIPLINE_ROWS);
      const next = cursor + page.length;
      return json({
        filter: { discipline, inspectorIds: ids && ids.length > 0 ? ids : null },
        rows: page.map((d) => ({ inspectorId: d.inspectorId, inspectorName: d.inspectorName, discipline: d.discipline, sourceRow: d.sourceRef.row })),
        totalMatches: matches.length,
        nextCursor: next < matches.length ? next : null,
        sheet: "Inspector-Discipline",
        note: matches.length === 0 ? "No Inspector-Discipline row matches this filter." : undefined,
      });
    }

    case "get_inspector_districts": {
      // Always ID-filtered: the whole sheet (thousands of rows) would exceed a model deployment's per-minute token quota in one request.
      const ids = stringList(args.inspectorIds, "inspectorIds");
      if (!ids || ids.length === 0 || ids.length > MAX_LOOKUP_IDS) throw new ToolInputError(`inspectorIds must list 1–${MAX_LOOKUP_IDS} INSPECTOR_IDs you are considering.`);
      const grouped = new Map<string, { inspectorName: string | null; districts: { district: string | null; sourceRow: number }[] }>();
      for (const d of await repository.getInspectorDistricts()) {
        if (ids && !ids.includes(d.inspectorId)) continue;
        const entry = grouped.get(d.inspectorId) ?? { inspectorName: d.inspectorName, districts: [] };
        entry.districts.push({ district: d.district, sourceRow: d.sourceRef.row });
        grouped.set(d.inspectorId, entry);
      }
      return json({
        sheet: "Inspector-District",
        inspectors: [...grouped.entries()].map(([inspectorId, e]) => ({ inspectorId, ...e })),
        requestedIdsWithNoDistrictRows: ids ? ids.filter((id) => !grouped.has(id)) : [],
      });
    }

    case "get_absent_inspectors": {
      // The original date or any day of the next-available window (absences apply per day).
      if (typeof args.date !== "string" || (args.date !== ctx.scheduleDate && !schedulingWindow(ctx.scheduleDate).searchDays.includes(args.date))) {
        throw new ToolInputError(`date must be ${ctx.scheduleDate} or a day of the scheduling window (${schedulingWindow(ctx.scheduleDate).searchDays.join(", ")}).`);
      }
      const run = await repository.getRun(ctx.runId);
      return json({
        note: "Entries cover the original date and the scheduling window; each applies only on its own date.",
        absentInspectors: (run?.absenceEntries ?? []).map((a) => ({
          inspectorId: a.inspectorId,
          inspectorName: a.inspectorName,
          date: a.date,
          note: a.note,
          recordedAt: a.createdAt,
        })),
      });
    }

    case "get_current_assignment_baseline": {
      const date = requireDate(args, ctx);
      const nos = stringList(args.inspectionNos, "inspectionNos");
      const rows = (await scopedInspections({ ...ctx, scheduleDate: date }, current))
        .filter((i) => !nos || nos.includes(i.inspectionNo))
        .map((i) => ({
          inspectionNo: i.inspectionNo,
          currentInspectorName: i.currentInspectorName,
          sourceRow: `${i.sourceRef.sheet} row ${i.sourceRef.row}`,
        }));
      return json({ note: "Comparison baseline only. The workbook records the current inspector by name, not ID.", rows });
    }

    case "get_previous_proposal": {
      const date = requireDate(args, ctx);
      const previous = await repository.getLatestCompletedRun(date, ctx.runId);
      if (!previous?.proposal) return json({ previousProposal: null });
      return json({
        previousProposal: {
          runId: previous.runId,
          createdAt: previous.createdAt,
          status: previous.proposal.status,
          absenceInputs: previous.proposal.absenceInputs,
          ...draftView(previous.proposal.assignments, await draftLookup(ctx)),
          unresolvedItems: previous.proposal.unresolvedItems,
        },
      });
    }

    case "get_schedule_draft": {
      requireRunId(args, ctx);
      const run = await repository.getRun(ctx.runId);
      if (!run) throw new ToolInputError("Run not found.");
      const saved = new Set(run.draftAssignments.map((a) => a.inspectionNo));
      const remaining = (await scopedInspections(ctx, run)).map((i) => i.inspectionNo).filter((no) => !saved.has(no));
      return json({
        runId: run.runId,
        savedCount: saved.size,
        totalInspections: run.totalInspections,
        ...draftView(run.draftAssignments, await draftLookup(ctx)),
        unresolvedItems: run.draftUnresolvedItems,
        remainingInspectionNos: remaining,
      });
    }

    case "save_schedule_proposal_batch": {
      const parsed = validateBatchSubmission(args);
      if (!parsed.ok) return json({ saved: false, errors: parsed.errors });
      requireRunId(args, ctx);
      const refErrors = await checkBatchReferences(parsed.value, ctx, current);
      if (refErrors.length) return json({ saved: false, errors: refErrors });
      if (!current) throw new ToolInputError("Run not found.");
      const revisionErrors = await checkRevisionRules(parsed.value, current, repository);
      if (revisionErrors.length) return json({ saved: false, errors: revisionErrors });
      // Same-district guardrail (report only): a booked inspector must cover the inspection's non-blank district.
      const incomingNos = new Set(parsed.value.assignments.map((a) => a.inspectionNo));
      const districtByNo = new Map((await ctx.repository.getInspectionsForDate(ctx.scheduleDate)).map((i) => [i.inspectionNo, i.inspectionDistrict]));
      const coverage = new Set((await ctx.repository.getInspectorDistricts()).map((d) => `${d.inspectorId}|${(d.district ?? "").trim()}`));
      const districtErrors = findOutOfDistrictAssignments(parsed.value.assignments, incomingNos, (no) => districtByNo.get(no) ?? null, (id, district) => coverage.has(`${id}|${district}`));
      if (districtErrors.length) return json({ saved: false, errors: districtErrors });
      // Fixed source time guardrail (report only): a fixed-time inspection is booked only at its exact source time.
      const fixedByNo = new Map((await ctx.repository.getInspectionsForDate(ctx.scheduleDate)).map((i) => [i.inspectionNo, i.scheduledStartTime]));
      const fixedErrors = findChangedFixedTimes(parsed.value.assignments, incomingNos, (no) => fixedByNo.get(no) ?? null);
      if (fixedErrors.length) return json({ saved: false, errors: fixedErrors });
      // Overlap guardrail: this batch's assigned items against each other and against the decisions already saved in this run
      // (an InspectionNo re-saved here replaces its earlier decision, so the earlier one is not counted).
      const incoming = new Set(parsed.value.assignments.map((a) => a.inspectionNo));
      const overlaps = findOverlaps(
        [...current.draftAssignments.filter((a) => !incoming.has(a.inspectionNo)), ...parsed.value.assignments],
        incoming,
        ctx.scheduleDate,
      );
      if (overlaps.length) return json({ saved: false, errors: overlaps });
      // Travel guardrail (report only): each saved stop's travel, and the next stop's, equals the POC travel simulator's value.
      const travel = usesTravelSimulation(current)
        ? checkSimulatedTravel(
            [...current.draftAssignments.filter((a) => !incoming.has(a.inspectionNo)), ...parsed.value.assignments],
            await travelFacts(ctx),
            (m) => simulateTravel(m, travelConfig(current)),
            incoming,
            ctx.scheduleDate,
          )
        : { errors: [], stamps: new Map<string, P2TravelStamp>() };
      if (travel.errors.length) return json({ saved: false, errors: travel.errors });
      // Evidence guardrail (report only): a move to a later day must show the inspector's pre-fixed-time window was checked.
      const fixedStart = new Map((await ctx.repository.getInspectionsForDate(ctx.scheduleDate)).map((i) => [i.inspectionNo, i.scheduledStartTime]));
      const windowErrors = findMissingPreFixedWindowEvidence(
        [...current.draftAssignments.filter((a) => !incoming.has(a.inspectionNo)), ...parsed.value.assignments],
        incoming,
        ctx.scheduleDate,
        (no) => fixedStart.get(no) ?? null,
      );
      if (windowErrors.length) return json({ saved: false, errors: windowErrors });
      // Original-time guardrail (report only): a revision's later-day move keeps the inspection's original appointment time.
      const sourceByNo = new Map((await ctx.repository.getInspectionsForDate(ctx.scheduleDate)).map((i) => [i.inspectionNo, i]));
      const baselineRun = current.revisionScope ? await repository.getRun(current.revisionScope.baselineRunId) : null;
      const originalBooking = new Map(
        (baselineRun?.proposal?.assignments ?? [])
          .filter((b) => b.result === "assigned" && (b.proposedDate ?? ctx.scheduleDate) === ctx.scheduleDate && b.startTime && b.endTime)
          .map((b) => [b.inspectionNo, { start: b.startTime!, end: b.endTime! }]),
      );
      const timeErrors = findChangedOriginalTimes(
        parsed.value.assignments,
        incoming,
        (no) => originalBooking.get(no) ?? null,
        (no) => {
          const s = sourceByNo.get(no);
          return !!s && s.scheduledStartTime === null && s.scheduledStartTimeRaw !== null;
        },
      );
      if (timeErrors.length) return json({ saved: false, errors: timeErrors });

      let replaced: string[] = [];
      const updated = await repository.updateRun(ctx.runId, (run) => {
        const existing = new Set(run.draftAssignments.map((a) => a.inspectionNo));
        replaced = parsed.value.assignments.map((a) => a.inspectionNo).filter((no) => existing.has(no));
        const saved = applyBatch(run, parsed.value, replaced);
        // Save the travel type and settings version with each trip, so review, export and recovery reuse it.
        return { ...saved, draftAssignments: withTravelStamps(saved.draftAssignments, travel.stamps) };
      });
      const savedCount = new Set(updated.draftAssignments.map((a) => a.inspectionNo)).size;
      return json(
        { saved: true, savedInThisBatch: parsed.value.assignments.length, replaced, savedCount, totalInspections: updated.totalInspections },
        `Batch ${updated.batches.length}: agent saved ${parsed.value.assignments.length} decision(s)` +
          (replaced.length ? `, revising ${replaced.length} earlier one(s)` : "") +
          ` — ${savedCount} of ${updated.totalInspections} inspections decided.`,
      );
    }

    case "save_schedule_proposal": {
      const parsed = validateFinalSubmission(args);
      if (!parsed.ok) return json({ saved: false, errors: parsed.errors });
      requireRunId(args, ctx);
      const run = await repository.getRun(ctx.runId);
      if (!run) throw new ToolInputError("Run not found.");
      const saved = new Set(run.draftAssignments.map((a) => a.inspectionNo));
      const missing = (await scopedInspections(ctx, run)).map((i) => i.inspectionNo).filter((no) => !saved.has(no));
      if (missing.length) {
        return json({
          saved: false,
          errors: [`${missing.length} inspection(s) have no saved decision yet. Save them with save_schedule_proposal_batch first.`],
          missingInspectionNos: missing,
        });
      }
      const f = parsed.value;
      const overlaps = findOverlaps(run.draftAssignments, undefined, ctx.scheduleDate);
      if (overlaps.length) return json({ saved: false, errors: overlaps });
      const travelIssues = usesTravelSimulation(run)
        ? checkSimulatedTravel(run.draftAssignments, await travelFacts(ctx), (m) => simulateTravel(m, travelConfig(run)), undefined, ctx.scheduleDate).errors
        : [];
      if (travelIssues.length) return json({ saved: false, errors: travelIssues });
      const summaryErrors = checkComparisonSummary(run.draftAssignments, f.comparisonSummary);
      if (summaryErrors.length) return json({ saved: false, errors: summaryErrors });

      // Scoped revision: the agent's entries replace the baseline's for the inspectors it names; the rest carry forward.
      let inspectorSummary = f.inspectorSummary;
      if (scope) {
        const baselineSummary = (await repository.getRun(scope.baselineRunId))?.proposal?.inspectorSummary ?? [];
        const given = new Map(f.inspectorSummary.map((s) => [s.inspectorId, s]));
        inspectorSummary = [
          ...baselineSummary.map((s) => given.get(s.inspectorId) ?? s),
          ...f.inspectorSummary.filter((s) => !baselineSummary.some((b) => b.inspectorId === s.inspectorId)),
        ];
      }
      await repository.updateRun(ctx.runId, (r) => ({
        ...r,
        proposal: {
          runId: r.runId,
          scheduleDate: r.scheduleDate,
          status: f.status,
          assumptionsUsed: f.assumptionsUsed,
          absenceInputs: f.absenceInputs,
          assignments: r.draftAssignments,
          inspectorSummary,
          unresolvedItems: dedupeUnresolved([...r.draftUnresolvedItems, ...f.unresolvedItems]),
          comparisonSummary: f.comparisonSummary,
        },
      }));
      return json({ saved: true, status: f.status }, `Agent finalised the proposal (status: ${f.status}).`);
    }

    default:
      throw new ToolInputError(`Unknown tool "${name}".`);
  }
}

/** Runs one tool call. Never throws: failures are returned to the agent as `{ "error": ... }`. */
export async function executeP2Tool(name: string, rawArguments: string, ctx: P2ToolContext): Promise<P2ToolResult> {
  let args: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawArguments || "{}");
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not an object");
    args = parsed as Record<string, unknown>;
  } catch {
    return { output: JSON.stringify({ error: "Tool arguments were not a valid JSON object." }) };
  }
  try {
    return await execute(name, args, ctx);
  } catch (err) {
    const message = err instanceof ToolInputError ? err.message : `Tool failed: ${err instanceof Error ? err.message : String(err)}`;
    return { output: JSON.stringify({ error: message }) };
  }
}
