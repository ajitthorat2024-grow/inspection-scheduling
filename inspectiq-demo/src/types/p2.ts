/**
 * P2 Foundry Inspection Scheduling Agent — source-derived collection types.
 *
 * Deliberately NOT re-exported from src/types/index.ts: P2 is isolated from
 * the synthetic InspectIQ demo, and nothing here should be mixed with its
 * Inspection/Inspector types.
 *
 * Every record keeps a `sourceRef` back to the workbook sheet and row so the
 * agent can cite evidence. Normalisation only converts formats (Excel serial
 * dates/times, "NULL" → null, trimming) and always keeps the raw value next
 * to the normalised one — it never interprets business meaning.
 */

export interface P2SourceRef {
  sheet: string;
  /** 1-based Excel row number, header row = 1. */
  row: number;
}

export interface P2Inspection {
  /** InspectionNo — unique in the source sheet. */
  id: string;
  sourceRef: P2SourceRef;
  servProvCode: string | null;
  recordId: string | null;
  recordType: string | null;
  recordTypeAlias: string | null;
  inspectionTeam: string | null;
  inspectionNo: string;
  inspectionType: string | null;
  /** YYYY-MM-DD, date part of the ScheduleDate cell. */
  scheduleDate: string | null;
  scheduleDateRaw: string | null;
  /** HH:MM (24h) only when the raw value is an unambiguous time; otherwise null. */
  scheduledStartTime: string | null;
  scheduledStartTimeRaw: string | null;
  /** Current Accela assignment — comparison baseline only. */
  currentInspectorName: string | null;
  siteAddress: string | null;
  siteCity: string | null;
  siteState: string | null;
  siteZip: string | null;
  parcelNumber: string | null;
  inspectionDistrict: string | null;
  /** Factual notes about how raw values were converted, e.g. a dropped time component. */
  normalisationNotes: string[];
}

export interface P2InspectorDiscipline {
  inspectorId: string;
  inspectorName: string | null;
  discipline: string | null;
  sourceRef: P2SourceRef;
}

export interface P2InspectorDistrict {
  inspectorId: string;
  inspectorName: string | null;
  district: string | null;
  sourceRef: P2SourceRef;
}

export interface P2AssignmentLogicReference {
  available: boolean;
  fileName: string;
  /** Stored as text for the agent to read. Never executed or imported. */
  content: string | null;
  sha256: string | null;
  importedAt: string;
}

/** How a saved trip's travel minutes were produced. */
export type P2TravelType = "remote_lri" | "same_parcel" | "simulated";

/**
 * POC travel-time simulation settings, visible to the supervisor with the
 * other assumptions. A simulation only: no routing, maps, or traffic.
 */
export interface P2TravelSimulationConfig {
  /** Stored on every saved trip, so a later change of settings never alters a saved proposal. */
  version: string;
  remoteLriMinutes: number;
  /** Same inspector, same day, consecutive physical inspections at the same non-empty ParcelNumber. */
  sameParcelConsecutiveMinutes: number;
  minPhysicalMinutes: number;
  maxPhysicalMinutes: number;
  /** Physical travel is drawn from a normal distribution with this mean, truncated to min–max. */
  meanMinutes: number;
  standardDeviationMinutes: number;
}

