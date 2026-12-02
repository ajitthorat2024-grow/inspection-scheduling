import { NextResponse } from "next/server";
import { getInspectiqContainers } from "@/server/cosmos";
import { sendMail } from "@/server/graph-mail";
import { getInspectionType } from "@/data/inspection-types";
import { formatClockTime } from "@/lib/format";
import { DISTRICT_LABELS } from "@/types";
import type { Inspection, Inspector } from "@/types";

interface AssignBody {
  inspectorId: string | null;
}

function inspectionTypeName(inspection: Inspection): string {
  try {
    return getInspectionType(inspection.inspectionType).name;
  } catch {
    return inspection.inspectionType;
  }
}

function buildAssignmentEmailBody(inspection: Inspection, inspector: Inspector): string {
  return [
    `${inspector.name}, you've been assigned an inspection on the InspectIQ schedule.`,
    "",
    `Inspection: ${inspectionTypeName(inspection)}`,
    `Permit: ${inspection.permitNumber}`,
    `Address: ${inspection.address}, ${DISTRICT_LABELS[inspection.district]}`,
    `Service window: ${formatClockTime(inspection.serviceWindowStart)}–${formatClockTime(inspection.serviceWindowEnd)}`,
    `Applicant: ${inspection.applicant}`,
    "",
    "This is a demo notification from InspectIQ.",
  ].join("\n");
}

/**
 * Schedule screen's drag-and-drop reassignment writes here, so a manual
 * change is durable in Cosmos like every other schedule mutation — not just
 * held in the browser tab's own state. Assigning an inspector always moves
 * the inspection to Scheduled; clearing the assignment moves it back to
 * Unassigned, mirroring the same rule already used by the recovery-plan and
 * emergency-insertion flows.
 *
 * When an inspector is actually assigned (never on unassign), also sends a
 * real notification email via Microsoft Graph to that inspector's mailbox.
 * The email is best-effort: a Graph failure is logged but never blocks the
 * schedule change itself, same as the PIIP sync in the complete route.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { inspectorId } = (await request.json()) as AssignBody;
  const { inspections, inspectors } = await getInspectiqContainers();

  const { resource: existing } = await inspections.item(id, id).read<Inspection>();
  if (!existing) {
    return NextResponse.json({ error: `Unknown inspection id: ${id}` }, { status: 404 });
  }

  const updated: Inspection = {
    ...existing,
    assignedInspector: inspectorId,
    status: inspectorId ? "Scheduled" : "Unassigned",
  };
  const { resource } = await inspections.item(id, id).replace(updated);

  let emailSent = false;
  if (inspectorId) {
    try {
      const { resource: inspector } = await inspectors.item(inspectorId, inspectorId).read<Inspector>();
      if (inspector?.email) {
        await sendMail({
          to: inspector.email,
          subject: `Inspection assigned: ${existing.permitNumber}`,
          body: buildAssignmentEmailBody(updated, inspector),
        });
        emailSent = true;
      }
    } catch (err) {
      console.error(`Failed to send assignment email for inspection ${id}:`, err);
    }
  }

  return NextResponse.json({ inspection: resource, emailSent });
}
