import { NextResponse } from "next/server";
import { p2ErrorResponse } from "@/app/api/p2/errors";
import { requestRunStop } from "@/server/p2/agent/scheduling-agent";
import { getP2Repository } from "@/server/p2/repository";
import { toRunSummary } from "@/server/p2/run-summary";

/** Supervisor "Stop": halts a running agent; nothing further is processed and no proposal is saved. */
export async function POST(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const run = await requestRunStop(getP2Repository(), runId);
    return NextResponse.json({ run: toRunSummary(run) });
  } catch (err) {
    return p2ErrorResponse(err);
  }
}
