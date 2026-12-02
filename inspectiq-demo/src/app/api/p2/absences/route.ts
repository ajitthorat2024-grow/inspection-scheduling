import { NextResponse } from "next/server";
import { p2ErrorResponse, readJsonBody } from "@/app/api/p2/errors";
import { getP2Repository, P2InputError } from "@/server/p2/repository";

/** Absence entries, optionally for one date. */
export async function GET(request: Request) {
  try {
    const date = new URL(request.url).searchParams.get("date") ?? undefined;
    return NextResponse.json({ absences: await getP2Repository().listAbsences(date) });
  } catch (err) {
    return p2ErrorResponse(err);
  }
}

/** "Mark inspector absent": stored only; the next agent run reads it as input. */
export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    if (typeof body.inspectorId !== "string" || typeof body.date !== "string") {
      throw new P2InputError("inspectorId and date are required.");
    }
    if (body.note !== undefined && body.note !== null && typeof body.note !== "string") {
      throw new P2InputError("note must be a string or null.");
    }
    const absence = await getP2Repository().addAbsence({
      inspectorId: body.inspectorId,
      date: body.date,
      note: (body.note as string | null | undefined) ?? null,
    });
    return NextResponse.json({ absence }, { status: 201 });
  } catch (err) {
    return p2ErrorResponse(err);
  }
}
