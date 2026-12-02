import { KpiCard } from "@/components/KpiCard";
import type { OverviewKpis } from "@/features/operations/selectors";

interface KpiCardRowProps {
  kpis: OverviewKpis;
}

export function KpiCardRow({ kpis }: KpiCardRowProps) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      <KpiCard label="Inspections today" value={kpis.inspectionsToday} />
      <KpiCard label="Completed" value={kpis.completed} />
      <KpiCard label="In progress" value={kpis.inProgress} />
      <KpiCard label="At risk" value={kpis.atRisk} href="/exceptions?status=at-risk" />
      <KpiCard label="Unassigned" value={kpis.unassigned} href="/schedule?assignment=unassigned" />
      <KpiCard label="Average utilization" value={`${kpis.averageUtilization}%`} />
    </div>
  );
}
