import { NextResponse } from "next/server";
import { p2ErrorResponse } from "@/app/api/p2/errors";
import { getP2Repository } from "@/server/p2/repository";

/** Removes an absence entry. Runs that already used it keep their own snapshot. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const removed = await getP2Repository().removeAbsence(id);
    if (!removed) return NextResponse.json({ error: `Unknown absence "${id}".` }, { status: 404 });
    return NextResponse.json({ removedId: id });
  } catch (err) {
    return p2ErrorResponse(err);
  }
}