export interface P2PocAssumptions {
  shiftStart: string;
  shiftEnd: string;
  defaultInspectionDurationMinutes: number;
  defaultTravelMinutes: number;
  remoteInspectionsDoNotNeedTravel: boolean;
  scheduledStartTimeIsFixedWhenPresent: boolean;
  allListedInspectorsAvailableUnlessMarkedAbsent: boolean;
  currentAssignmentsAreComparisonOnly: boolean;
  deriveDistrictFromParcelPrefix: boolean;
  /** Working days for next-available scheduling (Monday–Friday). Absent on assumptions stored before this was added. */
  workingDays?: string;
  /** Business days searched after the original day when no safe slot exists on it. */
  nextAvailableSearchBusinessDays?: number;
  /** Whether a holiday calendar applies (none in this POC). */
  holidayCalendar?: string | null;
  /** Future-day slots are POC proposed availability pending supervisor approval, never confirmed bookings. */
  futureAvailabilityIsProposalPendingApproval?: boolean;
  /** No Accela update and no automatic applicant message. */
  noAccelaUpdateOrApplicantMessage?: boolean;
  /** POC simulated travel time (replaces defaultTravelMinutes). Absent on assumptions stored before it existed. */
  travelSimulation?: P2TravelSimulationConfig;
  /**
   * Where inspectors start the day (the office). Configurable; null values mean
   * the client has not supplied it yet, and the first trip of the day uses the
   * simulator's start-of-day value. Absent on assumptions stored before it existed.
   */
  startLocation?: P2StartLocation;
  /** Travel happens only inside the shift (no travel before shiftStart or after shiftEnd). */
  travelWithinShiftOnly?: boolean;
  /** All inspections are treated equally: no priority order. */
  inspectionPriority?: string;
  /** Out-of-district cover is never automatic: without a safe in-district option the item is left for the supervisor. */
  outOfDistrictRule?: string;
}

export interface P2StartLocation {
  description: string;
  address: string | null;
  parcelNumber: string | null;
  note: string;
}

export interface P2AbsenceEntry {
  id: string;
  inspectorId: string;
  inspectorName: string | null;
  date: string;
  note: string | null;
  createdAt: string;
}

export interface P2SourceManifest {
  workbookFileName: string;
  workbookSha256: string;
  importedAt: string;
  sheets: { name: string; dataRows: number }[];
  scheduleDates: { date: string; inspectionCount: number }[];
  /** Factual counts from the raw source, for the import report — not agent findings. */
  dataChecks: P2DataCheck[];
}

export interface P2DataCheck {
  id: string;
  description: string;
  count: number;
  examples: string[];
}

// ── Agent response contract (P2_Claude_Implementation_Prompt.md) ────────────
// Everything below is produced by the Foundry agent. Code validates the shape
// and stores it; it never fills in, corrects, or re-ranks any of it.

export type P2AssignmentResult = "assigned" | "rescheduled_next_available" | "unassigned" | "needs_clarification";

export type P2CurrentAssignmentComparison =
  | "same"
  | "changed"
  | "newly_assigned"
  | "currently_unassigned"
  | "not_comparable";

export const P2_ASSIGNMENT_RESULTS: readonly P2AssignmentResult[] = ["assigned", "rescheduled_next_available", "unassigned", "needs_clarification"];

/** Results that book an inspector's time (today, or a proposed later business day). */
export function isBookedResult(result: P2AssignmentResult): boolean {
  return result === "assigned" || result === "rescheduled_next_available";
}
export const P2_CURRENT_COMPARISONS: readonly P2CurrentAssignmentComparison[] = [
  "same",
  "changed",
  "newly_assigned",
  "currently_unassigned",
  "not_comparable",
];

/**
 * Controlled reason codes. The agent chooses one per decision; code only checks
 * that it is a known code consistent with the item's result.
 */
export type P2ReasonCode =
  | "QUALIFIED_FREE_WINDOW"
  | "FIXED_TIME_QUALIFIED_ASSIGNMENT"
  | "IN_DISTRICT_ASSIGNMENT"
  | "OUT_OF_DISTRICT_FALLBACK"
  | "ABSENCE_RECOVERY_REASSIGNMENT"
  | "NEXT_AVAILABLE_BUSINESS_DAY"
  | "UNASSIGNED_NO_SAFE_WINDOW"
  | "UNASSIGNED_NO_QUALIFIED_INSPECTOR"
  | "NEEDS_SOURCE_CLARIFICATION";

