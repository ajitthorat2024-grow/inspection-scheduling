import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * The versioned test-evidence result file (data/p2/test-pack-25/test_evidence_results.json).
 * The HTML evidence deck reads only this file. Local checks write their actual
 * outcomes; model-run tests stay "NOT RUN" until an approved run records a result.
 * Nothing here ever marks a model test as passed by default.
 */

export const RESULTS_SCHEMA_VERSION = 1;

export type TestStatus = "PASS" | "NOT RUN" | "FAILED" | "NEEDS CLIENT DATA" | "PENDING APPROVAL";
export const TEST_STATUSES: readonly TestStatus[] = ["PASS", "NOT RUN", "FAILED", "NEEDS CLIENT DATA", "PENDING APPROVAL"];

export type TestSection = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I" | "J";

export interface CheckDefinition {
  id: string;
  section: TestSection;
  title: string;
  purpose: string;
  agentScope: string;
  expectedProof: string;
  /** Needs a model run (tokens) before it can have a result. */
  requiresModel: boolean;
}

export interface CheckResult {
  id: string;
  status: TestStatus;
  detail: string;
  evidence?: string[];
  updatedAt: string;
}

export interface GateResult {
  id: string;
  title: string;
  status: "PASS" | "FAILED" | "NOT RUN";
  /** Hard guardrails must have zero failures for the run to pass. */
  hard: boolean;
  detail: string;
  failures: string[];
  /** A recorded observation that explains the result (e.g. an initial-run scope read). */
  observation?: string;
}

export interface RunMetrics {
  runId: string;
  label: string;
  mode: string;
  state: string;
  errorMessage: string | null;
  agentName: string | null;
  agentVersion: string | null;
  modelDeployment: string | null;
  reasoningEffort: string | null;
  scheduleDate: string;
  decided: number;
  totalInspections: number;
  reopened: number | null;
  assigned: number;
  rescheduledNextBusinessDay: number;
  needsClarification: number;
  unassigned: number;
  modelRequests: number | null;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  modelSeconds: number | null;
  toolSeconds: number | null;
  toolCalls: number | null;
  rateLimitWaits: number | null;
  timeouts: number | null;
  totalRunSeconds: number | null;
  estimatedCostUsd: number;
  costBasis: string;
}

/** One recorded model run (initial, repeat, absence) with its quality gates. */
export interface RunRecord {
  label: string;
  kind: "initial" | "repeat" | "absence" | "second_absence" | "scenario";
  recordedAt: string;
  metrics: RunMetrics;
  gates: GateResult[];
  /** Tool calls read back from the agent's conversation (names and counts), when available. */
  toolReads: { available: boolean; detail: string; counts: Record<string, number>; fullReads: string[] };
  /** Absence runs: affected work before and after. */
  recovery?: {
    absentInspectorId: string;
    absentInspectorName: string | null;
    expectedAffected: string[];
    reopened: string[];
    progressText: string;
    rows: { inspectionNo: string; before: string; after: string; changeNote: string | null }[];
  };
  /** The run's decisions in comparable form (for repeatability and historical comparison). */
  decisions: ComparableDecision[];
}

export interface ComparableDecision {
  inspectionNo: string;
  inspectorId: string | null;
  inspectorName: string | null;
  date: string | null;
  start: string | null;
  end: string | null;
  travelType: string | null;
  travelMinutes: number | null;
  result: string;
  reasonCode: string | null;
  requiredDiscipline: string | null;
}

export interface RepeatabilityResult {
  runLabels: string[];
  fields: string[];
  exactMatches: number;
  differences: number;
  total: number;
  allHardGatesPassed: boolean;
  rows: { inspectionNo: string; matches: boolean; differingFields: { field: string; values: (string | number | null)[] }[] }[];
}

/**
 * One comparison measure. A measure is not a pass/fail result: status is null
 * when it was measured, and "NEEDS CLIENT DATA" only when no row has the
 * historical value it needs.
 */
export interface MetricValue {
  status: TestStatus | null;
  count: number | null;
  /** Rows compared: those with the historical value. */
  denominator: number | null;
  percent: number | null;
  /** Rows not compared because the historical value is unavailable. */
  notComparable: number;
  note: string;
}

