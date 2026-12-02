import { NextResponse } from "next/server";
import { getInspectiqContainers } from "@/server/cosmos";
import type { Inspection } from "@/types";

/** Removes an inspector and, mirroring the same rule the client-side store
 *  used before this Cosmos migration, unassigns (not deletes) any
 *  inspection still pointing at them — never leaves a dangling reference. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { inspectors, inspections } = await getInspectiqContainers();

  const { resources: assigned } = await inspections.items
    .query<Inspection>({
      query: "SELECT * FROM c WHERE c.assignedInspector = @id",
      parameters: [{ name: "@id", value: id }],
    })
    .fetchAll();

  const unassigned: Inspection[] = [];
  for (const inspection of assigned) {
    const updated: Inspection = { ...inspection, assignedInspector: null, status: "Unassigned" };
    await inspections.item(inspection.id, inspection.id).replace(updated);
    unassigned.push(updated);
  }

  await inspectors.item(id, id).delete();

  return NextResponse.json({ removedId: id, unassignedInspections: unassigned });
}
