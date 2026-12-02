import { after, NextResponse } from "next/server";
import { p2ErrorResponse, readJsonBody } from "@/app/api/p2/errors";
import { createP2ScheduleRun, executeP2ScheduleRun, parseRunMode, reconcileInterruptedRuns } from "@/server/p2/agent/scheduling-agent";
import { getP2Repository, P2InputError } from "@/server/p2/repository";
import { toRunSummary } from "@/server/p2/run-summary";
import { assertInitialScheduleAllowed } from "@/server/p2/absence-recovery";

/** Run history for a date (or all dates), newest first. */
export async function GET(request: Request) {
  try {
    const date = new URL(request.url).searchParams.get("date") ?? undefined;
    const repository = getP2Repository();
    await reconcileInterruptedRuns(repository, date);
    return NextResponse.json({ runs: (await repository.listRuns(date)).map(toRunSummary) });
  } catch (err) {
    return p2ErrorResponse(err);
  }
}

/**
 * "Create proposed schedule": records a run and starts the Foundry agent in
 * the background (it takes minutes). Poll GET /api/p2/runs/[runId] for progress.
 */
export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    if (typeof body.date !== "string") throw new P2InputError("date is required (YYYY-MM-DD).");
    const repository = getP2Repository();
    // The portal must say which run it wants: an absence action can never silently become a full-day run.
    const mode = parseRunMode(body.mode);
    if (!mode) throw new P2InputError('mode is required: "initial_schedule" or "absence_recovery".');
    if (body.baselineRunId !== undefined && typeof body.baselineRunId !== "string") throw new P2InputError("baselineRunId must be a string.");
    // Never re-plan a day that already has a finalised proposal unless the supervisor explicitly asked for it.
    if (mode === "initial") await assertInitialScheduleAllowed(repository, body.date, body.replan === true);
    const run = await createP2ScheduleRun(repository, body.date, { mode, baselineRunId: body.baselineRunId });
    after(() => executeP2ScheduleRun(repository, run.runId));
    return NextResponse.json({ run: toRunSummary(run) }, { status: 202 });
  } catch (err) {
    return p2ErrorResponse(err);
  }
}
