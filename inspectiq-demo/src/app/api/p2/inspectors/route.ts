import { NextResponse } from "next/server";
import { p2ErrorResponse } from "@/app/api/p2/errors";
import { getP2Repository } from "@/server/p2/repository";

/** Every inspector ID in the source sheets, for the "Mark inspector absent" picker. */
export async function GET() {
  try {
    return NextResponse.json({ inspectors: await getP2Repository().getKnownInspectors() });
  } catch (err) {
    return p2ErrorResponse(err);
  }
}
