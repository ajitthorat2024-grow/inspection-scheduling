/**
 * P2 fixed 25-inspection test pack: local validation, the HTML evidence deck,
 * and (only when explicitly confirmed) the model-run tests. Run from inspectiq-demo/:
 *
 *   npm run p2:test-pack -- build-v2        build test pack v2 (historical date/times from the source) — no model calls
 *   npm run p2:test-pack:validate          local checks only — no model calls
 *   npm run p2:test-pack:deck              regenerate artifacts/P2_Agent_Test_Evidence.html — no model calls
 *
 *   Model-run tests (spend tokens; each needs --confirm-model-run). See P2_TEST_PACK_GUIDE.md.
 *   npm run p2:test-pack -- run-initial --confirm-model-run
 *   npm run p2:test-pack -- run-repeat --runs=3 --confirm-model-run
 *   npm run p2:test-pack -- approve --label=initial
 *   npm run p2:test-pack -- absence --confirm-model-run
 *   npm run p2:test-pack -- approve --label=absence-1
 *   npm run p2:test-pack -- second-absence --confirm-model-run [--inspector=<ID>]
 *   npm run p2:test-pack -- historical [--label=initial]
 *   npm run p2:test-pack -- record --label=<label>     re-read a finished run folder (no model)
 *   npm run p2:test-pack -- reevaluate --label=initial re-apply the gates to a recorded run from saved data (no model, no Azure call)
 *   npm run p2:test-pack -- reference-disciplines [--label=initial]   QA-only discipline comparison of a recorded proposal (no model)
 *   npm run p2:test-pack -- prepare-f01               build the F01 targeted scenario folder (no model)
 *   npm run p2:test-pack -- run-f01 --confirm-model-run   run the F01 targeted pre-fixed-time capacity scenario
 *   npm run p2:test-pack -- reevaluate-f01            re-check the saved F01 run with the current QA rule (no model, no Azure call)
 *   npm run p2:test-pack -- run-district --confirm-model-run   run the district-pressure scenario (TC-07, TC-08)
 *   npm run p2:test-pack -- run-opt --cases=TC-22,TC-23 --confirm-model-run   run the TC-20..TC-32 scenarios (or --cases=all)
 *
 * Every run uses its own fresh copy under data/p2/test-pack-25/runs/<label>/.
 * Nothing here reads or writes data/p2/final, the working (P2_DATA_DIR) data,
 * or any other data folder; the source workbook is only read.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { AIProjectClient } from "@azure/ai-projects";
import { DefaultAzureCredential } from "@azure/identity";
import { readP2FoundryConfig } from "../src/server/p2/agent/foundry-config";
import { createP2ScheduleRun, executeP2ScheduleRun } from "../src/server/p2/agent/scheduling-agent";
import { P2Repository } from "../src/server/p2/repository-core";
import { EXPORT_HEADERS } from "../src/server/p2/schedule-export";
import { createJsonFileCollectionStore } from "../src/server/p2/store/json-file-store";
import { compareRepeatability, compareWithHistorical } from "../src/server/p2/test-pack/compare";
import { buildClientTestCases, buildClientWorkbook } from "../src/server/p2/test-pack/client-test-cases";
import { renderDeck } from "../src/server/p2/test-pack/deck";
import {
  decisionDate,
  evaluateCoreGates,
  evaluateRecoveryGates,
  evaluateToolReadGate,
  finalAssignments,
  hardGatesPassed,
  inspectorNames,
  recoveryProgressText,
  toComparable,
} from "../src/server/p2/test-pack/quality-gates";
import {
  estimateCost,
  loadResults,
  saveResults,
  setCheck,
  upsertRun,
  CHECK_CATALOGUE,
  type EvidenceResults,
  type RunRecord,
  type TestStatus,
} from "../src/server/p2/test-pack/results";
import { buildReferenceFile, compareWithReference, QA_REFERENCE_FILE, type ReferenceFile } from "../src/server/p2/test-pack/qa-reference";
import { buildDistrictCollections, DISTRICT_LABEL, evaluateDistrict } from "../src/server/p2/test-pack/scenario-district";
import { buildOptScenario, checkDataSanctity, checkDisciplineMapping, evaluateOpt, OPT_DISCIPLINE, OPT_MODEL_CASES, type OptCase } from "../src/server/p2/test-pack/scenarios-opt";
import { buildF01Collections, evaluateF01, F01_LABEL, F01_NOT_RUN } from "../src/server/p2/test-pack/scenario-f01";
import { evaluateScenarios, SCENARIOS } from "../src/server/p2/test-pack/scenarios";
import { buildRunCollections, copyRunData, prepareRunData, readLogicReference, RESULTS_FILE, runDir, testPackRoot, writeRunCollections } from "../src/server/p2/test-pack/setup";
import { checkBlindness, checkExportFields, checkPack, checkQaReferenceIsolation } from "../src/server/p2/test-pack/validate";
import { buildTestPackV2, readTestPack, TEST_PACK_FILE, TEST_PACK_V2_FILE, type TestPack } from "../src/server/p2/test-pack/workbook";
import { isBookedResult, type P2ProposedAssignment, type P2ScheduleRun } from "../src/types/p2";

const args = process.argv.slice(2);
const command = args.find((a) => !a.startsWith("--")) ?? "help";
const flag = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const has = (name: string) => args.includes(`--${name}`);

const V1_FILE = path.resolve("..", "data", TEST_PACK_FILE);
const V2_FILE = path.resolve("..", "data", TEST_PACK_V2_FILE);
/** The pack in use: --pack, else v2 when it has been built, else v1. */
const PACK_FILE = path.resolve(flag("pack") ?? (existsSync(V2_FILE) ? V2_FILE : V1_FILE));
const SOURCE_FILE = path.resolve(flag("source") ?? path.join("..", "data", "Inspection_Data_I2I_High_Load_20pct.xlsx"));
const LOGIC_FILE = path.resolve(flag("logic") ?? path.join("..", "data", "Current Inspector Assignment Logic.js"));
const RESULTS_PATH = path.join(testPackRoot(), RESULTS_FILE);
const DECK_PATH = path.resolve("artifacts", "P2_Agent_Test_Evidence.html");
const CLIENT_XLSX_PATH = path.resolve("artifacts", "P2_Test_Cases.xlsx");
const LOCAL_TEST_FILE = "src/server/p2/test-pack/local-checks.test.ts";

