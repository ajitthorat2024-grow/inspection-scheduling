import { NextResponse } from "next/server";
import { getInspectiqContainers } from "@/server/cosmos";
import type { Inspection, Inspector } from "@/types";

/** Hydration endpoint: the current, real inspector roster and inspection
 *  list as stored in Cosmos — replacing the app's static seed data as the
 *  client's source of truth on load. */
export async function GET() {
  const { inspectors, inspections } = await getInspectiqContainers();
  const [inspectorResult, inspectionResult] = await Promise.all([
    inspectors.items.query<Inspector>("SELECT * FROM c").fetchAll(),
    inspections.items.query<Inspection>("SELECT * FROM c").fetchAll(),
  ]);
  return NextResponse.json({
    inspectors: inspectorResult.resources,
    inspections: inspectionResult.resources,
  });
}