export const P2_ASSIGNED_REASON_CODES: readonly P2ReasonCode[] = [
  "QUALIFIED_FREE_WINDOW",
  "FIXED_TIME_QUALIFIED_ASSIGNMENT",
  "IN_DISTRICT_ASSIGNMENT",
  "OUT_OF_DISTRICT_FALLBACK",
  "ABSENCE_RECOVERY_REASSIGNMENT",
];
export const P2_REASON_CODES: readonly P2ReasonCode[] = [
  ...P2_ASSIGNED_REASON_CODES,
  "NEXT_AVAILABLE_BUSINESS_DAY",
  "UNASSIGNED_NO_SAFE_WINDOW",
  "UNASSIGNED_NO_QUALIFIED_INSPECTOR",
  "NEEDS_SOURCE_CLARIFICATION",
];

/**
 * One agent decision — the compact contract (contract v2). No per-item
 * narrative: the portal renders a short display sentence from these saved
 * fields, and a detailed explanation is produced only on supervisor request.
 *
 * Proposals saved before v2 (contract v1) carry the long-form fields marked
 * "v1" instead of reasonCode/sourceRefs; they stay readable for audit.
 */
export interface P2ProposedAssignment {
  inspectionNo: string;
  result: P2AssignmentResult;
  proposedInspectorId: string | null;
  startTime: string | null;
  endTime: string | null;
  travelMinutesBefore: number;
  /** A discipline name from the source, or the literal "unresolved". */
  requiredDiscipline: string;
  /** The inspection's original (source) schedule date. Absent on proposals saved before next-available scheduling. */
  originalDate?: string;
  /**
   * The day the agent proposes: the original date for "assigned", a later
   * business day for "rescheduled_next_available", null otherwise. Absent on
   * older proposals, where a booking is on the run's schedule date.
   */
  proposedDate?: string | null;
  /** "rescheduled_next_available" only: one short sentence on why and to when it moved; null otherwise. */
  changeNote?: string | null;
  /** v2: the agent's controlled reason code. Absent on v1 proposals. */
  reasonCode?: P2ReasonCode;
  /** v2: compact source references, e.g. "INSP:705110", "DISC:MCCANPJ", "DISTRICT:219". Absent on v1 proposals. */
  sourceRefs?: string[];
  comparisonWithCurrentAssignment: P2CurrentAssignmentComparison;
  /**
   * Revision runs only: the agent's short explanation of how and why this item
   * differs from the previous proposal; null when unchanged or on a first run.
   */
  changeFromPreviousProposal: string | null;
  /**
   * Required when result is "unassigned" or "rescheduled_next_available" (null
   * otherwise): the qualified inspectors considered and the windows checked,
   * each with why it was not safe — the original day's full check, plus the
   * later days searched for an "unassigned" item.
   */
  unassignedEvidence?: P2UnassignedEvidence | null;
  /**
   * POC travel simulation, saved by the app when the decision is saved (absent
   * on older decisions): how travelMinutesBefore was produced, the previous
   * physical stop it was measured from, and the settings version. Saved values
   * are reused for review, export, the calendar and absence recovery — never redrawn.
   */
  travelType?: P2TravelType;
  travelFromInspectionNo?: string | null;
  travelConfigVersion?: string;

  // ── v1 (long-form) fields, present only on proposals saved before the compact contract ──
  /** v1 */ recordId?: string;
  /** v1 */ inspectionType?: string;
  /** v1 */ inspectionTeam?: string | null;
  /** v1 */ inspectionDistrict?: string | null;
  /** v1 */ proposedInspectorName?: string | null;
  /** v1: per-item narrative. */ reason?: string;
  /** v1: per-item evidence sentences. */ evidence?: string[];
}

export interface P2UnassignedEvidence {
  /** INSPECTOR_IDs the agent assessed as holding the required discipline. */
  qualifiedInspectorsConsidered: string[];
  /** The free windows the agent checked, e.g. "MCCANPJ 14:00–14:30: too short for travel + inspection". */
  availableWindowsChecked: string[];
}

