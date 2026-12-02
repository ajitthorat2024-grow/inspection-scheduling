import { NextResponse } from "next/server";
import { P2InputError } from "@/server/p2/repository";

/** Maps P2 input errors to 400 with their message; anything else to a logged 500. */
export function p2ErrorResponse(err: unknown): NextResponse {
  if (err instanceof P2InputError) return NextResponse.json({ error: err.message }, { status: 400 });
  console.error("P2 API error:", err);
  return NextResponse.json({ error: "Unexpected server error." }, { status: 500 });
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    if (typeof body === "object" && body !== null && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new P2InputError("Request body must be a JSON object.");
}
