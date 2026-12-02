import { NextResponse } from "next/server";
import { getInspectiqContainers } from "@/server/cosmos";
import type { Inspector } from "@/types";

/** Add-inspector form submits here; the created document (with Cosmos's
 *  system fields) is returned so the client can drop it straight into
 *  its local roster copy. */
export async function POST(request: Request) {
  const inspector = (await request.json()) as Inspector;
  const { inspectors } = await getInspectiqContainers();
  const { resource } = await inspectors.items.create(inspector);
  return NextResponse.json(resource);
}
