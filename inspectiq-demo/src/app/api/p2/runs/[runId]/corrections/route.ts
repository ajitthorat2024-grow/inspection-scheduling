import { after, NextResponse } from "next/server";
import { p2ErrorResponse, readJsonBody } from "@/app/api/p2/errors";
import { createP2ScheduleRun, executeP2ScheduleRun } from "@/server/p2/agent/scheduling-agent";
import { getP2Repository, P2InputError } from "@/server/p2/repository";
import { toRunSummary } from "@/server/p2/run-summary";

const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * A supervisor corrects the source data of one inspection that failed the
 * data-quality check. The correction is recorded (the imported rows are not
 * changed) and the scheduling agent then re-schedules ONLY that inspection in a
 * targeted review of this proposal; every other decision is carried forward
 * unchanged. The result is a new proposal awaiting supervisor approval. Nothing
 * is sent to Accela.
 */
export async function POST(request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const body = await readJsonBody(request);
    if (typeof body.values !== "object" || body.values === null || Array.isArray(body.values)) throw new P2InputError("values must be an object of corrected fields.");
    const repository = getP2Repository();
    const correction = await repository.saveSourceCorrection({
      runId,
      inspectionNo: str(body.inspectionNo),
      values: body.values as Record<string, unknown>,
      reason: str(body.reason),
      supervisor: str(body.supervisor),
      actedAt: str(body.actedAt),
    });
    let run;
    try {
      run = await createP2ScheduleRun(repository, correction.scheduleDate, { mode: "targeted_review", baselineRunId: runId, inspectionNos: [correction.inspectionNo] });
    } catch (err) {
      // The re-schedule could not start: the correction is withdrawn so nothing is left half done.
      await repository.removeSourceCorrection(correction.id);
      throw err;
    }
    await repository.setCorrectionReviewRun(correction.id, run.runId);
    after(() => executeP2ScheduleRun(repository, run.runId));
    return NextResponse.json({ correction: { ...correction, reviewRunId: run.runId }, run: toRunSummary(run) }, { status: 202 });
  } catch (err) {
    return p2ErrorResponse(err);
  }
}
