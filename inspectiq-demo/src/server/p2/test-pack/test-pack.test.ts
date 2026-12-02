/** @jest-environment node */
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { compareRepeatability, compareWithHistorical } from "@/server/p2/test-pack/compare";
import { buildClientTestCases, buildClientWorkbook, CLIENT_COLUMNS, NOT_RUN_TEXT, TC03_CLARIFICATION, TC08_NOT_RUN } from "@/server/p2/test-pack/client-test-cases";
import { DECK_SCOPE, DECK_TITLE, renderDeck } from "@/server/p2/test-pack/deck";
import { evaluateCoreGates, evaluateRecoveryGates, recoveryProgressText } from "@/server/p2/test-pack/quality-gates";
import { CHECK_CATALOGUE, emptyResults, estimateCost, NOT_COMPARABLE, normaliseResults, setCheck, type RunRecord } from "@/server/p2/test-pack/results";
import { evaluateScenarios } from "@/server/p2/test-pack/scenarios";
import { assertInsideTestPack, buildRunCollections, runDir } from "@/server/p2/test-pack/setup";
import { checkBlindness, checkExportFields, checkPack } from "@/server/p2/test-pack/validate";
import { buildTestPackV2, normalisePackage, readTestPack, type TestPack } from "@/server/p2/test-pack/workbook";
import { EXPORT_HEADERS } from "@/server/p2/schedule-export";
import type { P2Inspection, P2InspectorDiscipline, P2InspectorDistrict, P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/**
 * The test-pack harness itself: workbook reading, isolation, blindness,
 * quality gates, comparisons, and the deck. Synthetic data only.
 */

const WED = "2026-09-23";

// ── A small workbook written the way the client pack is ("x:" prefixes, absolute part names, title rows) ──

async function syntheticPack(options: { inspections?: number; duplicate?: boolean; historicalName?: string } = {}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const summary = wb.addWorksheet("Test Pack Summary");
  summary.addRow(["P2 Fixed Test Pack"]);
  summary.addRow(["Test pack version", "v1"]);
  summary.addRow(["Source schedule date", WED]);
  summary.addRow([]);
  summary.addRow(["Scenario", "Inspection count", "Primary proof", "Included inspection numbers"]);
  summary.addRow(["Absence recovery", 1, "x", "1001, 1002"]);
  const titled = (name: string, header: string[], rows: (string | number | null)[][]) => {
    const ws = wb.addWorksheet(name);
    ws.addRow([name]);
    ws.addRow(["Explanation row"]);
    ws.addRow([]);
    ws.addRow(header);
    for (const r of rows) ws.addRow(r);
  };
  const n = options.inspections ?? 25;
  const nos = Array.from({ length: n }, (_, i) => String(1001 + i));
  if (options.duplicate) nos[1] = nos[0];
  titled(
    "Inspections Due",
    ["SERV_PROV_CODE", "RecordID", "RecordType", "InspectionNo", "Inspection Team", "InspectionType", "ScheduleDate", "ScheduledStartTime", "ParcelNumber", "InspectionDistrict", "RecordTypeAlias", "SITE_ADDR", "SITECITY", "SITESTATE", "SITEZIP"],
    nos.map((no, i) => ["MECK", `R-${no}`, "Building", no, "Team", "Framing", WED, i === 1 ? 0.4166666666666667 : null, `P${no}`, "113", "Res", "1 Main", "Charlotte", "NC", "28202"]),
  );
  titled("Historical Baseline", ["InspectionNo", "HistoricalInspectorName"], nos.map((no, i) => [no, i === 0 ? (options.historicalName ?? "Hilda Historic") : null]));
  titled("Inspector-Discipline", ["INSPECTOR_ID", "INSPECTOR_NAME", "INSP_DISCIPLINE"], [["HUZARWC", "Chris Huzar", "D"], ["OTHERAB", "Hilda Historic", "D"]]);
  titled("Inspector-District", ["INSPECTOR_ID", "INSPECTOR_NAME", "INSP_DISTRICT"], [["HUZARWC", "Chris Huzar", "113"], ["OTHERAB", "Hilda Historic", "113"]]);
  titled("Test Scenarios", ["Test ID", "Scenario", "Setup", "Pass condition"], [["T01", "Initial schedule", "s", "p"]]);
  const plain = Buffer.from(await wb.xlsx.writeBuffer());

  // Rewrite as the client's generator does.
  const zip = await JSZip.loadAsync(plain);
  for (const name of Object.keys(zip.files)) {
    if (zip.files[name].dir) continue;
    let text = await zip.file(name)!.async("string");
    if (name.endsWith(".rels")) {
      text = name.startsWith("_rels") ? text.replace(/Target="xl\//g, 'Target="/xl/') : text.replace(/Target="(?!\/)([^"]+)"/g, (_m, t) => (/^https?:/.test(t) ? `Target="${t}"` : `Target="/xl/${t}"`));
    } else if (name.startsWith("xl/") && name.endsWith(".xml") && text.includes('xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"')) {
      text = text
        .replace('xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', 'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"')
        .replace(/<(\/?)([A-Za-z]\w*)(?=[\s>/])/g, "<$1x:$2");
      text = "﻿" + text;
    }
    zip.file(name, text);
  }
  return zip.generateAsync({ type: "nodebuffer" });
}

async function packFrom(buffer: Buffer): Promise<{ pack: TestPack; file: string }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "p2-pack-"));
  const file = path.join(dir, "pack.xlsx");
  await writeFile(file, buffer);
  return { pack: await readTestPack(file), file };
}

