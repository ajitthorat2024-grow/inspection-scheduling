import { NextResponse } from "next/server";
import { p2ErrorResponse } from "@/app/api/p2/errors";
import { reconcileInterruptedRuns } from "@/server/p2/agent/scheduling-agent";
import { getP2Repository } from "@/server/p2/repository";

/** Full run: progress log, the agent's saved draft, and its final proposal once finalised. */
export async function GET(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const repository = getP2Repository();
    await reconcileInterruptedRuns(repository);
    const run = await repository.getRun(runId);
    if (!run) return NextResponse.json({ error: `Unknown run "${runId}".` }, { status: 404 });
    return NextResponse.json({ run, decisions: await repository.listDecisions(runId) });
  } catch (err) {
    return p2ErrorResponse(err);
  }
}
