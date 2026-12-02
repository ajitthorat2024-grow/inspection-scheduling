import { InspectorsScreen } from "@/features/p2/InspectorsScreen";
import { buildInspectorRows } from "@/features/p2/inspectors-view";
import { schedulingWindow } from "@/server/p2/business-days";
import { getP2Repository } from "@/server/p2/repository";
import { loadP2ViewContext, type P2SearchParams } from "@/server/p2/view-context";

export const dynamic = "force-dynamic";

export default async function P2InspectorsPage({ searchParams }: { searchParams: Promise<P2SearchParams> }) {
  const params = await searchParams;
  const repository = getP2Repository();
  const ctx = await loadP2ViewContext(repository, params);
  const [known, disciplines, districts, allAbsences, assumptions] = await Promise.all([
    repository.getKnownInspectors(),
    repository.getInspectorDisciplines(),
    repository.getInspectorDistricts(),
    repository.listAbsences(),
    repository.getPocAssumptions(),
  ]);
  const windowDays = ctx.date ? [ctx.date, ...schedulingWindow(ctx.date).searchDays] : [];
  const rows = buildInspectorRows({
    run: ctx.run,
    scheduleDate: ctx.date,
    known,
    disciplines,
    districts,
    absences: allAbsences.filter((a) => windowDays.includes(a.date)),
    shiftStart: assumptions?.shiftStart ?? "08:00",
    shiftEnd: assumptions?.shiftEnd ?? "17:00",
  });
  const q = Array.isArray(params.q) ? params.q[0] : params.q;
  return <InspectorsScreen rows={rows} scheduleDate={ctx.date} runId={ctx.run?.runId ?? null} query={q ?? ""} />;
}