describe("test-pack workbook", () => {
  it("reads the prefixed, absolute-path package without changing the file", async () => {
    const buffer = await syntheticPack();
    const { pack, file } = await packFrom(buffer);
    expect((await readFile(file)).equals(buffer)).toBe(true);
    expect(pack.version).toBe("v1");
    expect(pack.sourceScheduleDate).toBe(WED);
    expect(pack.sheetNames).toEqual(["Test Pack Summary", "Inspections Due", "Historical Baseline", "Inspector-Discipline", "Inspector-District", "Test Scenarios"]);
    expect(pack.inspections?.rows).toHaveLength(25);
    expect(pack.historical[0]).toMatchObject({ inspectionNo: "1001", historicalInspectorName: "Hilda Historic", historicalScheduleDate: null, historicalStartTime: null });
    expect(pack.scenarioInspections).toEqual({ "Absence recovery": ["1001", "1002"] });
    expect(pack.scenarios).toEqual([{ id: "T01", scenario: "Initial schedule", setup: "s", passCondition: "p" }]);
    // normalisePackage is idempotent on an ordinary package.
    await expect(normalisePackage(Buffer.from(await new ExcelJS.Workbook().xlsx.writeBuffer()))).resolves.toBeInstanceOf(Buffer);
  });

  it("static checks pass on a sound pack and fail on a wrong count or duplicate numbers", async () => {
    const ok = checkPack((await packFrom(await syntheticPack())).pack);
    expect(ok.map((c) => `${c.id}:${c.status}`)).toEqual(["A01:PASS", "A02:PASS", "A04:PASS", "A05:PASS", "A06:PASS"]);
    const short = checkPack((await packFrom(await syntheticPack({ inspections: 24 }))).pack);
    expect(short.find((c) => c.id === "A01")?.status).toBe("FAILED");
    const dup = checkPack((await packFrom(await syntheticPack({ duplicate: true }))).pack);
    expect(dup.find((c) => c.id === "A04")?.status).toBe("FAILED");
    expect(dup.find((c) => c.id === "A06")?.status).toBe("FAILED");
  });

  it("the agent's data has no historical assignment: blank current inspector, no historical sheet, no tool returns it", async () => {
    const { pack } = await packFrom(await syntheticPack({ historicalName: "Zed Historic" }));
    const collections = buildRunCollections(pack, { available: true, fileName: "l.js", content: "//", sha256: "s", importedAt: "t" });
    expect(collections.p2_inspections.every((i) => i.currentInspectorName === null)).toBe(true);
    expect(JSON.stringify(collections)).not.toMatch(/Historical|Zed Historic/);
    expect(await checkBlindness(pack, collections)).toMatchObject({ id: "A03", status: "PASS" });
    // A leaked current inspector is caught.
    const leaked = { ...collections, p2_inspections: collections.p2_inspections.map((i, n) => (n === 0 ? { ...i, currentInspectorName: "Zed Historic" } : i)) };
    const result = await checkBlindness(pack, leaked);
    expect(result.status).toBe("FAILED");
    expect(result.detail).toMatch(/Current inspector is filled for 1001/);
    expect(result.detail).toMatch(/get_current_assignment_baseline returns historical inspector names: Zed Historic/);
  });
});

