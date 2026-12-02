import { NextResponse } from "next/server";
import { p2ErrorResponse, readJsonBody } from "@/app/api/p2/errors";
import { buildInterventionQueue, openInterventionCount } from "@/features/p2/interventions";
import { getP2Repository, P2InputError } from "@/server/p2/repository";

/** The proposal's Intervention Required queue (read-only). */
export async function GET(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const repository = getP2Repository();
    const run = await repository.getRun(runId);
    if (!run) throw new P2InputError(`Unknown run "${runId}".`);
    const items = buildInterventionQueue(await repository.interventionFacts(run));
    return NextResponse.json({ items, open: openInterventionCount(items) });
  } catch (err) {
    return p2ErrorResponse(err);
  }
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const optional = (v: unknown) => (typeof v === "string" ? v : null);

/**
 * Records a supervisor action on one intervention item (a human override, not
 * an agent decision). With `dryRun: true` it only checks the entry and returns
 * the safety conditions it would override, for the confirmation step. It never
 * changes the agent's proposal and never updates Accela.
 */
export async function POST(request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const body = await readJsonBody(request);
    const result = await getP2Repository().saveSupervisorIntervention(
      {
        runId,
        inspectionNo: str(body.inspectionNo),
        action: str(body.action),
        reason: str(body.reason),
        actedAt: str(body.actedAt),
        supervisor: str(body.supervisor),
        inspectorId: optional(body.inspectorId),
        proposedDate: optional(body.proposedDate),
        startTime: optional(body.startTime),
        endTime: optional(body.endTime),
        exceptionReason: optional(body.exceptionReason),
      },
      { dryRun: body.dryRun === true },
    );
    return NextResponse.json(result, { status: body.dryRun === true ? 200 : 201 });
  } catch (err) {
    return p2ErrorResponse(err);
  }
}
