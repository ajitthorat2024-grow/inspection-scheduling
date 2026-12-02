import { NextResponse } from "next/server";
import { getInspectiqContainers } from "@/server/cosmos";
import { recordPermitInspectionResult } from "@/server/cosmos-piip";
import type { Inspection } from "@/types";

interface CompleteBody {
  outcome: "Pass" | "PartialPass" | "Fail";
  notes: string;
}

/**
 * Mobile inspector's "Review and complete" writes here. Marks the
 * inspection Completed in InspectIQ's own "inspectiq" Cosmos database (the
 * source of truth for every other screen in this app), then, separately,
 * also records the same outcome/notes against the real permit record in
 * the shared "piip" database's "permittable" container, matched by the
 * inspection's real permit_number.
 *
 * The PIIP write is best-effort: InspectIQ's synthetic permit numbers and
 * PIIP's real ones are two unrelated datasets, so "no matching PIIP
 * record" is an expected, common outcome, not a failure — and even a
 * genuine error there must never block the InspectIQ completion itself,
 * which every other screen in this demo depends on.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await request.json()) as CompleteBody;
  const { inspections } = await getInspectiqContainers();

  const { resource: existing } = await inspections.item(id, id).read<Inspection>();
  if (!existing) {
    return NextResponse.json({ error: `Unknown inspection id: ${id}` }, { status: 404 });
  }

  const updated: Inspection = { ...existing, status: "Completed" };
  const { resource } = await inspections.item(id, id).replace(updated);

  let piipUpdated = false;
  try {
    const result = await recordPermitInspectionResult(existing.permitNumber, body.outcome, body.notes);
    piipUpdated = result.updated;
  } catch (err) {
    console.error(`Failed to record result on PIIP permit ${existing.permitNumber}:`, err);
  }

  return NextResponse.json({ inspection: resource, outcome: body.outcome, notes: body.notes, piipUpdated });
}