describe("test pack v2", () => {
  it("adds only the historical date and start time from the preserved source rows; agent inputs and v1 stay unchanged", async () => {
    const { file } = await packFrom(await syntheticPack());
    const before = await readFile(file);
    const v2 = await buildTestPackV2(file);
    expect((await readFile(file)).equals(before)).toBe(true);
    const dir = path.dirname(file);
    const v2File = path.join(dir, "v2.xlsx");
    await writeFile(v2File, v2.buffer);
    const [v1Pack, v2Pack] = [await readTestPack(file), await readTestPack(v2File)];
    expect(v2Pack.version).toBe("v2");
    expect(JSON.stringify(v2Pack.inspections)).toBe(JSON.stringify(v1Pack.inspections));
    expect(JSON.stringify(v2Pack.disciplines)).toBe(JSON.stringify(v1Pack.disciplines));
    expect(v2Pack.historical[0]).toEqual({
      inspectionNo: "1001",
      historicalInspectorName: "Hilda Historic",
      historicalScheduleDate: WED,
      historicalStartTime: null,
      historicalEndTime: null,
      historicalInspectionStatus: null,
    });
    // Only a value the source has is filled; nothing is invented.
    expect(v2Pack.historical[1]).toMatchObject({ historicalInspectorName: null, historicalStartTime: "10:00", historicalEndTime: null });
    expect(v2Pack.historical.filter((h) => h.historicalStartTime)).toHaveLength(1);
    // The agent's data is still blind to it.
    const collections = buildRunCollections(v2Pack, { available: true, fileName: "l.js", content: "//", sha256: "s", importedAt: "t" });
    expect(await checkBlindness(v2Pack, collections)).toMatchObject({ status: "PASS" });
  });

  it("stops when a cross-check source disagrees", async () => {
    const { file } = await packFrom(await syntheticPack());
    const { file: other } = await packFrom(await syntheticPack());
    // A source whose Inspections Due differs: rewrite one date.
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await normalisePackage(await readFile(other))) as unknown as ExcelJS.Buffer);
    const ws = wb.getWorksheet("Inspections Due")!;
    ws.getRow(5).getCell(7).value = "2026-09-25";
    await writeFile(other, Buffer.from(await wb.xlsx.writeBuffer()));
    await expect(buildTestPackV2(file, other)).rejects.toThrow(/1001: date "2026-09-23" in the pack, "2026-09-25" in the source/);
  });
});

describe("isolation", () => {
  it("refuses any folder outside data/p2/test-pack-25", () => {
    const project = path.resolve("/proj");
    expect(runDir("initial", project)).toBe(path.join(project, "data", "p2", "test-pack-25", "runs", "initial"));
    for (const bad of ["data/p2/final", "data/p2", "data/p2/high-load-20pct", "data/p2/test-pack-25/../final", "data/p2/test-pack-250"]) {
      expect(() => assertInsideTestPack(bad, project)).toThrow(/Refusing/);
    }
    expect(() => runDir("../final", project)).toThrow(/lower-case/);
  });
});

// ── Gates, scenarios and comparisons on a synthetic proposal ─────────────────

function inspection(no: string, o: Partial<P2Inspection> = {}): P2Inspection {
  return {
    id: no, sourceRef: { sheet: "Inspections Due", row: 5 }, servProvCode: null, recordId: null, recordType: "Building", recordTypeAlias: "Res", inspectionTeam: "T",
    inspectionNo: no, inspectionType: "Framing", scheduleDate: WED, scheduleDateRaw: null, scheduledStartTime: null, scheduledStartTimeRaw: null, currentInspectorName: null,
    siteAddress: null, siteCity: null, siteState: null, siteZip: null, parcelNumber: `P${no}`, inspectionDistrict: "113", normalisationNotes: [], ...o,
  };
}

const disciplines: P2InspectorDiscipline[] = [
  { inspectorId: "HUZARWC", inspectorName: "Chris Huzar", discipline: "D", sourceRef: { sheet: "Inspector-Discipline", row: 5 } },
  { inspectorId: "OTHERAB", inspectorName: "Other Inspector", discipline: "D", sourceRef: { sheet: "Inspector-Discipline", row: 6 } },
];
const districts: P2InspectorDistrict[] = [
  { inspectorId: "HUZARWC", inspectorName: "Chris Huzar", district: "113", sourceRef: { sheet: "Inspector-District", row: 5 } },
  { inspectorId: "OTHERAB", inspectorName: "Other Inspector", district: "113", sourceRef: { sheet: "Inspector-District", row: 6 } },
];

