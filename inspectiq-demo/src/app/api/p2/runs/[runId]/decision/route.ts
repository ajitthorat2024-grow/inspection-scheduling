import { NextResponse } from "next/server";
import { p2ErrorResponse, readJsonBody } from "@/app/api/p2/errors";
import { getP2Repository, P2InputError } from "@/server/p2/repository";

/**
 * Supervisor approve/reject of a finalised proposal. Records the review in
 * p2_supervisor_decisions only — it never updates Accela or any schedule.
 */
export async function POST(request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const body = await readJsonBody(request);
    if (body.decision !== "approved" && body.decision !== "rejected") {
      throw new P2InputError('decision must be "approved" or "rejected".');
    }
    if (body.note !== undefined && body.note !== null && typeof body.note !== "string") {
      throw new P2InputError("note must be a string or null.");
    }
    const decision = await getP2Repository().saveSupervisorDecision({
      runId,
      decision: body.decision,
      note: (body.note as string | null | undefined) ?? null,
    });
    return NextResponse.json({ decision }, { status: 201 });
  } catch (err) {
    return p2ErrorResponse(err);
  }
}
