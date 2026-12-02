/**
 * One-off import of the supplied P2 source files into local JSON collections
 * (inspectiq-demo/data/p2/*.json). Run from inspectiq-demo/:
 *
 *   npm run p2:import
 *
 * Reads, by default, from the repository-root data/ folder:
 *   - "Inspection_Data_I2I_High_Load_20pct.xlsx"  (Inspections Due, Inspector-Discipline, Inspector-District)
 *   - "Current Inspector Assignment Logic.js"  (stored as text only — never executed)
 * Override with P2_SOURCE_DIR / P2_WORKBOOK_FILE / P2_LOGIC_FILE, and the
 * output folder with P2_DATA_DIR. Every source file is only read. Travel time
 * is a POC simulation (src/server/p2/travel-simulation.ts), not an input file.
 *
 * Re-running rewrites the source-derived collections only. Absence entries,
 * saved proposals, and supervisor decisions are created empty the first time
 * and never overwritten.
 */
import path from "node:path";
import { importP2Sources } from "../src/server/p2/import/import-sources";
import { defaultP2DataDir } from "../src/server/p2/store/json-file-store";

const SOURCE_DIR = process.env.P2_SOURCE_DIR ?? path.resolve(process.cwd(), "..", "data");
const WORKBOOK_FILE = process.env.P2_WORKBOOK_FILE ?? "Inspection_Data_I2I_High_Load_20pct.xlsx";
const LOGIC_FILE = process.env.P2_LOGIC_FILE ?? "Current Inspector Assignment Logic.js";

async function main() {
  const dataDir = defaultP2DataDir();
  const { manifest, logicReference } = await importP2Sources({
    sourceDir: SOURCE_DIR,
    dataDir,
    workbookFile: WORKBOOK_FILE,
    logicFile: LOGIC_FILE,
  });

  console.log(`P2 import complete → ${dataDir}`);
  console.log(`Workbook: ${path.join(SOURCE_DIR, WORKBOOK_FILE)} (sha256 ${manifest.workbookSha256.slice(0, 12)}…)`);
  for (const s of manifest.sheets) console.log(`  ${s.name}: ${s.dataRows} data rows`);
  console.log(`Schedule dates: ${manifest.scheduleDates.map((d) => `${d.date} (${d.inspectionCount})`).join(", ")}`);
  console.log(
    logicReference.available
      ? `Assignment logic reference: ${LOGIC_FILE} stored as text (${logicReference.content?.length ?? 0} chars)`
      : `WARNING: ${LOGIC_FILE} not found in ${SOURCE_DIR}. The agent cannot run until it is added and this import is re-run.`,
  );
  console.log("\nData checks (factual counts from the source):");
  for (const c of manifest.dataChecks) {
    console.log(`  [${c.count}] ${c.description}`);
    for (const e of c.examples) console.log(`        - ${e}`);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