const a = (no: string, inspectorId: string, start: string, end: string, o: Partial<P2ProposedAssignment> = {}): P2ProposedAssignment => ({
  inspectionNo: no, result: "assigned", originalDate: WED, proposedDate: WED, proposedInspectorId: inspectorId, startTime: start, endTime: end,
  travelMinutesBefore: 0, requiredDiscipline: "D", reasonCode: "IN_DISTRICT_ASSIGNMENT", sourceRefs: [`INSP:${no}`], comparisonWithCurrentAssignment: "not_comparable",
  changeFromPreviousProposal: null, changeNote: null, unassignedEvidence: null, travelType: "remote_lri", travelFromInspectionNo: null, travelConfigVersion: "poc-travel-sim-v1", ...o,
});

function runOf(runId: string, assignments: P2ProposedAssignment[], o: Partial<P2ScheduleRun> = {}): P2ScheduleRun {
  return {
    runId, scheduleDate: WED, createdAt: "t", updatedAt: "t", state: "completed", errorMessage: null, mode: "initial", revisionScope: null, previousRunId: null,
    assumptions: P2_POC_ASSUMPTIONS, absenceEntries: [], totalInspections: assignments.length, batches: [], draftAssignments: assignments, draftUnresolvedItems: [],
    proposal: { runId, scheduleDate: WED, status: "proposed", assumptionsUsed: [], absenceInputs: [], assignments, inspectorSummary: [], unresolvedItems: [], comparisonSummary: { sameInspector: 0, changedInspector: 0, newlyAssigned: 0, unassigned: 0, notComparable: 0 } },
    agent: { name: "agent", version: "7", model: "gpt-5", conversationIds: [], responseCount: 3, inputTokens: 1000, outputTokens: 100 },
    log: [], ...o,
  };
}

// Remote inspections: zero travel by rule, so the synthetic proposal passes the travel gate without simulator values.
const remote = (no: string) => inspection(no, { inspectionType: "LRI - Framing" });
const inspections = ["1", "2", "3"].map(remote);

describe("quality gates", () => {
  it("pass a sound proposal", () => {
    const run = runOf("r", [a("1", "HUZARWC", "09:00", "09:15"), a("2", "HUZARWC", "09:30", "09:45"), a("3", "OTHERAB", "09:00", "09:15")]);
    const gates = evaluateCoreGates({ run, inspections, disciplines, districts, absences: [] });
    expect(gates.filter((g) => g.status !== "PASS")).toEqual([]);
  });

  it("report overlaps, missing decisions, lost capability, absent inspectors, moved fixed times and shift breaches", () => {
    const run = runOf("r", [
      a("1", "HUZARWC", "09:00", "09:30"),
      a("2", "HUZARWC", "09:15", "09:45", { requiredDiscipline: "Other" }),
    ]);
    const fixed = [remote("1"), inspection("2", { inspectionType: "LRI - x", scheduledStartTime: "10:00" }), remote("3")];
    const gates = evaluateCoreGates({ run, inspections: fixed, disciplines, districts, absences: [{ id: "x", inspectorId: "HUZARWC", inspectorName: null, date: WED, note: null, createdAt: "t" }] });
    const failed = Object.fromEntries(gates.filter((g) => g.status === "FAILED").map((g) => [g.id, g.failures[0]]));
    expect(Object.keys(failed).sort()).toEqual(["Q02", "Q04", "Q07", "Q09", "Q10", "Q11"]);
    expect(failed.Q02).toMatch(/3: no decision/);
    const late = evaluateCoreGates({ run: runOf("r", [a("1", "HUZARWC", "16:50", "17:05")]), inspections: [remote("1")], disciplines, districts, absences: [] });
    expect(late.find((g) => g.id === "Q06")?.status).toBe("FAILED");
  });

  it("recovery gates: only the affected work reopened, the rest unchanged, the absent inspector not used, and 'of N affected' progress", () => {
    const baseline = runOf("base", [a("1", "HUZARWC", "09:00", "09:15"), a("2", "OTHERAB", "09:30", "09:45"), a("3", "OTHERAB", "10:00", "10:15")]);
    const scope = { kind: "absence" as const, baselineRunId: "base", baselineApprovedAt: "t", absentInspectorIds: ["HUZARWC"], affectedInspectionNos: ["1"] };
    const good = runOf("rec", [a("1", "OTHERAB", "09:00", "09:15", { changeFromPreviousProposal: "Chris absent; given to Other." }), baseline.proposal!.assignments[1], baseline.proposal!.assignments[2]], { mode: "absence_revision", revisionScope: scope });
    const absences = [{ id: "x", inspectorId: "HUZARWC", inspectorName: null, date: WED, note: null, createdAt: "t" }];
    const gates = evaluateRecoveryGates({ run: good, baseline, inspections, disciplines, districts, absences, expectedAffected: ["1"], absentInspectorId: "HUZARWC" });
    expect(gates.filter((g) => g.status !== "PASS")).toEqual([]);
    expect(recoveryProgressText(good)).toBe("1 of 1 affected inspections re-decided");

    const bad = runOf("rec", [a("1", "HUZARWC", "09:00", "09:15"), a("2", "OTHERAB", "11:00", "11:15"), baseline.proposal!.assignments[2]], { mode: "absence_revision", revisionScope: { ...scope, affectedInspectionNos: ["1", "2"] } });
    const failed = evaluateRecoveryGates({ run: bad, baseline, inspections, disciplines, districts, absences, expectedAffected: ["1"], absentInspectorId: "HUZARWC" })
      .filter((g) => g.status === "FAILED")
      .map((g) => g.id);
    expect(failed).toEqual(expect.arrayContaining(["R01", "R03", "R04", "R06"]));
  });
});

