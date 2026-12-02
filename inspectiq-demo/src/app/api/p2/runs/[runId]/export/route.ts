import { NextResponse } from "next/server";
import { p2ErrorResponse } from "@/app/api/p2/errors";
import { applyInterventions, buildInterventionQueue } from "@/features/p2/interventions";
import { getP2Repository } from "@/server/p2/repository";
import { buildScheduleWorkbook, exportFileName, loadProposalStatusContext } from "@/server/p2/schedule-export";

/** Downloads the run's schedule as an .xlsx laid out like the client's daily inspection report. */
export async function GET(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const repository = getP2Repository();
    const run = await repository.getRun(runId);
    if (!run?.proposal) return NextResponse.json({ error: `No finalised proposal for run "${runId}".` }, { status: 404 });
    const [inspections, inspectors, approval] = await Promise.all([
      repository.getInspectionsForDate(run.scheduleDate),
      repository.getKnownInspectors(),
      loadProposalStatusContext(repository, run),
    ]);
    // Supervisor actions shown on top of the agent's proposal (the stored proposal is unchanged).
    const facts = await repository.interventionFacts(run);
    const file = await buildScheduleWorkbook({
      run: applyInterventions(run, facts.interventions).run,
      interventionItems: buildInterventionQueue(facts),
      inspections,
      inspectorNames: Object.fromEntries(inspectors.map((i) => [i.inspectorId, i.inspectorName])),
      ...approval,
    });
    return new NextResponse(new Uint8Array(file), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${exportFileName()}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return p2ErrorResponse(err);
  }
}
