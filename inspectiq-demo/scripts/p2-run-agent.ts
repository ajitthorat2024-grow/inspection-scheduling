/**
 * Runs the P2 Foundry Inspection Scheduling Agent from the command line,
 * writing to the same local P2 collections the app uses. Run from inspectiq-demo/:
 *
 *   npm run p2:run -- [YYYY-MM-DD] [--mode=initial_schedule|absence_recovery] [--baseline=<runId>]
 *   npm run p2:run -- YYYY-MM-DD --mode=targeted_review --baseline=<runId> --inspections=<no>,<no>,...
 *   npm run p2:run -- --resume=<runId>
 *   (date defaults to the first date in the source; mode defaults to automatic;
 *   --resume continues a run that ended in error from the agent's saved draft)
 *
 * On Windows the machine is kept awake while the run is in progress: a
 * sleeping PC freezes the run and lets its Entra token expire.
 *
 * Requires `az login`, AZURE_AI_PROJECT_ENDPOINT and AZURE_AI_MODEL_DEPLOYMENT_NAME
 * in .env.local. Don't run it while the app is also running an agent: both
 * write the same JSON files.
 */
import { spawn } from "node:child_process";
import { createP2ScheduleRun, executeP2ScheduleRun, parseRunMode, resumeP2ScheduleRun } from "../src/server/p2/agent/scheduling-agent";
import { P2Repository } from "../src/server/p2/repository-core";
import { createJsonFileCollectionStore, defaultP2DataDir } from "../src/server/p2/store/json-file-store";

/** Asks Windows not to sleep until this process exits (SetThreadExecutionState in a helper that waits on our PID). */
function keepAwake(): () => void {
  if (process.platform !== "win32") return () => undefined;
  const command =
    "Add-Type -Name Power -Namespace P2 -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint f);';" +
    ` [P2.Power]::SetThreadExecutionState(0x80000001) | Out-Null; Wait-Process -Id ${process.pid}`;
  const helper = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], { stdio: "ignore", windowsHide: true });
  helper.on("error", () => console.log("Could not keep the machine awake; keep it from sleeping during the run."));
  return () => helper.kill();
}

async function main() {
  const repository = new P2Repository(createJsonFileCollectionStore(defaultP2DataDir()));
  const args = process.argv.slice(2);
  const modeArg = parseRunMode(args.find((a) => a.startsWith("--mode="))?.slice("--mode=".length));
  const baselineRunId = args.find((a) => a.startsWith("--baseline="))?.slice("--baseline=".length);
  const resumeRunId = args.find((a) => a.startsWith("--resume="))?.slice("--resume=".length);
  // targeted_review only: the InspectionNos to reopen.
  const inspectionNos = args.find((a) => a.startsWith("--inspections="))?.slice("--inspections=".length).split(",").filter(Boolean);

  let run;
  if (resumeRunId) {
    run = await resumeP2ScheduleRun(repository, resumeRunId);
    console.log(`Resuming run ${run.runId} for ${run.scheduleDate} (${run.totalInspections} inspections, mode ${run.mode ?? "initial"})`);
  } else {
    const date = args.find((a) => !a.startsWith("--")) ?? (await repository.getSourceManifest())?.scheduleDates[0]?.date;
    if (!date) throw new Error("No schedule date given and none found in the imported source data.");
    run = await createP2ScheduleRun(repository, date, { mode: modeArg, baselineRunId, inspectionNos });
    console.log(`Run ${run.runId} for ${date} (${run.totalInspections} inspections, mode ${run.mode})${run.previousRunId ? `, revising ${run.previousRunId}` : ""}`);
  }
  const releaseAwake = keepAwake();

  let printed = resumeRunId ? run.log.length - 1 : 0;
  const started = Date.now();
  const printNewLog = async () => {
    const current = await repository.getRun(run.runId);
    for (const entry of current?.log.slice(printed) ?? []) {
      console.log(`[${((Date.parse(entry.at) - started) / 1000).toFixed(0).padStart(5)}s] ${entry.message}`);
    }
    printed = current?.log.length ?? printed;
  };
  const timer = setInterval(() => void printNewLog(), 3000);

  const final = await executeP2ScheduleRun(repository, run.runId);
  clearInterval(timer);
  releaseAwake();
  await printNewLog();

  const minutes = ((Date.now() - started) / 60000).toFixed(1);
  console.log(`\nState: ${final.state}${final.errorMessage ? ` — ${final.errorMessage}` : ""} (${minutes} min)`);
  console.log(
    `Tokens: ${final.agent.inputTokens} in (${final.agent.cacheReadInputTokens ?? 0} cached) / ${final.agent.outputTokens} out over ${final.agent.responseCount} responses`,
  );
  if (final.trace) {
    const t = final.trace;
    const sec = (ms: number) => `${(ms / 1000).toFixed(0)}s`;
    console.log(
      `Trace: model ${t.modelRequests} requests / ${sec(t.modelMs)}; tools ${t.toolCalls} calls / ${sec(t.toolMs)} / ${t.toolResponseChars} chars; ` +
        `storage ${sec(t.storageMs)}; retries ${t.retries} (${t.rateLimitWaits} rate-limit) / ${sec(t.retryWaitMs)} waiting; model timeouts ${t.timeouts ?? 0}`,
    );
  }
  if (final.proposal) {
    const p = final.proposal;
    const count = (r: string) => p.assignments.filter((a) => a.result === r).length;
    console.log(`Agent status: ${p.status}`);
    console.log(`Assigned ${count("assigned")}, unassigned ${count("unassigned")}, needs clarification ${count("needs_clarification")}`);
    console.log(`Comparison: ${JSON.stringify(p.comparisonSummary)}`);
    console.log(`Unresolved items: ${p.unresolvedItems.length}; inspectors used: ${p.inspectorSummary.length}`);
  }
  if (final.state !== "completed") process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