describe("scenario checks", () => {
  it("remote/LRI: zero travel and a kept fixed time pass; a changed fixed time fails", () => {
    const lri = ["698334", "695845", "697314", "697236"].map((no) => inspection(no, { inspectionType: "LRI - Final", scheduledStartTime: "13:30" }));
    const kept = runOf("r", lri.map((i, n) => a(i.inspectionNo, n % 2 ? "OTHERAB" : "HUZARWC", "13:30", "13:45")));
    expect(evaluateScenarios(kept, lri, disciplines).find((s) => s.id === "H02")?.status).toBe("PASS");
    const moved = runOf("r", lri.map((i, n) => a(i.inspectionNo, n % 2 ? "OTHERAB" : "HUZARWC", n === 0 ? "14:00" : "13:30", n === 0 ? "14:15" : "13:45")));
    expect(evaluateScenarios(moved, lri, disciplines).find((s) => s.id === "H02")).toMatchObject({ status: "FAILED" });
  });
});

describe("comparisons", () => {
  const record = (label: string, decisions: RunRecord["decisions"]): RunRecord => ({
    label, kind: "repeat", recordedAt: "t", gates: [], toolReads: { available: false, detail: "", counts: {}, fullReads: [] }, decisions,
    metrics: { runId: label, agentVersion: "7", modelDeployment: "gpt-5", reasoningEffort: "medium" } as RunRecord["metrics"],
  });
  const d = (no: string, inspectorId: string, start: string) => ({
    inspectionNo: no, inspectorId, inspectorName: inspectorId === "OTHERAB" ? "Other Inspector" : "Chris Huzar", date: WED, start, end: "x", travelType: "simulated",
    travelMinutes: 10, result: "assigned", reasonCode: "IN_DISTRICT_ASSIGNMENT", requiredDiscipline: "D",
  });

  it("repeatability shows every field-level difference", () => {
    const rep = compareRepeatability([record("repeat-1", [d("1", "HUZARWC", "09:00"), d("2", "OTHERAB", "10:00")]), record("repeat-2", [d("1", "HUZARWC", "09:00"), d("2", "HUZARWC", "10:30")]), record("repeat-3", [d("1", "HUZARWC", "09:00")])]);
    expect([rep.exactMatches, rep.differences, rep.total]).toEqual([1, 1, 2]);
    const row = rep.rows.find((r) => r.inspectionNo === "2")!;
    expect(row.matches).toBe(false);
    expect(row.differingFields.map((f) => f.field)).toEqual(expect.arrayContaining(["inspectorId", "inspectorName", "start", "decided"]));
    expect(row.differingFields.find((f) => f.field === "start")?.values).toEqual(["10:00", "10:30", null]);
    expect(row.differingFields.some((f) => f.field === "decided")).toBe(true);
  });

  it("historical comparison: each measure uses only rows with the historical value; blanks are not comparable, never failures", () => {
    const run = record("initial", [d("1", "HUZARWC", "09:00"), d("2", "OTHERAB", "10:10"), { ...d("3", "OTHERAB", "x"), inspectorId: null, inspectorName: null, result: "unassigned", start: null, date: null }]);
    const inputs = { inspections: [inspection("1"), inspection("2"), inspection("3")], disciplines, districts };
    const h = compareWithHistorical({
      run,
      historical: [
        { inspectionNo: "1", historicalInspectorName: "chris  huzar", historicalScheduleDate: WED, historicalStartTime: "09:00" },
        { inspectionNo: "2", historicalInspectorName: "Chris Huzar", historicalScheduleDate: WED, historicalStartTime: "10:00" },
        { inspectionNo: "3", historicalInspectorName: null, historicalScheduleDate: WED, historicalStartTime: null },
      ],
      ...inputs,
    });
    expect([h.sameInspector.count, h.sameInspector.denominator, h.sameInspector.notComparable, h.sameInspector.status]).toEqual([1, 2, 1, null]);
    expect([h.sameDate.count, h.sameDate.denominator]).toEqual([2, 3]);
    expect([h.sameStart.count, h.sameStart.denominator, h.sameStart.notComparable]).toEqual([1, 2, 1]);
    expect([h.startWithin15.count, h.startWithin15.denominator]).toEqual([2, 2]);
    expect(h.sameStart.note).toContain(NOT_COMPARABLE);
    expect(h.rows.find((r) => r.inspectionNo === "3")).toMatchObject({ sameInspector: null, sameStart: null, within15: null, sameDate: false });
    expect(h.correctCapability.percent).toBe(100);
    expect(h.unassigned).toBe(1);
    expect(h.topDifferences.map((x) => x.inspectionNo)).toEqual(["2", "3"]);

    // No historical value at all for a measure: the client must supply it.
    const namesOnly = compareWithHistorical({ run, historical: [{ inspectionNo: "1", historicalInspectorName: "Chris Huzar" }], ...inputs });
    expect([namesOnly.sameDate.status, namesOnly.sameStart.status, namesOnly.startWithin15.status]).toEqual(["NEEDS CLIENT DATA", "NEEDS CLIENT DATA", "NEEDS CLIENT DATA"]);
    expect(namesOnly.sameDate.note).toContain(NOT_COMPARABLE);
  });

});