export const NOT_COMPARABLE = "Not comparable — historical value unavailable";
export const HISTORICAL_REFERENCE_NOTICE = "Historical travel and manual assignments are reference information only. They are not a routing benchmark.";

export interface HistoricalComparisonRow {
  inspectionNo: string;
  historicalInspector: string | null;
  historicalDate: string | null;
  historicalStart: string | null;
  proposedInspector: string | null;
  proposedDate: string | null;
  proposedStart: string | null;
  result: string;
  reasonCode: string | null;
  sameInspector: boolean | null;
  sameDate: boolean | null;
  sameStart: boolean | null;
  within15: boolean | null;
}

export interface HistoricalComparison {
  runLabel: string;
  comparedAt: string;
  historicalRows: number;
  historicalWithName: number;
  sameInspector: MetricValue;
  sameDate: MetricValue;
  sameStart: MetricValue;
  startWithin15: MetricValue;
  correctCapability: MetricValue;
  correctDistrict: MetricValue;
  unassigned: number;
  needsClarification: number;
  rows: HistoricalComparisonRow[];
  topDifferences: { inspectionNo: string; historicalInspector: string | null; proposedInspector: string | null; result: string; reasonCode: string | null; note: string }[];
}

export interface EvidenceResults {
  schemaVersion: number;
  generatedAt: string;
  pack: {
    fileName: string;
    sha256: string | null;
    version: string | null;
    sourceScheduleDate: string | null;
    inspectionCount: number | null;
    sheetNames: string[];
    disciplineRows: number | null;
    districtRows: number | null;
    /** How many Historical Baseline rows carry each historical field (absent on results written before v2). */
    historicalCoverage?: { rows: number; inspector: number; date: number; start: number; end: number; status: number };
  } | null;
  checks: CheckResult[];
  runs: RunRecord[];
  repeatability: RepeatabilityResult | null;
  historical: HistoricalComparison | null;
  /** TC-20 to TC-30 outcomes (local checks and small scenario runs), by test case ID. */
  optSummary?: Record<string, { runId: string | null; status: "PASS" | "FAILED"; detail: string; description: string }>;
  /** District-pressure scenario outcome for TC-07 / TC-08 (absent until run). */
  districtSummary?: {
    runId: string;
    district: string;
    inDistrictQualified: string[];
    outOfDistrictQualified: string[];
    inDistrictUnqualified: string[];
    tc07: { status: "PASS" | "FAILED"; detail: string };
    tc08: { status: "PASS" | "FAILED"; detail: string };
  } | null;
  /** Compact F01 evidence for the client table (absent until F01 is evaluated). */
  f01Summary?: { runId: string; before: string[]; movedOff: string[]; missed: string[] } | null;
  /** QA-only reference-discipline comparison of a recorded proposal (absent until evaluated). */
  referenceDisciplines?: {
    runLabel: string;
    comparedAt: string;
    rows: { inspectionNo: string; expectedDiscipline: string | null; agentDiscipline: string | null; inspectorId: string | null; disciplineMatches: boolean | null; inspectorHoldsExpected: boolean | null; note: string | null }[];
  } | null;
}

export const ESTIMATED_TRAVEL_NOTICE = "Estimated travel time — POC simulation. Not live map, traffic, GPS, or historical route data.";

