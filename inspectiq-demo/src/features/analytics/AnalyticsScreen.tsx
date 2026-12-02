"use client";

import { useMemo, useState } from "react";
import { DISTRICT_LABELS } from "@/types";
import { useScenarioStore } from "@/data/scenario-state";
import {
  ServiceWindowComplianceChart,
  TravelByDistrictChart,
  InspectionVolumeByTradeChart,
  InspectorUtilizationChart,
} from "@/features/analytics/AnalyticsCharts";
import {
  getAnalyticsKpis,
  getDistrictMetricsRows,
  getInspectionVolumeByTrade,
  getInspectorUtilizationDistribution,
  getServiceWindowComplianceHistory,
  getTravelByDistrict,
} from "@/features/analytics/selectors";

export function AnalyticsScreen() {
  const stage = useScenarioStore((state) => state.stage);
  const inspections = useScenarioStore((state) => state.inspections);
  const selectedStrategyId = useScenarioStore((state) => state.selectedStrategyId);

  const kpis = useMemo(
    () => getAnalyticsKpis(stage, inspections, selectedStrategyId),
    [stage, inspections, selectedStrategyId],
  );
  const districtRows = useMemo(() => getDistrictMetricsRows(inspections), [inspections]);
  const compliance = useMemo(() => getServiceWindowComplianceHistory(inspections), [inspections]);
  const travelByDistrict = useMemo(() => getTravelByDistrict(), []);
  const volumeByTrade = useMemo(() => getInspectionVolumeByTrade(inspections), [inspections]);
  const utilizationDistribution = useMemo(() => getInspectorUtilizationDistribution(), []);

  return (
    <div className="mx-auto min-[1600px]:max-w-[1760px]">
      <header className="flex h-16 items-center justify-between">
        <div>
          <h1 className="text-page-title text-text-primary">Operations analytics</h1>
          <p className="text-body text-text-secondary">
            Illustrative metrics calculated from synthetic demo data. Last 30 demo days.
          </p>
        </div>
        <span className="inline-flex h-[26px] items-center rounded-full bg-neutral-bg px-2.5 text-[12px] font-[650] text-text-secondary">
          DEMO DATA
        </span>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="On-time inspection rate"
          value={`${kpis.onTimeRatePercent}%`}
          basis="Inspections not At risk, Delayed, or Unassigned, divided by today's total."
        />
        <KpiCard
          label="Same-day recovery rate"
          value={`${kpis.sameDayRecoveryRatePercent}%`}
          basis={kpis.sameDayRecoveryBasis}
        />
        <KpiCard
          label="Average travel / inspector"
          value={`${kpis.averageTravelMinutesPerInspector} min`}
          basis="Average of each on-duty inspector's assigned travel minutes today."
        />
        <KpiCard
          label="Inspection utilization"
          value={`${kpis.averageUtilizationPercent}%`}
          basis="Average of each on-duty inspector's utilization today."
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ServiceWindowComplianceChart data={compliance} />
        <TravelByDistrictChart data={travelByDistrict} />
        <InspectionVolumeByTradeChart data={volumeByTrade} />
        <InspectorUtilizationChart data={utilizationDistribution} />
      </div>

      <div className="mt-4">
        <p className="text-panel-title text-text-primary">Operational metrics by city</p>
        <div className="mt-2 overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full min-w-[900px] text-left">
            <thead>
              <tr className="h-9 border-b border-border text-metadata text-text-muted">
                <th className="px-3 font-semibold">City</th>
                <th className="px-3 text-right font-semibold">Inspection volume</th>
                <th className="px-3 text-right font-semibold">On-time rate</th>
                <th className="px-3 text-right font-semibold">Avg. travel</th>
                <th className="px-3 text-right font-semibold">Avg. utilization</th>
                <th className="px-3 text-right font-semibold">Reassignment rate</th>
                <th className="px-3 text-right font-semibold">Backlog</th>
              </tr>
            </thead>
            <tbody>
              {districtRows.map((row) => (
                <tr key={row.district} className="h-11 border-b border-border last:border-b-0">
                  <td className="px-3 text-body-strong text-text-primary">{DISTRICT_LABELS[row.district]}</td>
                  <td className="px-3 text-right text-body text-text-secondary">{row.inspectionVolume}</td>
                  <td className="px-3 text-right text-body text-text-secondary">{row.onTimeRatePercent}%</td>
                  <td className="px-3 text-right text-body text-text-secondary">{row.averageTravelMinutes} min</td>
                  <td className="px-3 text-right text-body text-text-secondary">{row.averageUtilizationPercent}%</td>
                  <td className="px-3 text-right text-body text-text-secondary">{row.reassignmentRatePercent}%</td>
                  <td className="px-3 text-right text-body text-text-secondary">{row.backlog}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function KpiCard({ label, value, basis }: { label: string; value: string; basis: string }) {
  const [showBasis, setShowBasis] = useState(false);
  return (
    <div className="rounded-lg border border-border bg-surface px-4 py-3 shadow-[var(--shadow-card)]">
      <p className="text-label text-text-secondary">{label}</p>
      <p className="text-page-title mt-1 text-text-primary">{value}</p>
      <button
        type="button"
        onClick={() => setShowBasis((v) => !v)}
        className="mt-1 text-metadata font-semibold text-primary hover:underline"
      >
        How calculated
      </button>
      {showBasis && <p className="mt-1 text-metadata text-text-muted">{basis}</p>}
    </div>
  );
}