export interface P2InspectorSummary {
  inspectorId: string;
  inspectorName: string;
  assignedInspectionCount: number;
  plannedWorkMinutes: number;
  plannedTravelMinutes: number;
  totalPlannedMinutes: number;
  withinShift: boolean;
}

export interface P2UnresolvedItem {
  inspectionNo: string | null;
  issue: string;
  requiredClientInput: string;
}

export interface P2ComparisonSummary {
  sameInspector: number;
  changedInspector: number;
  newlyAssigned: number;
  unassigned: number;
  notComparable: number;
}

export type P2ProposalStatus = "proposed" | "needs_clarification" | "incomplete";
export const P2_PROPOSAL_STATUSES: readonly P2ProposalStatus[] = ["proposed", "needs_clarification", "incomplete"];

export interface P2AbsenceInput {
  inspectorId: string;
  inspectorName: string;
  date: string;
  note: string | null;
}

export interface P2ScheduleProposal {
  runId: string;
  scheduleDate: string;
  status: P2ProposalStatus;
  assumptionsUsed: string[];
  absenceInputs: P2AbsenceInput[];
  assignments: P2ProposedAssignment[];
  inspectorSummary: P2InspectorSummary[];
  unresolvedItems: P2UnresolvedItem[];
  comparisonSummary: P2ComparisonSummary;
}

// ── Runs, stored in p2_schedule_proposals ───────────────────────────────────

/** Process state of a run — distinct from the agent-chosen proposal status. */
export type P2RunState = "preparing_source_data" | "agent_reviewing" | "completed" | "error" | "cancelled";

export interface P2RunLogEntry {
  at: string;
  message: string;
}

/**
 * "initial": plan the whole date (with any earlier proposal as context only).
 * "absence_revision": re-decide only the approved baseline's inspections that
 * belong to an absent inspector; everything else is carried forward unchanged.
 * "unassigned_review": re-decide only a baseline proposal's "unassigned"
 * inspections; everything else is carried forward unchanged.
 * "targeted_review": re-decide only the baseline inspections a supervisor
 * listed; everything else is carried forward unchanged.
 */
export type P2RunMode = "initial" | "absence_revision" | "unassigned_review" | "targeted_review";

export interface P2RevisionScope {
  /** "targeted_review": re-decide only the InspectionNos a supervisor listed, everything else carried forward. */
  kind: "absence" | "unassigned_review" | "targeted_review";
  /** The proposal this revision starts from (approved, for an absence revision). */
  baselineRunId: string;
  /** Set for an absence revision; null for an unassigned review. */
  baselineApprovedAt: string | null;
  absentInspectorIds: string[];
  /** The only baseline inspections opened for re-decision. */
  affectedInspectionNos: string[];
}

/** Performance trace for one run (plumbing measurements only). */
export interface P2RunTrace {
  startedAt: string;
  finishedAt: string | null;
  modelRequests: number;
  /** Wall time waiting on model responses (excluding retry back-off). */
  modelMs: number;
  toolCalls: number;
  /** Wall time executing tools, including their storage reads/writes. */
  toolMs: number;
  /** Total size of tool results returned to the agent (characters of JSON). */
  toolResponseChars: number;
  /** Wall time of the runner's own progress/usage writes. */
  storageMs: number;
  retries: number;
  rateLimitWaits: number;
  /** Time spent waiting before retries (rate limits and transient failures). */
  retryWaitMs: number;
  /** Model requests abandoned at the request timeout. Absent on traces recorded before the timeout existed. */
  timeouts?: number;
}

/** The POC scope a run was given: the exclusions snapshot taken when it started. */
export interface P2RunScope {
  manifestVersion: number;
  sourceInspectionCount: number;
  excludedInspectionNos: string[];
}