/** The test catalogue (sections A–J of the test-pack specification). */
export const CHECK_CATALOGUE: CheckDefinition[] = [
  { id: "A01", section: "A", title: "Test pack has exactly 25 inspections", purpose: "Controlled, low-cost input", agentScope: "None (local)", expectedProof: "Inspections Due holds 25 data rows", requiresModel: false },
  { id: "A02", section: "A", title: "Required input sheets exist", purpose: "Input completeness", agentScope: "None (local)", expectedProof: "All six sheets present", requiresModel: false },
  { id: "A03", section: "A", title: "Historical Baseline is not available to the agent tools", purpose: "Blind test", agentScope: "Agent data folder and tools", expectedProof: "No historical data in the agent's data folder; current inspector blank; no tool returns it", requiresModel: false },
  { id: "A04", section: "A", title: "Inspection numbers are unique", purpose: "Input integrity", agentScope: "None (local)", expectedProof: "25 distinct InspectionNo values", requiresModel: false },
  { id: "A05", section: "A", title: "Inspector discipline and district data are present", purpose: "Capability and district inputs", agentScope: "None (local)", expectedProof: "Full source lists loaded; every inspection's district is covered by at least one inspector", requiresModel: false },
  { id: "A06", section: "A", title: "Historical baseline has one row per inspection", purpose: "Fair comparison", agentScope: "Reporting only", expectedProof: "Exactly one historical row for each of the 25 inspections", requiresModel: false },
  { id: "A07", section: "A", title: "Export keeps its columns and order", purpose: "Export correctness", agentScope: "None (local)", expectedProof: "The supervisor's 21 columns in order, then TravelType, ReasonCode and ProposalStatus", requiresModel: false },
  { id: "A08", section: "A", title: "Proposal status changes for pending, approved and rejected", purpose: "Approval workflow", agentScope: "None (local)", expectedProof: "Pending is current; approved becomes the active schedule; rejected is no longer current", requiresModel: false },
  { id: "A09", section: "A", title: "A rejected proposal cannot become the absence-recovery baseline", purpose: "Safe recovery", agentScope: "None (local)", expectedProof: "Recovery refuses a rejected proposal", requiresModel: false },
  { id: "A10", section: "A", title: "Absence recovery preconditions", purpose: "Safe recovery", agentScope: "None (local)", expectedProof: "Needs an approved proposal, a recorded absence, and approved work for that inspector on that date", requiresModel: false },
  { id: "A11", section: "A", title: "Absence recovery never falls back to a full initial schedule", purpose: "Scoped recovery", agentScope: "None (local)", expectedProof: "An unmet precondition stops the run; no full-day run starts", requiresModel: false },
  { id: "A12", section: "A", title: "Travel simulation checks unchanged", purpose: "Travel handling", agentScope: "None (local)", expectedProof: "LRI 0; same non-empty parcel 0; others within 5–45 min; saved values reused", requiresModel: false },
  { id: "A13", section: "A", title: "Agent cannot read the whole Inspector-Discipline sheet", purpose: "Data-access boundary", agentScope: "Agent tools", expectedProof: "Discipline rows only for a named discipline and/or inspectors; at most 40 per call, paged", requiresModel: false },
  { id: "A14", section: "A", title: "Test pack v2 keeps the 25 agent inputs unchanged", purpose: "Controlled input", agentScope: "None (local)", expectedProof: "Inspections Due, Inspector-Discipline and Inspector-District identical to v1; only the Historical Baseline gains fields", requiresModel: false },
  { id: "A15", section: "A", title: "QA reference disciplines are not exposed to the agent", purpose: "Independent expected result", agentScope: "Agent data folders and tools", expectedProof: "The QA-only reference file is outside every run folder, in no tool output, and imported by no agent code", requiresModel: false },
  { id: "B01", section: "B", title: "Initial schedule of the 25 inspections", purpose: "Initial scheduling quality", agentScope: "The 25 test-pack inspections only", expectedProof: "Every inspection decided; all hard guardrails zero failures; no historical data visible", requiresModel: true },
  { id: "C01", section: "C", title: "Repeatability: three identical clean runs", purpose: "Same-scenario repeatability", agentScope: "Three fresh copies of the 25 inspections", expectedProof: "Per-inspection field comparison; every difference shown", requiresModel: true },
  { id: "D01", section: "D", title: "First absence recovery (Chris Huzar)", purpose: "Scoped absence recovery", agentScope: "Chris Huzar's 5 affected inspections", expectedProof: "Only the 5 reopened; others unchanged; Chris never selected; progress says “of 5”", requiresModel: true },
  { id: "E01", section: "E", title: "Second absence recovery (replacement inspector)", purpose: "Second absence recovery", agentScope: "The replacement inspector's affected work only", expectedProof: "Only newly affected work reopened; date-specific absence respected", requiresModel: true },
  { id: "F01", section: "F", title: "Pre-fixed-time capacity (Dustin Howie, targeted scenario)", purpose: "Usable time before a fixed appointment when capacity requires it", agentScope: "Targeted overlay: Dustin's 5 inspections (700336 fixed 10:00) + 11 synthetic in his districts; 2 co-holders absent", expectedProof: "10:00 kept; at least one inspection safely before 10:00 with travel; no overlap; no work leaves the day while pre-10:00 time remains", requiresModel: true },
  { id: "G01", section: "G", title: "Skill continuity (Doug Thornhill)", purpose: "Capability matching", agentScope: "705060, 705063, 705083, 705562", expectedProof: "Only inspectors holding the discipline; otherwise moved safely or unresolved", requiresModel: true },
  { id: "G02", section: "G", title: "Reference-discipline comparison (QA only)", purpose: "Independent check of the agent's discipline choice", agentScope: "Reporting only — never shown to the agent", expectedProof: "Each decision's discipline and booked inspector match the client's assignment logic; ambiguous mappings shown, never passed", requiresModel: true },
  { id: "G03", section: "G", title: "District pressure: no automatic out-of-district cover", purpose: "District policy", agentScope: "Targeted overlay: 705060, 705063; in-district holders unavailable across the window", expectedProof: "Both Unassigned with supervisor evidence; no out-of-district or unqualified booking", requiresModel: true },
  { id: "H01", section: "H", title: "Same-parcel travel", purpose: "Travel handling", agentScope: "692341, 692342, 705205", expectedProof: "Consecutive same non-empty parcel = 0 min; blank parcel never same-parcel", requiresModel: true },
  { id: "H02", section: "H", title: "Remote/LRI travel and fixed times", purpose: "Travel handling", agentScope: "698334, 695845, 697314, 697236", expectedProof: "0 min travel; valid fixed times kept; not held back for being remote", requiresModel: true },
  { id: "I01", section: "I", title: "Historical comparison", purpose: "Comparison with the client's manual schedule", agentScope: "Reporting only — never shown to the agent", expectedProof: "Inspector, date and time match rates with reason codes", requiresModel: true },
  { id: "J01", section: "J", title: "Pending proposal can be exported before approval", purpose: "Export", agentScope: "None (local)", expectedProof: "No pending initial row exports as Scheduled; a pending recovery keeps only unchanged approved rows Scheduled; unresolved rows show their result", requiresModel: false },
  { id: "J02", section: "J", title: "Export is sortable by date, start time and inspector", purpose: "Export", agentScope: "None (local)", expectedProof: "Date and times are Excel date values; inspector is a column", requiresModel: false },
  { id: "J03", section: "J", title: "Export includes the listed fields", purpose: "Export", agentScope: "None (local)", expectedProof: "Inspection, team, type, parcel, inspector, date, times, duration, travel type and minutes, status, reason code", requiresModel: false },
  { id: "J04", section: "J", title: "Pending proposal is shown as awaiting approval in the calendar", purpose: "Supervisor review", agentScope: "None (local)", expectedProof: "Every block of a pending initial proposal (same day and later days) uses the pending style, in the export's words", requiresModel: false },
  { id: "J05", section: "J", title: "Approve activates; reject restores the last approved schedule", purpose: "Approval workflow", agentScope: "None (local)", expectedProof: "Approved run is the active schedule; after a reject the pending blocks are gone and the previous approved schedule is shown", requiresModel: false },
  { id: "J06", section: "J", title: "Agent cannot approve, reject, publish, update Accela or notify", purpose: "Supervisor control", agentScope: "Agent tool list", expectedProof: "No such tool exists for the agent", requiresModel: false },
];