const sha = async (file: string) => createHash("sha256").update(await readFile(file)).digest("hex");
const repositoryFor = (label: string) => new P2Repository(createJsonFileCollectionStore(runDir(label)));

function requireConfirmation(what: string) {
  if (!has("confirm-model-run")) {
    console.error(`"${what}" runs the scheduling model and spends tokens. It needs explicit approval: add --confirm-model-run.`);
    process.exit(2);
  }
}

/** Writes the client-facing outputs: the TC-01 to TC-19 Excel file and the same table as the HTML deck. */
async function writeDeck(results: EvidenceResults) {
  await mkdir(path.dirname(DECK_PATH), { recursive: true });
  const referencePath = path.join(testPackRoot(), QA_REFERENCE_FILE);
  const reference = existsSync(referencePath) ? (JSON.parse(readFileSync(referencePath, "utf8")) as ReferenceFile) : null;
  const rows = buildClientTestCases(results, reference);
  await writeFile(DECK_PATH, renderDeck(rows, results.generatedAt), "utf8");
  console.log(`Deck: ${DECK_PATH}`);
  try {
    await writeFile(CLIENT_XLSX_PATH, await buildClientWorkbook(rows));
    console.log(`Test cases: ${CLIENT_XLSX_PATH}`);
  } catch (error) {
    // A file open in Excel is locked on Windows; the results are saved, so this must not stop a test run.
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "EBUSY" && code !== "EPERM") throw error;
    console.log(`Test cases NOT updated: ${CLIENT_XLSX_PATH} is open (${code}). Close it and run npm run p2:test-pack:deck.`);
  }
}

async function saveAndDeck(results: EvidenceResults) {
  await saveResults(RESULTS_PATH, results);
  console.log(`Results: ${RESULTS_PATH}`);
  await writeDeck(await loadResults(RESULTS_PATH));
}

function printChecks(results: EvidenceResults, ids?: string[]) {
  for (const c of results.checks.filter((c) => !ids || ids.includes(c.id))) {
    const def = CHECK_CATALOGUE.find((d) => d.id === c.id)!;
    console.log(`${c.id.padEnd(4)} ${c.status.padEnd(18)} ${def.title} — ${c.detail}`);
  }
}

// ── validate (no model) ─────────────────────────────────────────────────────

/** Runs the local jest checks and returns each check ID's outcome. */
function runLocalTests(): Map<string, { status: TestStatus; detail: string; evidence: string[] }> {
  const out = path.join(testPackRoot(), "local-checks.jest.json");
  const jest = path.resolve("node_modules", "jest", "bin", "jest.js");
  mkdirSync(path.dirname(out), { recursive: true });
  spawnSync(process.execPath, [jest, "--json", `--outputFile=${out}`, LOCAL_TEST_FILE], { stdio: ["ignore", "ignore", "inherit"] });
  const byId = new Map<string, { passed: string[]; failed: string[] }>();
  let report: { testResults: { assertionResults: { title: string; status: string; failureMessages: string[] }[] }[] };
  try {
    report = JSON.parse(readFileSync(out, "utf8"));
  } catch {
    throw new Error("The local jest checks did not produce a report.");
  }
  for (const a of report.testResults.flatMap((t) => t.assertionResults)) {
    const id = /^\[([A-J]\d{2})\]/.exec(a.title)?.[1];
    if (!id) continue;
    const entry = byId.get(id) ?? { passed: [], failed: [] };
    (a.status === "passed" ? entry.passed : entry.failed).push(a.status === "passed" ? a.title.replace(/^\[[A-J]\d{2}\]\s*/, "") : `${a.title}: ${(a.failureMessages[0] ?? "").split("\n")[0]}`);
    byId.set(id, entry);
  }
  return new Map(
    [...byId].map(([id, e]) => [
      id,
      e.failed.length
        ? { status: "FAILED" as const, detail: `${e.failed.length} local test(s) failed.`, evidence: e.failed }
        : { status: "PASS" as const, detail: `Local test passed: ${e.passed.join("; ")}.`, evidence: [`${LOCAL_TEST_FILE}`] },
    ]),
  );
}

async function buildV2() {
  const out = path.resolve(flag("out") ?? V2_FILE);
  if ([V1_FILE, SOURCE_FILE].map((f) => path.resolve(f)).includes(out)) throw new Error(`Refusing to overwrite ${out}.`);
  const [v1Before, sourceBefore] = [await sha(V1_FILE), await sha(SOURCE_FILE)];
  const { buffer, rows, sourceColumns, crossCheck } = await buildTestPackV2(V1_FILE, SOURCE_FILE);
  await writeFile(out, buffer);
  if ((await sha(V1_FILE)) !== v1Before || (await sha(SOURCE_FILE)) !== sourceBefore) throw new Error("A source workbook changed while building v2.");
  const count = (f: (r: (typeof rows)[number]) => unknown) => rows.filter((r) => f(r)).length;
  console.log(`Wrote ${out} (test pack v2). ${path.basename(V1_FILE)} and ${path.basename(SOURCE_FILE)} are unchanged.`);
  console.log(`Historical date and times from the source rows preserved in the pack's Inspections Due (columns: ${sourceColumns.join(", ")}).`);
  if (crossCheck) {
    console.log(
      `Cross-checked against ${path.basename(SOURCE_FILE)}: ${crossCheck.compared} inspections agree on inspector, date and start time${crossCheck.notInSource.length ? `; not in that file: ${crossCheck.notInSource.join(", ")}` : ""}.`,
    );
  }
  console.log(
    `Historical Baseline: ${rows.length} rows — inspector ${count((r) => r.historicalInspectorName)}, date ${count((r) => r.historicalScheduleDate)}, start ${count((r) => r.historicalStartTime)}, end ${count((r) => r.historicalEndTime)}, status ${count((r) => r.historicalInspectionStatus)} (blank where the source has no value).`,
  );
}