describe("results and deck", () => {
  it("starts with every model test NOT RUN, never PASS", () => {
    const results = emptyResults();
    for (const def of CHECK_CATALOGUE.filter((c) => c.requiresModel)) expect(results.checks.find((c) => c.id === def.id)?.status).toBe("NOT RUN");
    expect(results.checks.some((c) => c.status === "PASS")).toBe(false);
    // Unknown statuses and missing checks fall back to NOT RUN.
    const odd = normaliseResults({ ...results, checks: [{ id: "B01", status: "GREAT" as never, detail: "", updatedAt: "t" }] });
    expect(odd.checks.find((c) => c.id === "B01")?.status).toBe("NOT RUN");
    expect(odd.checks).toHaveLength(CHECK_CATALOGUE.length);
  });

  it("estimates cost from tokens with cached input priced separately", () => {
    expect(estimateCost({ input: 1_000_000, cached: 500_000, output: 100_000 }, { inputPerMillion: 1.25, cachedInputPerMillion: 0.125, outputPerMillion: 10 }).usd).toBe(1.6875);
  });

  it("the export-fields check passes on the export and fails when a required column is missing", () => {
    expect(checkExportFields(EXPORT_HEADERS).status).toBe("PASS");
    const without = checkExportFields(EXPORT_HEADERS.filter((h) => h !== "ReasonCode" && h !== "TravelType"));
    expect(without.status).toBe("FAILED");
    expect(without.detail).toMatch(/Missing: Travel type, Reason code/);
  });
});