export interface P2ScheduleRun {
  runId: string;
  scheduleDate: string;
  createdAt: string;
  updatedAt: string;
  state: P2RunState;
  errorMessage: string | null;
  /** Absent on runs created before modes existed, which were all "initial". */
  mode?: P2RunMode;
  /** Set for "absence_revision" runs. */
  revisionScope?: P2RevisionScope | null;
  /** Latest completed run (initial) or the approved baseline (absence_revision) — context for change explanations. */
  previousRunId: string | null;
  /** Snapshots taken when the run started, so history shows exactly what the agent was given. */
  assumptions: P2PocAssumptions;
  absenceEntries: P2AbsenceEntry[];
  totalInspections: number;
  /** The agent's batch saves, in order. */
  batches: { batchNo: number; savedAt: string; inspectionNos: string[]; replacedInspectionNos: string[] }[];
  draftAssignments: P2ProposedAssignment[];
  draftUnresolvedItems: P2UnresolvedItem[];
  /** Set only when the agent itself saves its final proposal. */
  proposal: P2ScheduleProposal | null;
  agent: {
    name: string | null;
    version: string | null;
    model: string | null;
    conversationIds: string[];
    responseCount: number;
    inputTokens: number;
    outputTokens: number;
    /** Claude runtime: the part of inputTokens served from the prompt cache. */
    cacheReadInputTokens?: number;
  };
  log: P2RunLogEntry[];
  /** Set when a supervisor pressed Stop; the run then ends in "cancelled" without further processing. */
  cancelRequestedAt?: string | null;
  /** Plumbing measurements (runs from before tracing have none). */
  trace?: P2RunTrace;
  /**
   * Data-quality gate at run creation (initial runs): records that failed it,
   * with the issues found. They were never offered to the agent and carry a
   * needs_clarification decision. Absent on runs created before the gate.
   */
  dataQuality?: { invalid: { inspectionNo: string; issues: string[] }[] } | null;
  /** The POC scope applied to this run; absent/null when no scope manifest existed. */
  pocScope?: P2RunScope | null;
}

export type P2DecisionValue = "approved" | "rejected";

export interface P2SupervisorDecision {
  id: string;
  runId: string;
  decision: P2DecisionValue;
  note: string | null;
  decidedAt: string;
  /**
   * "supervisor": a real review from the History & approval screen.
   * "technical_test": a test baseline recorded by the implementation team, not a supervisor decision.
   * Absent on records saved before this field; see isTechnicalTestDecision.
   */
  kind?: "supervisor" | "technical_test";
}

/** Technical-test approvals recorded before `kind` existed carry this note prefix. */
export function isTechnicalTestDecision(d: Pick<P2SupervisorDecision, "kind" | "note">): boolean {
  return d.kind === "technical_test" || (d.kind === undefined && (d.note ?? "").startsWith("Technical test approval"));
}

// ── POC scope manifest, stored in p2_poc_scope (versioned) ──────────────────

/**
 * One inspection excluded from future POC scheduling runs. The source record
 * itself is untouched; this only records the fixed POC scope selection, taken
 * verbatim from the agent's own "unassigned" decision in a validated run.
 */
export interface P2ScopeExclusion {
  inspectionNo: string;
  category: "capacity_exception";
  reason: string;
  /** The run whose agent decision this exclusion was taken from. */
  originalRunId: string;
  originalScheduleDate: string;
  excludedAt: string;
  /** Copied from the agent's saved decision and the source row — for audit and "View evidence". */
  sourceEvidence: {
    sourceRow: string | null;
    requiredDiscipline: string;
    qualifiedInspectorsConsidered: string[];
    availableWindowsChecked: string[];
    /** The agent's saved reason/issue text for this decision (v1 proposals) or reason code (v2). */
    agentReason: string | null;
    agentReferences: string[];
  };
}

export interface P2ScopeManifest {
  version: number;
  createdAt: string;
  note: string;
  sourceWorkbookSha256: string;
  sourceInspectionCount: number;
  exclusions: P2ScopeExclusion[];
  /** The validated proposal the exclusions were taken from, with its counts at the time. */
  derivedFrom: {
    runId: string;
    scheduleDate: string;
    workbookSha256: string | null;
    assigned: number;
    unassigned: number;
    needsClarification: number;
  };
}

