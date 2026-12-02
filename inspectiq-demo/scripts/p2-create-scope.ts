/**
 * Records a versioned POC scope manifest (p2_poc_scope) in P2_DATA_DIR.
 * Run from inspectiq-demo/:
 *
 *   npm run p2:scope -- --from-run=<runId> [--from-dir=<data dir holding that run>]
 *
 * The exclusions are the agent's own "unassigned" decisions in that validated
 * proposal, copied verbatim as capacity exceptions (buildCapacityScope): a
 * fixed POC scope selection, not a scheduling decision made here. Source
 * records are not touched; earlier manifest versions are kept.
 */
import path from "node:path";
import { P2Repository } from "../src/server/p2/repository-core";
import { buildCapacityScope } from "../src/server/p2/scope/capacity-exclusions";
import { createJsonFileCollectionStore, defaultP2DataDir } from "../src/server/p2/store/json-file-store";

async function main() {
  const args = process.argv.slice(2);
  const arg = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const fromRun = arg("from-run");
  if (!fromRun) throw new Error("--from-run=<runId> is required.");
  const targetDir = path.resolve(defaultP2DataDir());
  const fromDir = arg("from-dir") ? path.resolve(arg("from-dir")!) : targetDir;

  const target = new P2Repository(createJsonFileCollectionStore(targetDir));
  const source = fromDir === targetDir ? target : new P2Repository(createJsonFileCollectionStore(fromDir));

  const [manifest, run, fromManifest, inspections] = await Promise.all([
    target.getSourceManifest(),
    source.getRun(fromRun),
    source.getSourceManifest(),
    target.getInspections(),
  ]);
  if (!manifest) throw new Error(`No imported source data in ${targetDir}. Run npm run p2:import first.`);
  if (!run) throw new Error(`Run ${fromRun} was not found in ${fromDir}.`);

  const saved = await target.savePocScope(
    buildCapacityScope(run, { inspections, workbookSha256: manifest.workbookSha256 }, fromManifest?.workbookSha256 ?? null, new Date().toISOString()),
  );

  console.log(`POC scope v${saved.version} saved to ${targetDir}`);
  console.log(
    `Source inspections: ${saved.sourceInspectionCount}; capacity exceptions excluded: ${saved.exclusions.length}; active scope: ${saved.sourceInspectionCount - saved.exclusions.length}`,
  );
  console.log(
    `Derived from ${run.runId} (${run.scheduleDate}): ${saved.derivedFrom.assigned} assigned, ${saved.derivedFrom.unassigned} unassigned, ${saved.derivedFrom.needsClarification} needs clarification`,
  );
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