export const SECTION_TITLES: Record<TestSection, string> = {
  A: "Static and local tests",
  B: "Initial schedule",
  C: "Repeatability",
  D: "First absence recovery",
  E: "Second absence recovery",
  F: "Fixed-time and route gap",
  G: "Skill continuity",
  H: "Same-parcel and remote/LRI",
  I: "Historical comparison",
  J: "Export, approval, rejection and calendar",
};

export function emptyResults(now = new Date().toISOString()): EvidenceResults {
  return {
    schemaVersion: RESULTS_SCHEMA_VERSION,
    generatedAt: now,
    pack: null,
    checks: CHECK_CATALOGUE.map((c) => ({
      id: c.id,
      status: "NOT RUN",
      detail: c.requiresModel ? "Needs a model run; waiting for approval to spend tokens." : "Run npm run p2:test-pack:validate.",
      updatedAt: now,
    })),
    runs: [],
    repeatability: null,
    historical: null,
  };
}

/** Reads the results file; a missing or unreadable file gives the empty (all NOT RUN) state. */
export async function loadResults(file: string): Promise<EvidenceResults> {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as EvidenceResults;
    if (parsed.schemaVersion !== RESULTS_SCHEMA_VERSION) throw new Error(`Unsupported results schema ${parsed.schemaVersion}.`);
    return normaliseResults(parsed);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return emptyResults();
    throw error;
  }
}

