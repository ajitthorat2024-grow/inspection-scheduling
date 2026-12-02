import { NextResponse } from "next/server";
import { p2ErrorResponse, readJsonBody } from "@/app/api/p2/errors";
import { findSavedExplanation, getOrCreateExplanation } from "@/server/p2/explanations/explanation-service";
import { createFoundryExplanationModel } from "@/server/p2/explanations/foundry-explanation-model";
import { getP2Repository, P2InputError } from "@/server/p2/repository";

/** Saved explanation for one decision, if any. Never calls a model. */
export async function GET(request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const inspectionNo = new URL(request.url).searchParams.get("inspectionNo");
    if (!inspectionNo) throw new P2InputError("inspectionNo is required.");
    const explanation = await findSavedExplanation(getP2Repository(), { runId, inspectionNo });
    return explanation ? NextResponse.json({ explanation, cached: true }) : NextResponse.json({ explanation: null }, { status: 404 });
  } catch (err) {
    return p2ErrorResponse(err);
  }
}

/**
 * "Why?" — supervisor-requested explanation of one saved decision. Returns the
 * saved one when it exists; otherwise the read-only Explanation Agent writes
 * one. It never changes a schedule, approval, or publish state.
 */
export async function POST(request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const body = await readJsonBody(request);
    if (typeof body.inspectionNo !== "string" || !body.inspectionNo) throw new P2InputError("inspectionNo is required.");
    const repository = getP2Repository();
    const saved = await findSavedExplanation(repository, { runId, inspectionNo: body.inspectionNo });
    if (saved) return NextResponse.json({ explanation: saved, cached: true });
    const result = await getOrCreateExplanation(repository, createFoundryExplanationModel(), { runId, inspectionNo: body.inspectionNo });
    return NextResponse.json(result, { status: result.cached ? 200 : 201 });
  } catch (err) {
    return p2ErrorResponse(err);
  }
}