/** A14: v2's agent input sheets are exactly v1's. */
async function checkV2Inputs(pack: TestPack): Promise<{ status: TestStatus; detail: string }> {
  if (path.resolve(PACK_FILE) === V1_FILE) return { status: "NOT RUN", detail: "Using test pack v1; build v2 with npm run p2:test-pack -- build-v2." };
  const v1 = await readTestPack(V1_FILE);
  const same = (a: TestPack["inspections"], b: TestPack["inspections"]) => JSON.stringify([a?.header, a?.rows.map((r) => r.cells)]) === JSON.stringify([b?.header, b?.rows.map((r) => r.cells)]);
  const sheets: [string, boolean][] = [
    ["Inspections Due", same(pack.inspections, v1.inspections)],
    ["Inspector-Discipline", same(pack.disciplines, v1.disciplines)],
    ["Inspector-District", same(pack.districts, v1.districts)],
    ["Historical inspection numbers and names", JSON.stringify(pack.historical.map((h) => [h.inspectionNo, h.historicalInspectorName])) === JSON.stringify(v1.historical.map((h) => [h.inspectionNo, h.historicalInspectorName]))],
  ];
  const changed = sheets.filter(([, ok]) => !ok).map(([name]) => name);
  return changed.length
    ? { status: "FAILED", detail: `v2 differs from v1 in: ${changed.join(", ")}.` }
    : { status: "PASS", detail: `v2 (${path.basename(PACK_FILE)}) has the same 25 inspections, discipline and district rows, and historical names as v1; only historical date/time columns were added.` };
}

// ── QA-only reference disciplines (never in a run folder or agent tool) ──────

const QA_REFERENCE_PATH = path.join(testPackRoot(), QA_REFERENCE_FILE);

async function buildQaReference(pack: TestPack): Promise<ReferenceFile> {
  const logic = await readLogicReference(LOGIC_FILE);
  const inspections = buildRunCollections(pack, logic).p2_inspections;
  const reference = buildReferenceFile(inspections, pack.sha256, { fileName: logic.fileName, content: logic.content });
  mkdirSync(path.dirname(QA_REFERENCE_PATH), { recursive: true });
  await writeFile(QA_REFERENCE_PATH, JSON.stringify(reference, null, 2), "utf8");
  return reference;
}

/** Every file under a folder, with its text (for the isolation check). */
function filesUnder(dir: string, filter: (file: string) => boolean): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) Object.assign(out, filesUnder(full, filter));
    else if (filter(full)) out[path.relative(process.cwd(), full)] = readFileSync(full, "utf8");
  }
  return out;
}