/** Keeps every catalogue check present (NOT RUN when absent) and drops unknown statuses to NOT RUN. */
export function normaliseResults(results: EvidenceResults): EvidenceResults {
  const byId = new Map(results.checks.map((c) => [c.id, c]));
  return {
    ...results,
    checks: CHECK_CATALOGUE.map((def) => {
      const found = byId.get(def.id);
      if (!found || !TEST_STATUSES.includes(found.status)) {
        return { id: def.id, status: "NOT RUN" as const, detail: found?.detail ?? "No result recorded.", updatedAt: found?.updatedAt ?? results.generatedAt };
      }
      return found;
    }),
    runs: results.runs ?? [],
    repeatability: results.repeatability ?? null,
    historical: results.historical ?? null,
  };
}

export async function saveResults(file: string, results: EvidenceResults): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify({ ...results, generatedAt: new Date().toISOString() }, null, 2), "utf8");
  await rename(tmp, file);
}

export function setCheck(results: EvidenceResults, id: string, status: TestStatus, detail: string, evidence?: string[]): EvidenceResults {
  if (!CHECK_CATALOGUE.some((c) => c.id === id)) throw new Error(`Unknown check ${id}.`);
  const next: CheckResult = { id, status, detail, ...(evidence && evidence.length > 0 ? { evidence } : {}), updatedAt: new Date().toISOString() };
  return { ...results, checks: results.checks.some((c) => c.id === id) ? results.checks.map((c) => (c.id === id ? next : c)) : [...results.checks, next] };
}

/** Replaces the run with the same label (a re-run supersedes the earlier record). */
export function upsertRun(results: EvidenceResults, run: RunRecord): EvidenceResults {
  return { ...results, runs: [...results.runs.filter((r) => r.label !== run.label), run] };
}

export function checkStatus(results: EvidenceResults, id: string): CheckResult | undefined {
  return results.checks.find((c) => c.id === id);
}

// ── Cost ────────────────────────────────────────────────────────────────────

/** Default price basis (USD per million tokens); override with P2_TEST_PACK_PRICE_* env vars. */
export function priceBasis(env: NodeJS.ProcessEnv = process.env) {
  const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
  return {
    inputPerMillion: num(env.P2_TEST_PACK_PRICE_INPUT, 1.25),
    cachedInputPerMillion: num(env.P2_TEST_PACK_PRICE_CACHED_INPUT, 0.125),
    outputPerMillion: num(env.P2_TEST_PACK_PRICE_OUTPUT, 10),
  };
}

export function estimateCost(tokens: { input: number; cached: number; output: number }, basis = priceBasis()): { usd: number; basis: string } {
  const uncached = Math.max(0, tokens.input - tokens.cached);
  const usd = (uncached * basis.inputPerMillion + tokens.cached * basis.cachedInputPerMillion + tokens.output * basis.outputPerMillion) / 1_000_000;
  return {
    usd: Math.round(usd * 10000) / 10000,
    basis: `Estimate: $${basis.inputPerMillion}/M input, $${basis.cachedInputPerMillion}/M cached input, $${basis.outputPerMillion}/M output (list-price assumption, not an invoice).`,
  };
}
