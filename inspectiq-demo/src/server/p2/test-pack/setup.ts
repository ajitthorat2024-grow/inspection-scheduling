import { createHash } from "node:crypto";
import { cp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import {
  buildDataChecks,
  normaliseInspections,
  normaliseInspectorDisciplines,
  normaliseInspectorDistricts,
  summariseScheduleDates,
  type RawSheet,
} from "@/server/p2/import/normalize-workbook";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import type { P2CollectionName, P2Collections } from "@/server/p2/store/collections";
import { createJsonFileCollectionStore } from "@/server/p2/store/json-file-store";
import type { TestPack } from "@/server/p2/test-pack/workbook";
import type { P2AssignmentLogicReference, P2SourceManifest } from "@/types/p2";

/**
 * Isolated data folders for test-pack runs. Every run gets a fresh copy of the
 * agent's inputs under data/p2/test-pack-25/runs/<label>/ — never the working
 * data (data/p2/final, the high-load folder, or any other). Historical Baseline
 * is not written there, and the inspections carry no current inspector, so the
 * agent cannot see the historical assignment.
 */

export const TEST_PACK_DIR = path.join("data", "p2", "test-pack-25");
export const RESULTS_FILE = "test_evidence_results.json";

export function testPackRoot(projectDir = process.cwd()): string {
  return path.resolve(projectDir, TEST_PACK_DIR);
}

/** Refuses any folder that is not inside data/p2/test-pack-25 (e.g. data/p2/final). */
export function assertInsideTestPack(dir: string, projectDir = process.cwd()): string {
  const root = testPackRoot(projectDir);
  const resolved = path.resolve(projectDir, dir);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new Error(`Refusing to use ${resolved}: test-pack data must stay inside ${root}.`);
  }
  return resolved;
}

export function runDir(label: string, projectDir = process.cwd()): string {
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(label)) throw new Error(`Run label "${label}" must be lower-case letters, digits and dashes.`);
  return assertInsideTestPack(path.join(TEST_PACK_DIR, "runs", label), projectDir);
}

/** The pack's inspection sheet has no InspectorName column (blind test): add an empty one so the importer reads it unchanged. */
function withBlankCurrentInspector(sheet: RawSheet): RawSheet {
  if (sheet.header.some((h) => h.trim() === "InspectorName")) return sheet;
  return { ...sheet, header: [...sheet.header, "InspectorName"], rows: sheet.rows.map((r) => ({ ...r, cells: [...r.cells, null] })) };
}

/** Reads the client's assignment-logic script as the agent's reference text (as the workbook import does). */
export async function readLogicReference(logicFile: string): Promise<P2AssignmentLogicReference> {
  const importedAt = new Date().toISOString();
  const logic = await readFile(logicFile).catch(() => null);
  return logic
    ? { available: true, fileName: path.basename(logicFile), content: logic.toString("utf8"), sha256: createHash("sha256").update(logic).digest("hex"), importedAt }
    : { available: false, fileName: path.basename(logicFile), content: null, sha256: null, importedAt };
}

/**
 * The collections an agent run is given: inspections (current inspector blank),
 * the full inspector discipline and district lists, the assignment-logic
 * reference and the POC assumptions; runtime collections empty. The
 * Historical Baseline sheet is never part of it.
 */
export function buildRunCollections(pack: TestPack, logicReference: P2AssignmentLogicReference): P2Collections {
  if (!pack.inspections || !pack.disciplines || !pack.districts) throw new Error("The test pack is missing an agent input sheet.");
  const inspections = normaliseInspections(withBlankCurrentInspector(pack.inspections));
  const disciplines = normaliseInspectorDisciplines(pack.disciplines);
  const districts = normaliseInspectorDistricts(pack.districts);
  const manifest: P2SourceManifest = {
    workbookFileName: "P2_25_Inspection_Test_Pack.xlsx",
    workbookSha256: pack.sha256,
    importedAt: logicReference.importedAt,
    sheets: [pack.inspections, pack.disciplines, pack.districts].map((s) => ({ name: s.name, dataRows: s.rows.length })),
    scheduleDates: summariseScheduleDates(inspections),
    dataChecks: buildDataChecks(inspections, disciplines, districts),
  };
  return {
    p2_source_manifest: manifest,
    p2_inspections: inspections,
    p2_inspector_disciplines: disciplines,
    p2_inspector_districts: districts,
    p2_assignment_logic_reference: logicReference,
    p2_poc_assumptions: P2_POC_ASSUMPTIONS,
    p2_inspector_availability: [],
    p2_schedule_proposals: [],
    p2_supervisor_decisions: [],
    p2_poc_scope: [],
    p2_explanations: [],
    p2_supervisor_interventions: [],
    p2_source_corrections: [],
  };
}

/** Writes a fresh, isolated copy of the agent inputs for one run (see buildRunCollections). Returns the folder. */
export async function prepareRunData(
  pack: TestPack,
  options: { label: string; logicFile: string; projectDir?: string },
): Promise<string> {
  return writeRunCollections(options.label, buildRunCollections(pack, await readLogicReference(options.logicFile)), options.projectDir);
}

/** Replaces the run folder with exactly these collections (a fresh copy per run). */
export async function writeRunCollections(label: string, collections: P2Collections, projectDir?: string): Promise<string> {
  const dir = runDir(label, projectDir);
  await rm(dir, { recursive: true, force: true });
  const store = createJsonFileCollectionStore(dir);
  for (const name of Object.keys(collections) as P2CollectionName[]) {
    if (name === "p2_source_manifest") continue;
    await store.write(name, collections[name] as never);
  }
  // Written last: its presence marks a complete copy.
  await store.write("p2_source_manifest", collections.p2_source_manifest);
  return dir;
}

/**
 * Makes a fresh copy of an earlier run folder (e.g. the approved initial run)
 * for the next test step, so each agent run works on its own copy.
 */
export async function copyRunData(fromLabel: string, toLabel: string, projectDir?: string): Promise<string> {
  const from = runDir(fromLabel, projectDir);
  const to = runDir(toLabel, projectDir);
  await rm(to, { recursive: true, force: true });
  await cp(from, to, { recursive: true });
  return to;
}