// ── On-demand explanations, stored in p2_explanations ───────────────────────

/** A detailed explanation of one saved decision, written by the read-only Explanation Agent on supervisor request. */
export interface P2Explanation {
  id: string;
  runId: string;
  inspectionNo: string;
  /** Hash of the saved decision; a changed decision gets a new explanation. */
  decisionVersion: string;
  text: string;
  model: string;
  createdAt: string;
  inputTokens: number;
  outputTokens: number;
}

/** The day a booked decision occupies: its proposedDate, else (older proposals) the run's schedule date. */
export function effectiveDate(a: Pick<P2ProposedAssignment, "proposedDate">, runScheduleDate: string): string {
  return a.proposedDate ?? runScheduleDate;
}


// ── Supervisor intervention (human overrides of a pending proposal) ─────────

export const P2_INTERVENTION_CATEGORIES = [
  "Missing source information",
  "No qualified inspector",
  "No safe in-district slot",
  "Fixed-time conflict",
  "Capacity / future-day review",
  "Invalid proposal assignment",
] as const;
export type P2InterventionCategory = (typeof P2_INTERVENTION_CATEGORIES)[number];

export const P2_INTERVENTION_ACTIONS = ["confirm_future_day", "assign_manually", "reschedule_manually", "correct_source", "keep_unassigned"] as const;
export type P2InterventionAction = (typeof P2_INTERVENTION_ACTIONS)[number];

/**
 * One supervisor action on an intervention item of a pending proposal. It is a
 * human override recorded beside the proposal: the agent's saved decision and
 * evidence are never changed (a copy is kept in originalDecision). Like the
 * proposal, it takes effect only when the supervisor approves the proposal, and
 * it never updates Accela.
 */
export interface P2SupervisorIntervention {
  id: string;
  runId: string;
  inspectionNo: string;
  action: P2InterventionAction;
  /** Why the supervisor took this action (required). */
  reason: string;
  /** Date and time of the action as entered by the supervisor (ISO). */
  actedAt: string;
  /** When it was saved (ISO). */
  recordedAt: string;
  /** Supervisor identity: the POC supervisor name entered on the form (the POC has no sign-in). */
  supervisor: string;
  /** Manual assignment / rescheduling only. */
  inspectorId: string | null;
  proposedDate: string | null;
  startTime: string | null;
  endTime: string | null;
  /** The override bypasses a safety condition (e.g. out-of-district): allowed only with exceptionReason. */
  exception: boolean;
  exceptionReason: string | null;
  /** The safety conditions the supervisor overrode, as shown to them when saving. */
  exceptionWarnings: string[];
  /** The agent's saved decision for this inspection at the time of the action (unchanged copy). */
  originalDecision: P2ProposedAssignment | null;
}

/** Source fields a supervisor may correct on an inspection that failed the data-quality check. */
export const P2_CORRECTABLE_FIELDS = ["RecordType", "Inspection Team", "InspectionType", "InspectionDistrict", "ScheduledStartTime", "ParcelNumber", "RecordId"] as const;
export type P2CorrectableField = (typeof P2_CORRECTABLE_FIELDS)[number];

/**
 * A supervisor's correction of an inspection's source data (the imported
 * workbook rows are never changed: corrections are applied on top when the app
 * reads inspections). Saving one starts a targeted review in which the agent
 * re-schedules only that inspection.
 */
export interface P2SourceCorrection {
  id: string;
  inspectionNo: string;
  scheduleDate: string;
  /** The corrected values, by source field. */
  values: Partial<Record<P2CorrectableField, string>>;
  /** The values before the correction (null when missing). */
  previous: Partial<Record<P2CorrectableField, string | null>>;
  reason: string;
  supervisor: string;
  actedAt: string;
  recordedAt: string;
  /** The proposal the supervisor corrected from, and the targeted review started for this inspection. */
  baselineRunId: string;
  reviewRunId: string | null;
}
