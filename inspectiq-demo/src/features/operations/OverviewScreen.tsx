"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Skeleton } from "@/components/Skeleton";
import { StatusSummaryStrip } from "@/features/operations/StatusSummaryStrip";
import { KpiCardRow } from "@/features/operations/KpiCardRow";
import { LiveOperationsMapPanel } from "@/features/operations/LiveOperationsMapPanel";
import { NeedsAttentionPanel } from "@/features/operations/NeedsAttentionPanel";
import { InspectorCapacityPanel } from "@/features/operations/InspectorCapacityPanel";
import { TodaysProgressChart } from "@/features/operations/TodaysProgressChart";
import { StaleDataBanner } from "@/features/operations/StaleDataBanner";
import { useScenarioStore } from "@/data/scenario-state";
import {
  getActiveInspectorCount,
  getInspectorCapacityRows,
  getLiveMapMarkers,
  getNeedsAttentionAlerts,
  getOverviewKpis,
  getStatusSummary,
  getTodaysProgressSeries,
} from "@/features/operations/selectors";
import { getExceptionCounts, getExceptionRows } from "@/features/exceptions/selectors";

/** Deterministic mount-time delay so the initial skeleton state is real, not instant. */
const LOADING_DURATION_MS = 500;

export function OverviewScreen() {
  const [loading, setLoading] = useState(true);
  const stage = useScenarioStore((state) => state.stage);
  const inspections = useScenarioStore((state) => state.inspections);

  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), LOADING_DURATION_MS);
    return () => clearTimeout(timer);
  }, []);

  const kpis = getOverviewKpis(inspections);
  const exceptionRows = getExceptionRows(stage, inspections);
  const exceptionCounts = getExceptionCounts(exceptionRows);
  const exceptionsCount = exceptionCounts.actionRequired + exceptionCounts.monitoring;
  const summary = getStatusSummary(stage, inspections);
  const alerts = getNeedsAttentionAlerts(stage, inspections);
  const capacityRows = getInspectorCapacityRows(6, stage);
  const mapMarkers = getLiveMapMarkers(stage, inspections);
  const progressBuckets = getTodaysProgressSeries(inspections);
  const activeInspectorCount = getActiveInspectorCount();

  return (
    <div className="mx-auto min-[1600px]:max-w-[1760px]">
      {/* Below 768px, the supervisor Overview isn't optimized yet — the mobile
          inspector experience arrives in its own milestone. */}
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-2 text-center sm:hidden">
        <p className="text-body-strong text-text-primary">
          This screen is designed for wider viewports.
        </p>
        <p className="text-body text-text-secondary">
          The inspector mobile experience is a separate view, coming in a later milestone.
        </p>
      </div>

      <div className="hidden sm:block">
        <StaleDataBanner staleSinceLabel={null} />

        <header className="flex h-16 items-center justify-between">
          <div>
            <h1 className="text-page-title text-text-primary">Inspection operations</h1>
            <p className="text-body text-text-secondary">
              Friday, September 18, 2026 · 7:00 AM operating view
            </p>
          </div>
          <Link
            href="/exceptions"
            className="h-9 rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary flex items-center hover:bg-surface-subtle"
          >
            Review exceptions ({exceptionsCount})
          </Link>
        </header>

        {loading ? (
          <OverviewSkeleton />
        ) : (
          <>
            <StatusSummaryStrip summary={summary} />

            <div className="mt-4">
              <KpiCardRow kpis={kpis} />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_360px]">
              <div className="flex flex-col gap-4">
                <LiveOperationsMapPanel
                  markers={mapMarkers}
                  inspectionsCount={kpis.inspectionsToday}
                  activeInspectorsCount={activeInspectorCount}
                  inspections={inspections}
                  stage={stage}
                />
                <TodaysProgressChart buckets={progressBuckets} />
              </div>
              <div className="flex flex-col gap-4">
                <NeedsAttentionPanel alerts={alerts} />
                <InspectorCapacityPanel rows={capacityRows} />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div>
      <Skeleton className="h-12" />
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-[88px]" />
        ))}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_360px]">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-[350px]" />
          <Skeleton className="h-[180px]" />
        </div>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-[300px]" />
          <Skeleton className="h-[240px]" />
        </div>
      </div>
    </div>
  );
}