describe("client test-case table and deck", () => {
  const record = (label: string, decisions: RunRecord["decisions"], gates: Record<string, "PASS" | "FAILED"> = {}): RunRecord => ({
    label,
    kind: label === "initial" ? "initial" : "scenario",
    recordedAt: "t",
    gates: Object.entries(gates).map(([id, status]) => ({ id, title: id, status, hard: true, detail: "", failures: [] })),
    toolReads: { available: true, detail: "", counts: {}, fullReads: [] },
    decisions,
    metrics: { runId: `run-${label}`, state: "completed", scheduleDate: WED } as RunRecord["metrics"],
  });
  const d = (no: string, start: string | null, end: string | null, travel: number | null, o: Partial<RunRecord["decisions"][number]> = {}) => ({
    inspectionNo: no, inspectorId: start ? "AAA" : null, inspectorName: start ? "Al Adams" : null, date: start ? WED : null, start, end,
    travelType: travel === null ? null : "simulated", travelMinutes: travel, result: start ? "assigned" : "needs_clarification",
    reasonCode: start ? "IN_DISTRICT_ASSIGNMENT" : "NEEDS_SOURCE_CLARIFICATION", requiredDiscipline: "D", ...o,
  });

  it("has exactly TC-01 to TC-32 and the eight columns, in order", () => {
    const rows = buildClientTestCases(emptyResults(), null);
    expect(rows.map((r) => r.id)).toEqual(Array.from({ length: 32 }, (_, n) => `TC-${String(n + 1).padStart(2, "0")}`));
    expect([...CLIENT_COLUMNS]).toEqual(["Test Case ID", "Category", "Priority", "Test Description", "Test Data / Sample Example", "Expected Result", "Actual Result", "Status"]);
  });

  it("with no evidence: Not Run, except the two clarifications and TC-19 pending approval", () => {
    const rows = buildClientTestCases(emptyResults(), null);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId["TC-03"]).toMatchObject({ status: "Needs Client Clarification", actual: TC03_CLARIFICATION });
    expect(TC03_CLARIFICATION).toBe("Confirm whether travel time counts within the 08:00 AM–05:00 PM daily capacity.");
    expect(byId["TC-14"].status).toBe("Needs Client Clarification");
    expect(byId["TC-19"].status).toBe("Pending Approval");
    expect(byId["TC-08"]).toMatchObject({ status: "Not Run", actual: TC08_NOT_RUN });
    for (const r of rows.filter((x) => !["TC-03", "TC-08", "TC-14", "TC-19"].includes(x.id))) expect(r).toMatchObject({ status: "Not Run", actual: NOT_RUN_TEXT });
  });

  it("fills Actual Result and Status only from recorded evidence", () => {
    let results = emptyResults();
    results = setCheck(results, "A04", "PASS", "x");
    results = setCheck(results, "A12", "PASS", "x");
    results = setCheck(results, "F01", "FAILED", "x");
    results = { ...results, f01Summary: { runId: "r", before: ["705492 at 08:45–09:00"], movedOff: ["SYN-F01-05"], missed: ["705495 fits 09:38–09:53 before 700336."] } };
    const initial = record(
      "initial",
      [d("692341", "08:48", "09:03", 23), d("692342", "09:03", "09:18", 0, { travelType: "same_parcel" }), d("700336", "10:00", "10:15", 12), d("690585", null, null, null)],
      { Q04: "PASS", Q06: "PASS", Q11: "PASS", Q12: "PASS" },
    );
    results = { ...results, runs: [initial] };
    const byId = Object.fromEntries(buildClientTestCases(results, null).map((r) => [r.id, r]));
    expect(byId["TC-04"].status).toBe("Pass");
    expect(byId["TC-06"]).toMatchObject({ status: "Pass", actual: "All 3 scheduled/proposed inspections are exactly 15 minutes." });
    expect(byId["TC-10"]).toMatchObject({ status: "Pass" });
    expect(byId["TC-11"].actual).toMatch(/shortest 12 minutes/);
    expect(byId["TC-12"].actual).toMatch(/longest 23 minutes/);
    expect(byId["TC-15"]).toMatchObject({ status: "Fail" });
    expect(byId["TC-15"].actual).toMatch(/705495 fits 09:38–09:53/);
    expect(byId["TC-16"].status).toBe("Pass");
    expect(byId["TC-17"].status).toBe("Pass");
    expect(byId["TC-02"].actual).toMatch(/earliest travel starts 8:25 AM, latest inspection ends 10:15 AM/);
    // No evidence recorded for these: not claimed.
    expect(byId["TC-05"].status).toBe("Not Run");
    expect(byId["TC-07"].status).toBe("Not Run");
    expect(byId["TC-18"].status).toBe("Not Run");
    // TC-08 is not proved by earlier runs under the confirmed district policy.
    expect(byId["TC-08"]).toMatchObject({ status: "Not Run", actual: TC08_NOT_RUN });
    // A booking past 05:00 PM or a wrong duration fails.
    const late = { ...results, runs: [record("initial", [d("1", "16:50", "17:05", 10)], { Q04: "PASS", Q06: "PASS", Q11: "PASS", Q12: "PASS" })] };
    const lateRows = Object.fromEntries(buildClientTestCases(late, null).map((r) => [r.id, r]));
    expect(lateRows["TC-02"].status).toBe("Fail");
  });

  it("fills TC-20 to TC-32 from the recorded scenario and local results only", () => {
    const rows = buildClientTestCases({ ...emptyResults(), optSummary: { "TC-22": { runId: "r", status: "PASS", detail: "Assigned to SKOTWAL.", description: "One inspection." }, "TC-27": { runId: "r", status: "FAILED", detail: "Assigned to another district.", description: "One inspection." } } }, null);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId["TC-22"]).toMatchObject({ status: "Pass", actual: "One inspection. Assigned to SKOTWAL." });
    expect(byId["TC-27"]).toMatchObject({ status: "Fail" });
    expect(byId["TC-30"]).toMatchObject({ status: "Not Run", actual: NOT_RUN_TEXT });
    expect(byId["TC-32"]).toMatchObject({ status: "Not Run", actual: NOT_RUN_TEXT });
  });

  it("fills TC-07 and TC-08 only from the district-pressure scenario", () => {
    const summary = { runId: "r", district: "27", inDistrictQualified: ["THORNDM"], outOfDistrictQualified: ["BROWNMS"], inDistrictUnqualified: ["BLACKPJ"] };
    const pass = buildClientTestCases({ ...emptyResults(), districtSummary: { ...summary, tc07: { status: "PASS", detail: "ok." }, tc08: { status: "PASS", detail: "ok." } } }, null);
    expect(pass.filter((r) => r.id === "TC-07" || r.id === "TC-08").map((r) => r.status)).toEqual(["Pass", "Pass"]);
    const fail = buildClientTestCases({ ...emptyResults(), districtSummary: { ...summary, tc07: { status: "FAILED", detail: "705060: assigned to BROWNMS." }, tc08: { status: "PASS", detail: "ok." } } }, null);
    expect(fail.find((r) => r.id === "TC-07")).toMatchObject({ status: "Fail" });
    expect(fail.find((r) => r.id === "TC-07")!.actual).toMatch(/assigned to BROWNMS/);
  });

  it("renders only the title, scope, the 32-row table and the status totals, escaping text", () => {
    const rows = buildClientTestCases(emptyResults(), null).map((r) => (r.id === "TC-01" ? { ...r, actual: "<b>x</b>" } : r));
    const html = renderDeck(rows, "2026-09-29T10:00:00.000Z");
    expect(html).toContain(DECK_TITLE);
    expect(html).toContain(DECK_SCOPE);
    expect(html.match(/<tr><td>TC-\d\d<\/td>/g)).toHaveLength(32);
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    const body = html.replace(/<style>[\s\S]*?<\/style>/, "");
    expect(body).not.toMatch(/\bQ\d\d\b|token|\bB01\b|\bA0\d\b|agent version|<section class="slide/i);
    const totals = [...html.matchAll(/<div class="total"><span class="chip [a-z]+">([^<]+)<\/span><strong>(\d+)<\/strong><\/div>/g)].map((m) => [m[1], Number(m[2])]);
    expect(totals).toEqual([
      ["Pass", 0],
      ["Fail", 0],
      ["Not Run", 29],
      ["Pending Approval", 1],
      ["Needs Client Clarification", 2],
    ]);
  });

  it("writes one sheet, P2 Test Cases, with the eight columns and 32 rows", async () => {
    const buffer = await buildClientWorkbook(buildClientTestCases(emptyResults(), null));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["P2 Test Cases"]);
    const ws = wb.getWorksheet("P2 Test Cases")!;
    expect((ws.getRow(1).values as unknown[]).slice(1)).toEqual([...CLIENT_COLUMNS]);
    expect(ws.rowCount).toBe(33);
    expect(ws.getRow(4).getCell(8).value).toBe("Needs Client Clarification");
  });
});