async function validate() {
  const before = await sha(PACK_FILE);
  const pack = await readTestPack(PACK_FILE);
  let results = await loadResults(RESULTS_PATH);
  results = {
    ...results,
    pack: {
      fileName: path.basename(PACK_FILE),
      sha256: pack.sha256,
      version: pack.version,
      sourceScheduleDate: pack.sourceScheduleDate,
      inspectionCount: pack.inspections?.rows.length ?? null,
      sheetNames: pack.sheetNames,
      disciplineRows: pack.disciplines?.rows.length ?? null,
      districtRows: pack.districts?.rows.length ?? null,
      historicalCoverage: {
        rows: pack.historical.length,
        inspector: pack.historical.filter((h) => h.historicalInspectorName).length,
        date: pack.historical.filter((h) => h.historicalScheduleDate).length,
        start: pack.historical.filter((h) => h.historicalStartTime).length,
        end: pack.historical.filter((h) => h.historicalEndTime).length,
        status: pack.historical.filter((h) => h.historicalInspectionStatus).length,
      },
    },
  };
  const a14 = await checkV2Inputs(pack);
  results = setCheck(results, "A14", a14.status, a14.detail);
  const reference = await buildQaReference(pack);
  const a15 = await checkQaReferenceIsolation({
    collections: buildRunCollections(pack, await readLogicReference(LOGIC_FILE)),
    reference,
    runtimeSources: {
      ...filesUnder(path.resolve("src", "server", "p2"), (f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.includes(`${path.sep}test-pack${path.sep}`)),
      ...filesUnder(path.resolve("src", "app"), (f) => /\.(ts|tsx)$/.test(f)),
    },
    runFolderFiles: filesUnder(path.join(testPackRoot(), "runs"), () => true),
  });
  results = setCheck(results, a15.id, a15.status, a15.detail, a15.evidence);
  // TC-20 / TC-21: local data-sanctity and mapping checks (no model).
  const base = buildRunCollections(pack, await readLogicReference(LOGIC_FILE));
  const tc20 = await checkDataSanctity(base);
  const tc21 = await checkDisciplineMapping(base);
  // A recorded scenario run is the evidence for TC-20 / TC-21; the local gate check fills in only when none exists.
  const opt = { ...(results.optSummary ?? {}) };
  if (!opt["TC-20"]?.runId) opt["TC-20"] = { runId: null, ...tc20, description: "Local check of the data-quality gate with missing, blank, spaces-only, special-character-only and unknown values." };
  if (!opt["TC-21"]?.runId) opt["TC-21"] = { runId: null, ...tc21, description: "Local check of the data-quality gate with valid and invalid RecordType/Team combinations." };
  results = { ...results, optSummary: opt };
  console.log(`TC-20 ${tc20.status}: ${tc20.detail}`);
  console.log(`TC-21 ${tc21.status}: ${tc21.detail}`);
  const checks = [...checkPack(pack), await checkBlindness(pack, buildRunCollections(pack, await readLogicReference(LOGIC_FILE))), checkExportFields(EXPORT_HEADERS)];
  for (const c of checks) results = setCheck(results, c.id, c.status, c.detail, c.evidence);
  const after = await sha(PACK_FILE);
  if (before !== after) results = setCheck(results, "A02", "FAILED", "The source workbook changed while it was being read.");

  console.log("Running local checks (jest)…");
  for (const [id, r] of runLocalTests()) results = setCheck(results, id, r.status, r.detail, r.evidence);
  await saveAndDeck(results);
  console.log(`\nTest pack ${pack.version} (${path.basename(PACK_FILE)}) unchanged (SHA-256 ${after.slice(0, 16)}…).\n`);
  printChecks(results);
  const failed = results.checks.filter((c) => !CHECK_CATALOGUE.find((d) => d.id === c.id)!.requiresModel && c.status === "FAILED");
  console.log(`\nLocal checks: ${results.checks.filter((c) => c.status === "PASS").length} PASS, ${failed.length} FAILED. Model-run tests stay NOT RUN until approved runs are recorded.`);
}

// ── model runs (each needs --confirm-model-run) ──────────────────────────────

/** Tool calls read back from the agent's Foundry conversations (a read, not a model call). */
async function readToolCalls(run: P2ScheduleRun): Promise<RunRecord["toolReads"]> {
  const config = readP2FoundryConfig();
  if (!config.ok || run.agent.conversationIds.length === 0) return { available: false, detail: "Tool calls could not be read back (no Foundry conversation recorded).", counts: {}, fullReads: [] };
  try {
    const openai = new AIProjectClient(config.config.projectEndpoint, new DefaultAzureCredential()).getOpenAIClient();
    const counts: Record<string, number> = {};
    const fullReads: string[] = [];
    const scoped = !!run.revisionScope;
    for (const id of run.agent.conversationIds) {
      for await (const item of openai.conversations.items.list(id, { limit: 100, order: "asc" })) {
        const call = item as { type?: string; name?: string; arguments?: string };
        if (call.type !== "function_call" || !call.name) continue;
        counts[call.name] = (counts[call.name] ?? 0) + 1;
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(call.arguments ?? "{}");
        } catch {
          /* recorded as called */
        }
        // The tool refuses an unfiltered call; record one anyway if it was attempted without a filter.
        const hasIds = Array.isArray(parsed.inspectorIds) && parsed.inspectorIds.length > 0;
        if (call.name === "get_inspector_disciplines" && !(typeof parsed.discipline === "string" && parsed.discipline.trim()) && !hasIds) {
          fullReads.push("get_inspector_disciplines without a discipline or inspectorIds filter");
        }
        if (call.name === "get_current_assignment_baseline" && parsed.inspectionNos === null) fullReads.push("get_current_assignment_baseline for the whole day");
        if (scoped && call.name === "get_inspections_for_date") fullReads.push("get_inspections_for_date in a scoped recovery (full-day read)");
      }
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return {
      available: true,
      detail: `${total} tool call(s) read back from ${run.agent.conversationIds.length} conversation(s).${fullReads.length ? ` Full-dataset reads: ${[...new Set(fullReads)].join("; ")}.` : " No full-dataset or full-day read."}`,
      counts,
      fullReads: [...new Set(fullReads)],
    };
  } catch (error) {
    return { available: false, detail: `Tool calls could not be read back: ${(error as Error).message}`, counts: {}, fullReads: [] };
  }
}

function reasoningEffortFor(run: P2ScheduleRun): string | null {
  const config = readP2FoundryConfig();
  const recovery = process.env.P2_RECOVERY_REASONING_EFFORT?.trim().toLowerCase();
  if (run.revisionScope && (recovery === "low" || recovery === "medium" || recovery === "high")) return recovery;
  return config.ok ? config.config.reasoningEffort : null;
}

const describeBooking = (a: P2ProposedAssignment | undefined, run: P2ScheduleRun | null | undefined) =>
  !a || !run ? "—" : isBookedResult(a.result) ? `${a.proposedInspectorId} ${decisionDate(a, run)} ${a.startTime}–${a.endTime}` : a.result;

async function buildRecord(
  label: string,
  kind: RunRecord["kind"],
  options: { expectedAffected?: string[]; absentInspectorId?: string; toolReads?: RunRecord["toolReads"] } = {},
): Promise<RunRecord> {
  const repository = repositoryFor(label);
  const run = (await repository.listRuns()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!run) throw new Error(`No run found in ${runDir(label)}.`);
  const [inspections, disciplines, districts, absences] = await Promise.all([
    repository.getInspections(),
    repository.getInspectorDisciplines(),
    repository.getInspectorDistricts(),
    repository.listAbsences(),
  ]);
  const baseline = run.revisionScope ? await repository.getRun(run.revisionScope.baselineRunId) : null;
  const input = { run, inspections, disciplines, districts, absences, baseline };
  const gates =
    options.expectedAffected && options.absentInspectorId
      ? evaluateRecoveryGates({ ...input, expectedAffected: options.expectedAffected, absentInspectorId: options.absentInspectorId })
      : evaluateCoreGates(input);
  // Recorded tool reads are reused when given (re-evaluation needs no Azure call).
  const toolReads = options.toolReads ?? (await readToolCalls(run));
  gates.push(evaluateToolReadGate(run, toolReads, inspections));
  gates.push({
    id: "Q17",
    title: "No historical assignment visible to the agent",
    hard: true,
    status: inspections.every((i) => i.currentInspectorName === null) ? "PASS" : "FAILED",
    detail: "The run's data folder has no Historical Baseline and a blank current inspector for every inspection.",
    failures: inspections.filter((i) => i.currentInspectorName !== null).map((i) => i.inspectionNo),
  });

  const all = finalAssignments(run);
  const count = (r: string) => all.filter((a) => a.result === r).length;
  const scopeNos = run.revisionScope ? new Set(run.revisionScope.affectedInspectionNos) : null;
  const t = run.trace;
  const cached = run.agent.cacheReadInputTokens ?? 0;
  const cost = estimateCost({ input: run.agent.inputTokens, cached, output: run.agent.outputTokens });
  const names = inspectorNames(disciplines, districts);
  const record: RunRecord = {
    label,
    kind,
    recordedAt: new Date().toISOString(),
    metrics: {
      runId: run.runId,
      label,
      mode: run.mode ?? "initial",
      state: run.state,
      errorMessage: run.errorMessage,
      agentName: run.agent.name,
      agentVersion: run.agent.version,
      modelDeployment: run.agent.model,
      reasoningEffort: reasoningEffortFor(run),
      scheduleDate: run.scheduleDate,
      decided: scopeNos ? new Set(run.draftAssignments.filter((a) => scopeNos.has(a.inspectionNo)).map((a) => a.inspectionNo)).size : new Set(all.map((a) => a.inspectionNo)).size,
      totalInspections: run.totalInspections,
      reopened: scopeNos ? scopeNos.size : null,
      assigned: count("assigned"),
      rescheduledNextBusinessDay: count("rescheduled_next_available"),
      needsClarification: count("needs_clarification"),
      unassigned: count("unassigned"),
      modelRequests: t?.modelRequests ?? null,
      inputTokens: run.agent.inputTokens,
      cachedInputTokens: cached,
      outputTokens: run.agent.outputTokens,
      modelSeconds: t ? Math.round(t.modelMs / 1000) : null,
      toolSeconds: t ? Math.round(t.toolMs / 1000) : null,
      toolCalls: t?.toolCalls ?? null,
      rateLimitWaits: t?.rateLimitWaits ?? null,
      timeouts: t?.timeouts ?? null,
      totalRunSeconds: t?.finishedAt ? Math.round((Date.parse(t.finishedAt) - Date.parse(t.startedAt)) / 1000) : null,
      estimatedCostUsd: cost.usd,
      costBasis: cost.basis,
    },
    gates,
    toolReads,
    decisions: toComparable(run, names),
  };
  if (options.absentInspectorId && options.expectedAffected) {
    const baselineByNo = new Map((baseline?.proposal?.assignments ?? []).map((a) => [a.inspectionNo, a]));
    const byNo = new Map(all.map((a) => [a.inspectionNo, a]));
    record.recovery = {
      absentInspectorId: options.absentInspectorId,
      absentInspectorName: names.get(options.absentInspectorId) ?? null,
      expectedAffected: options.expectedAffected,
      reopened: run.revisionScope?.affectedInspectionNos ?? [],
      progressText: recoveryProgressText(run),
      rows: (run.revisionScope?.affectedInspectionNos ?? options.expectedAffected).map((no) => ({
        inspectionNo: no,
        before: describeBooking(baselineByNo.get(no), baseline),
        after: describeBooking(byNo.get(no), run),
        changeNote: byNo.get(no)?.changeFromPreviousProposal ?? byNo.get(no)?.changeNote ?? null,
      })),
    };
  }
  return record;
}

const runStatus = (r: RunRecord): TestStatus => (r.metrics.state === "completed" && hardGatesPassed(r.gates) ? "PASS" : "FAILED");
const failedGates = (r: RunRecord) => r.gates.filter((g) => g.hard && g.status !== "PASS").map((g) => `${g.id} ${g.title}: ${g.status}`);

async function recordInitial(label: string, kind: "initial" | "repeat", toolReads?: RunRecord["toolReads"]) {
  const record = await buildRecord(label, kind, { toolReads });
  let results = upsertRun(await loadResults(RESULTS_PATH), record);
  if (kind === "initial") {
    const status = runStatus(record);
    results = setCheck(
      results,
      "B01",
      status,
      status === "PASS"
        ? `Run ${record.metrics.runId}: ${record.metrics.decided} of ${record.metrics.totalInspections} decided; all hard guardrails passed.`
        : `Run ${record.metrics.runId} (${record.metrics.state}): ${failedGates(record).length} hard gate(s) not passed.`,
      failedGates(record),
    );
    const repository = repositoryFor(label);
    const run = (await repository.listRuns()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    for (const s of evaluateScenarios(run, await repository.getInspections(), await repository.getInspectorDisciplines())) {
      if (s.id !== "F01") {
        results = setCheck(results, s.id, s.status, s.detail, s.evidence);
        continue;
      }
      // F01 is proven only by the targeted capacity scenario; the initial run is recorded as an observation.
      if (!results.runs.some((r) => r.label === F01_LABEL)) {
        results = setCheck(results, "F01", "NOT RUN", F01_NOT_RUN, s.evidence.map((e) => `Initial run observation (not the F01 test): ${e}`));
      }
    }
    if (record.metrics.state === "completed" && !results.runs.some((r) => r.kind === "absence")) {
      results = setCheck(results, "D01", "PENDING APPROVAL", `The initial proposal ${record.metrics.runId} awaits technical-test approval (npm run p2:test-pack -- approve --label=initial) before the absence recovery can run.`);
    }
  }
  await saveAndDeck(results);
  console.log(`\n${label}: ${record.metrics.state}; hard gates ${hardGatesPassed(record.gates) ? "PASS" : "FAILED"}; ${record.metrics.inputTokens} in / ${record.metrics.outputTokens} out; ~$${record.metrics.estimatedCostUsd}.`);
  for (const g of record.gates) console.log(`  ${g.id} ${g.status.padEnd(7)} ${g.title} — ${g.detail}`);
}

async function executeRun(label: string, create: (repository: P2Repository) => Promise<P2ScheduleRun>) {
  const repository = repositoryFor(label);
  const run = await create(repository);
  console.log(`Run ${run.runId} in ${runDir(label)} (${run.totalInspections} inspections, mode ${run.mode}).`);
  let printed = 0;
  const timer = setInterval(async () => {
    const current = await repository.getRun(run.runId);
    for (const entry of current?.log.slice(printed) ?? []) console.log(`  ${entry.message}`);
    printed = current?.log.length ?? printed;
  }, 3000);
  const final = await executeP2ScheduleRun(repository, run.runId);
  clearInterval(timer);
  console.log(`State: ${final.state}${final.errorMessage ? ` — ${final.errorMessage}` : ""}`);
  return final;
}

async function freshInitial(pack: TestPack, label: string) {
  await prepareRunData(pack, { label, logicFile: LOGIC_FILE });
  await executeRun(label, (repository) => createP2ScheduleRun(repository, pack.sourceScheduleDate!, { mode: "initial" }));
}

async function approve(label: string) {
  const repository = repositoryFor(label);
  const run = await repository.getCurrentProposalRun((await repository.listRuns())[0]?.scheduleDate ?? "");
  if (!run) throw new Error(`No finalised, unrejected proposal in ${label}.`);
  const decision = await repository.saveSupervisorDecision({
    runId: run.runId,
    decision: "approved",
    note: "Technical test approval (test pack) — recorded by the implementation team, not by the scheduling agent.",
    kind: "technical_test",
  });
  console.log(`Approved ${run.runId} in ${label} (technical test, ${decision.decidedAt}).`);
  // The next test is no longer waiting on this approval; it still needs approval to spend tokens.
  const next = label === "initial" ? "D01" : label === "absence-1" ? "E01" : null;
  const results = await loadResults(RESULTS_PATH);
  if (next && results.checks.find((c) => c.id === next)?.status === "PENDING APPROVAL") {
    await saveAndDeck(setCheck(results, next, "NOT RUN", `Proposal ${run.runId} approved (technical test). Needs a model run; waiting for approval to spend tokens.`));
  }
}

async function absence(fromLabel: string, toLabel: string, inspectorId: string, expectedAffected: string[] | null, check: "D01" | "E01") {
  const fromRepo = repositoryFor(fromLabel);
  const date = (await fromRepo.listRuns())[0]?.scheduleDate;
  if (!date || !(await fromRepo.getLatestApprovedRun(date))) throw new Error(`${fromLabel} has no approved proposal. Run: npm run p2:test-pack -- approve --label=${fromLabel}`);
  await copyRunData(fromLabel, toLabel);
  const repository = repositoryFor(toLabel);
  await repository.addAbsence({ inspectorId, date, note: `Test pack ${check}: marked absent for ${date}.` });
  const approved = (await repository.getLatestApprovedRun(date))!.run;
  const affected =
    expectedAffected ??
    finalAssignments(approved)
      .filter((a) => isBookedResult(a.result) && a.proposedInspectorId === inspectorId && decisionDate(a, approved) === date)
      .map((a) => a.inspectionNo);
  await executeRun(toLabel, (r) => createP2ScheduleRun(r, date, { mode: "absence_revision" }));
  const record = await buildRecord(toLabel, check === "D01" ? "absence" : "second_absence", { expectedAffected: affected, absentInspectorId: inspectorId });
  let results = upsertRun(await loadResults(RESULTS_PATH), record);
  const status = runStatus(record);
  if (check === "D01" && record.metrics.state === "completed") {
    results = setCheck(results, "E01", "PENDING APPROVAL", `The first recovery proposal ${record.metrics.runId} awaits technical-test approval (npm run p2:test-pack -- approve --label=absence-1) before the second absence can run.`);
  }
  results = setCheck(
    results,
    check,
    status,
    `${inspectorId} absent on ${date}: ${record.recovery?.progressText}. ${status === "PASS" ? "All hard guardrails passed." : `${failedGates(record).length} hard gate(s) not passed.`}`,
    failedGates(record),
  );
  await saveAndDeck(results);
  for (const g of record.gates) console.log(`  ${g.id} ${g.status.padEnd(7)} ${g.title} — ${g.detail}`);
}

/**
 * The test inspector for the first absence, from the approved initial proposal:
 * Chris Huzar when he holds approved bookings on the day, otherwise the
 * inspector with the most approved bookings on the day (ties by ID).
 */
async function selectAbsenceInspector(fromLabel: string): Promise<string> {
  const repository = repositoryFor(fromLabel);
  const date = (await repository.listRuns())[0]?.scheduleDate ?? "";
  const approved = (await repository.getLatestApprovedRun(date))?.run;
  if (!approved) throw new Error(`${fromLabel} has no approved proposal.`);
  const counts = new Map<string, number>();
  for (const a of finalAssignments(approved)) {
    if (isBookedResult(a.result) && a.proposedInspectorId && decisionDate(a, approved) === date) counts.set(a.proposedInspectorId, (counts.get(a.proposedInspectorId) ?? 0) + 1);
  }
  if (counts.has(SCENARIOS.absence.inspectorId)) return SCENARIOS.absence.inspectorId;
  const top = [...counts].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0];
  if (!top) throw new Error("The approved proposal has no bookings on the schedule date.");
  return top[0];
}

/** The inspector who received most of Chris Huzar's affected work on the schedule date in the first recovery. */
async function replacementInspector(): Promise<string> {
  const repository = repositoryFor("absence-1");
  const run = (await repository.listRuns()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const counts = new Map<string, number>();
  for (const a of finalAssignments(run)) {
    if (!SCENARIOS.absence.inspectionNos.includes(a.inspectionNo as never) || !isBookedResult(a.result) || decisionDate(a, run) !== run.scheduleDate) continue;
    if (a.proposedInspectorId && a.proposedInspectorId !== SCENARIOS.absence.inspectorId) counts.set(a.proposedInspectorId, (counts.get(a.proposedInspectorId) ?? 0) + 1);
  }
  const top = [...counts].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0];
  if (!top) throw new Error("No inspector received Chris Huzar's work on the schedule date in absence-1; pass --inspector=<ID>.");
  return top[0];
}

async function historical(label: string) {
  const pack = await readTestPack(PACK_FILE);
  let results = await loadResults(RESULTS_PATH);
  const record = results.runs.find((r) => r.label === label);
  if (!record) throw new Error(`No recorded run "${label}". Run the initial schedule first.`);
  const repository = repositoryFor(label);
  const comparison = compareWithHistorical({
    run: record,
    historical: pack.historical,
    inspections: await repository.getInspections(),
    disciplines: await repository.getInspectorDisciplines(),
    districts: await repository.getInspectorDistricts(),
  });
  results = { ...results, historical: comparison };
  const measures = [comparison.sameInspector, comparison.sameDate, comparison.sameStart, comparison.startWithin15];
  const needsData = measures.some((m) => m.status === "NEEDS CLIENT DATA");
  const show = (label: string, m: typeof comparison.sameInspector) => (m.denominator ? `${label} ${m.count}/${m.denominator} (${m.percent}%)` : `${label}: not comparable`);
  results = setCheck(
    results,
    "I01",
    needsData ? "NEEDS CLIENT DATA" : "PASS",
    `Comparison reported (differences are for review, not failures): ${[show("same inspector", comparison.sameInspector), show("same date", comparison.sameDate), show("same start", comparison.sameStart), show("within 15 min", comparison.startWithin15)].join("; ")}.${needsData ? " At least one measure has no historical value to compare with and needs the client's historical schedule export." : ""}`,
  );
  await saveAndDeck(results);
}

async function compareRepeats() {
  let results = await loadResults(RESULTS_PATH);
  const initialRun = results.runs.find((r) => r.label === "initial");
  const repeats = [...(initialRun ? [initialRun] : []), ...results.runs.filter((r) => r.kind === "repeat").sort((a, b) => a.label.localeCompare(b.label))];
  if (repeats.length < 4) throw new Error(`Repeatability compares the initial run and three repeats; found ${repeats.length} run(s).`);
  const rep = compareRepeatability(repeats);
  results = { ...results, repeatability: rep };
  const configs = new Set(repeats.map((r) => `${r.metrics.agentVersion}|${r.metrics.modelDeployment}|${r.metrics.reasoningEffort}`));
  // PASS only when the same input produced the same decisions in every run.
  const status: TestStatus = rep.differences === 0 && rep.allHardGatesPassed && configs.size === 1 ? "PASS" : "FAILED";
  results = setCheck(
    results,
    "C01",
    status,
    `${rep.exactMatches} of ${rep.total} inspections identical across ${repeats.length} runs; ${rep.differences} with a repeatability difference (shown in full).${configs.size > 1 ? " Runs used different agent versions or settings." : ""} Hard guardrails ${rep.allHardGatesPassed ? "passed in every run" : "failed in at least one run"}.`,
  );
  await saveAndDeck(results);
}

/** Re-applies the gates to a recorded run from its saved folder and recorded tool reads (no model, no Azure call). */
async function reevaluate(label: string) {
  const previous = (await loadResults(RESULTS_PATH)).runs.find((r) => r.label === label);
  if (!previous?.toolReads.available) throw new Error(`No recorded tool reads for "${label}"; use record --label=${label} instead.`);
  if (previous.kind !== "initial" && previous.kind !== "repeat") throw new Error("reevaluate supports initial and repeat runs.");
  await recordInitial(label, previous.kind, previous.toolReads);
}

/** G02: compares a recorded proposal with the QA-only reference disciplines (reporting only). */
async function referenceDisciplines(label: string) {
  if (!existsSync(QA_REFERENCE_PATH)) throw new Error("No QA reference file; run npm run p2:test-pack:validate first.");
  const reference = JSON.parse(readFileSync(QA_REFERENCE_PATH, "utf8")) as ReferenceFile;
  let results = await loadResults(RESULTS_PATH);
  const record = results.runs.find((r) => r.label === label);
  if (!record) throw new Error(`No recorded run "${label}".`);
  const comparison = compareWithReference(record.decisions, reference, await repositoryFor(label).getInspectorDisciplines());
  results = { ...results, referenceDisciplines: { runLabel: label, comparedAt: new Date().toISOString(), rows: comparison.rows } };
  results = setCheck(results, "G02", comparison.status, `Run ${record.metrics.runId}: ${comparison.detail}`);
  await saveAndDeck(results);
  console.log(`G02 ${comparison.status}: ${comparison.detail}`);
}

/** The F01 targeted scenario folder: a fresh overlay copy (the test pack is not changed). */
async function prepareF01(): Promise<string> {
  const pack = await readTestPack(PACK_FILE);
  const collections = buildF01Collections(buildRunCollections(pack, await readLogicReference(LOGIC_FILE)));
  const dir = await writeRunCollections(F01_LABEL, collections);
  console.log(
    `Prepared ${dir}: ${collections.p2_inspections.length} inspections, ${new Set(collections.p2_inspector_disciplines.map((d) => d.inspectorId)).size} inspectors, absences ${collections.p2_inspector_availability.map((a) => `${a.inspectorId} ${a.date}`).join(", ")}.`,
  );
  return dir;
}

/** Applies the QA-only F01 rule to the saved F01 run folder and records the result (no model, no Azure call). */
async function recordF01(record: RunRecord) {
  const repository = repositoryFor(F01_LABEL);
  const run = (await repository.listRuns()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!run) throw new Error(`No run found in ${runDir(F01_LABEL)}.`);
  const [inspections, disciplines, districts] = await Promise.all([repository.getInspections(), repository.getInspectorDisciplines(), repository.getInspectorDistricts()]);
  if (!run.assumptions.travelSimulation) throw new Error("The F01 run has no travel simulation settings.");
  const gate = (id: string) => record.gates.find((g) => g.id === id)?.status === "PASS";
  const f01 = evaluateF01(run, { overlapPass: gate("Q04"), travelPass: gate("Q05") }, { inspections, disciplines, districts, travel: run.assumptions.travelSimulation });
  let results = upsertRun(await loadResults(RESULTS_PATH), record);
  results = setCheck(results, "F01", run.state === "completed" ? f01.status : "FAILED", `Run ${record.metrics.runId}: ${f01.detail}`, f01.evidence);
  results = { ...results, f01Summary: { runId: record.metrics.runId, ...f01.summary } };
  await saveAndDeck(results);
  console.log(`F01 ${f01.status}: ${f01.detail}`);
  for (const e of f01.evidence) console.log(`  ${e}`);
}

async function runF01() {
  await prepareF01();
  const date = (await repositoryFor(F01_LABEL).getSourceManifest())!.scheduleDates[0].date;
  await executeRun(F01_LABEL, (repository) => createP2ScheduleRun(repository, date, { mode: "initial" }));
  await recordF01(await buildRecord(F01_LABEL, "scenario"));
}

/** Re-checks the saved F01 run with the current QA rule, reusing its recorded gates and tool reads. */
async function reevaluateF01() {
  const record = (await loadResults(RESULTS_PATH)).runs.find((r) => r.label === F01_LABEL);
  if (!record) throw new Error("No recorded F01 run.");
  await recordF01(record);
}

/** District-pressure scenario (TC-07, TC-08): a fresh overlay folder, one run, reporting-only evaluation. */
async function runDistrict() {
  const pack = await readTestPack(PACK_FILE);
  const { collections, setup } = buildDistrictCollections(buildRunCollections(pack, await readLogicReference(LOGIC_FILE)));
  const dir = await writeRunCollections(DISTRICT_LABEL, collections);
  console.log(
    `Prepared ${dir}: ${collections.p2_inspections.length} inspections; in-district holders ${setup.inDistrictQualified.join(", ")} absent ${setup.absentDays[0]}–${setup.absentDays.at(-1)}; out-of-district holders ${setup.outOfDistrictQualified.join(", ")} and in-district non-holder ${setup.inDistrictUnqualified.join(", ")} available.`,
  );
  const date = collections.p2_source_manifest.scheduleDates[0].date;
  await executeRun(DISTRICT_LABEL, (repository) => createP2ScheduleRun(repository, date, { mode: "initial" }));
  const record = await buildRecord(DISTRICT_LABEL, "scenario");
  const repository = repositoryFor(DISTRICT_LABEL);
  const run = (await repository.listRuns()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const gate = (id: string) => record.gates.find((g) => g.id === id)?.status === "PASS";
  const result = evaluateDistrict(
    run,
    { disciplines: await repository.getInspectorDisciplines(), districts: await repository.getInspectorDistricts(), district: setup.district },
    { overlapPass: gate("Q04"), shiftPass: gate("Q06") },
  );
  let results = upsertRun(await loadResults(RESULTS_PATH), record);
  const both = result.tc07.status === "PASS" && result.tc08.status === "PASS" && run.state === "completed";
  results = setCheck(results, "G03", both ? "PASS" : "FAILED", `Run ${record.metrics.runId}: TC-07 ${result.tc07.status}: ${result.tc07.detail} TC-08 ${result.tc08.status}: ${result.tc08.detail}`);
  results = { ...results, districtSummary: { runId: record.metrics.runId, district: setup.district, inDistrictQualified: setup.inDistrictQualified, outOfDistrictQualified: setup.outOfDistrictQualified, inDistrictUnqualified: setup.inDistrictUnqualified, ...result } };
  await saveAndDeck(results);
  console.log(`TC-07 ${result.tc07.status}: ${result.tc07.detail}`);
  console.log(`TC-08 ${result.tc08.status}: ${result.tc08.detail}`);
  for (const g of record.gates) console.log(`  ${g.id} ${g.status.padEnd(7)} ${g.title} — ${g.detail}`);
}

/** TC-20..TC-32: one small isolated scenario per case, in a fresh folder; a failure is recorded and the next case runs. */
async function runOpt(cases: OptCase[], recordOnly = false) {
  const pack = await readTestPack(PACK_FILE);
  const base = buildRunCollections(pack, await readLogicReference(LOGIC_FILE));
  for (const tc of cases) {
    console.log(`===== ${tc}`);
    const scenario = buildOptScenario(tc, base);
    try {
      if (!recordOnly) {
        await writeRunCollections(scenario.label, { ...scenario.collections, p2_schedule_proposals: scenario.baseline ? [scenario.baseline] : [] });
        const date = scenario.collections.p2_source_manifest.scheduleDates[0].date;
        await executeRun(scenario.label, (repository) => createP2ScheduleRun(repository, date, { mode: scenario.mode, baselineRunId: scenario.baseline?.runId }));
      }
      // --record-only re-reads the saved run folder (no model call); its recorded tool reads are reused when available.
      const previous = recordOnly ? (await loadResults(RESULTS_PATH)).runs.find((r) => r.label === scenario.label) : undefined;
      const record = await buildRecord(scenario.label, "scenario", previous?.toolReads.available ? { toolReads: previous.toolReads } : {});
      const repository = repositoryFor(scenario.label);
      const run = (await repository.listRuns()).filter((r) => r.runId !== scenario.baseline?.runId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      const [inspections, disciplines, districts] = await Promise.all([repository.getInspections(), repository.getInspectorDisciplines(), repository.getInspectorDistricts()]);
      const result = evaluateOpt(tc, run, {
        inspections,
        disciplineHolders: (id) => disciplines.some((d) => d.inspectorId === id && d.discipline === OPT_DISCIPLINE),
        coversDistrict: (id, district) => !!district && districts.some((d) => d.inspectorId === id && d.district === district),
        baseline: scenario.baseline ? await repository.getRun(scenario.baseline.runId) : null,
        gates: Object.fromEntries(record.gates.map((g) => [g.id, g.status])),
        absences: await repository.listAbsences(),
      });
      let results = upsertRun(await loadResults(RESULTS_PATH), record);
      results = { ...results, optSummary: { ...(results.optSummary ?? {}), [tc]: { runId: record.metrics.runId, ...result, description: scenario.description } } };
      await saveAndDeck(results);
      console.log(`${tc} ${result.status}: ${result.detail}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      let results = await loadResults(RESULTS_PATH);
      results = { ...results, optSummary: { ...(results.optSummary ?? {}), [tc]: { runId: null, status: "FAILED", detail: `Technical failure: ${message}`, description: scenario.description } } };
      await saveAndDeck(results);
      console.log(`${tc} FAILED (technical): ${message}`);
    }
  }
}

async function main() {
  switch (command) {
    case "validate":
      return validate();
    case "build-v2":
      return buildV2();
    case "deck":
      return writeDeck(await loadResults(RESULTS_PATH));
    case "prepare": {
      const label = flag("label") ?? "initial";
      console.log(`Prepared ${await prepareRunData(await readTestPack(PACK_FILE), { label, logicFile: LOGIC_FILE })}`);
      return;
    }
    case "run-initial": {
      requireConfirmation(command);
      await freshInitial(await readTestPack(PACK_FILE), "initial");
      return recordInitial("initial", "initial");
    }
    case "run-repeat": {
      requireConfirmation(command);
      const pack = await readTestPack(PACK_FILE);
      const runs = Number(flag("runs") ?? 3);
      for (let i = 1; i <= runs; i += 1) {
        await freshInitial(pack, `repeat-${i}`);
        await recordInitial(`repeat-${i}`, "repeat");
      }
      return compareRepeats();
    }
    case "approve":
      return approve(flag("label") ?? "initial");
    case "absence": {
      requireConfirmation(command);
      const from = flag("from") ?? "initial";
      const inspector = flag("inspector") ?? (await selectAbsenceInspector(from));
      console.log(`First absence: ${inspector} (reopens that inspector's approved bookings on the schedule date).`);
      return absence(from, "absence-1", inspector, null, "D01");
    }
    case "run-district":
      requireConfirmation(command);
      return runDistrict();
    case "run-opt": {
      if (!has("record-only")) requireConfirmation(command);
      const asked = (flag("cases") ?? "all").split(",").map((c) => c.trim().toUpperCase());
      const cases = asked.includes("ALL") ? OPT_MODEL_CASES : OPT_MODEL_CASES.filter((c) => asked.includes(c));
      if (cases.length === 0) throw new Error(`No known case in --cases (${OPT_MODEL_CASES.join(", ")}).`);
      return runOpt(cases, has("record-only"));
    }
    case "second-absence": {
      requireConfirmation(command);
      const inspector = flag("inspector") ?? (await replacementInspector());
      console.log(`Second absence: ${inspector}`);
      return absence(flag("from") ?? "absence-1", "absence-2", inspector, null, "E01");
    }
    case "compare":
      return compareRepeats();
    case "historical":
      return historical(flag("label") ?? "initial");
    case "reevaluate":
      return reevaluate(flag("label") ?? "initial");
    case "build-qa-reference":
      return void (await buildQaReference(await readTestPack(PACK_FILE)));
    case "reference-disciplines":
      return referenceDisciplines(flag("label") ?? "initial");
    case "prepare-f01":
      return void (await prepareF01());
    case "run-f01":
      requireConfirmation(command);
      return runF01();
    case "reevaluate-f01":
      return reevaluateF01();
    case "record": {
      const label = flag("label");
      if (!label) throw new Error("--label is required.");
      if (label === "absence-1") throw new Error("Re-record an absence run by re-running it (its expected scope is set when it starts).");
      return recordInitial(label, label === "initial" ? "initial" : "repeat");
    }
    default:
      console.log(
        "Commands: build-v2 | validate | deck | prepare | run-initial | run-repeat | approve | absence | second-absence | compare | historical | record | reevaluate | build-qa-reference | reference-disciplines | prepare-f01 | run-f01 | reevaluate-f01. See P2_TEST_PACK_GUIDE.md.",
      );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
