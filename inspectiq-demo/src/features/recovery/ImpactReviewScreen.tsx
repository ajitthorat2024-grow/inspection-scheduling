"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { OctagonAlert } from "lucide-react";
import { FullCountyMap } from "@/features/map/FullCountyMap";
import type { MapMarker } from "@/types";
import { StickyFooterLayout } from "@/components/StickyFooterLayout";
import { DecisionStepper } from "@/features/recovery/DecisionStepper";
import { RECOVERY_PLAN_ID, useScenarioStore } from "@/data/scenario-state";
import { DEMO_SCHEDULING_POLICY } from "@/data/scheduling-policy";
import { DISTRICT_CENTERS } from "@/data/districts";
import {
  getAffectedInspectionRows,
  getDisruptedInspector,
  getDistrictCapacityReductionPercent,
  getImpactSummary,
  getNearestQualifiedInspectorNames,
} from "@/features/recovery/selectors";
import { DISTRICT_LABELS } from "@/types";

const MAP_MAX_OFFSET = 0.025;
function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
function projectToDistrict(district: keyof typeof DISTRICT_CENTERS, latitude: number, longitude: number) {
  const center = DISTRICT_CENTERS[district];
  return {
    relX: clamp01(0.5 + (longitude - center.longitude) / (2 * MAP_MAX_OFFSET)),
    relY: clamp01(0.5 - (latitude - center.latitude) / (2 * MAP_MAX_OFFSET)),
  };
}

const GENERATION_STEPS = ["Checking eligibility", "Evaluating routes", "Comparing impact"];

export function ImpactReviewScreen() {
  const router = useRouter();
  const recordAuditEvent = useScenarioStore((s) => s.recordAuditEvent);
  const inspections = useScenarioStore((s) => s.inspections);
  const stage = useScenarioStore((s) => s.stage);
  const [generating, setGenerating] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  const inspector = getDisruptedInspector();
  const summary = getImpactSummary();
  const rows = getAffectedInspectionRows();
  const nearestQualified = getNearestQualifiedInspectorNames();
  const districtReduction = getDistrictCapacityReductionPercent();

  const markers: MapMarker[] = rows.map((row) => {
    const { relX, relY } = projectToDistrict(row.district, row.latitude, row.longitude);
    return {
      id: row.id,
      district: row.district,
      kind: "inspection",
      relX,
      relY,
      colorToken: row.risk === "At risk" ? "warning" : row.risk === "Unassigned" ? "danger" : "border-strong",
      shape: row.risk === "On track" ? "circle" : "diamond",
      label: `${row.permitNumber} · ${row.typeName}`,
    };
  });

  function handleGenerate() {
    setGenerating(true);
    setStepIndex(0);

    const stepDelayMs = 500;
    GENERATION_STEPS.forEach((_, i) => {
      setTimeout(() => setStepIndex(i + 1), stepDelayMs * (i + 1));
    });

    setTimeout(() => {
      useScenarioStore.getState().setStage("IMPACT_CALCULATED");
      recordAuditEvent({
        timestamp: "2026-09-18T07:06:18",
        actor: "InspectIQ",
        action: `Recovery plan ${RECOVERY_PLAN_ID} generated`,
        objectType: "RecoveryPlan",
        objectId: RECOVERY_PLAN_ID,
        before: null,
        after: null,
        reason: `${summary.affectedCount} inspections affected by ${inspector.name}'s absence.`,
      });
      useScenarioStore.getState().setStage("RECOVERY_OPTIONS");
      router.push(`/recovery/${RECOVERY_PLAN_ID}/options`);
    }, stepDelayMs * (GENERATION_STEPS.length + 1));
  }

  const footer = (
    <>
      <p className="text-body text-text-secondary">
        Impact analysis uses {DEMO_SCHEDULING_POLICY.label} {DEMO_SCHEDULING_POLICY.version}.{" "}
        <button type="button" className="text-primary hover:underline">
          View policy
        </button>
      </p>
      <div className="flex items-center gap-2">
        <Link
          href="/operations"
          className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
        >
          Return to operations
        </Link>
        <button
          type="button"
          onClick={handleGenerate}
          disabled={generating}
          className="flex h-9 items-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-80"
        >
          {generating
            ? stepIndex < GENERATION_STEPS.length
              ? `${GENERATION_STEPS[stepIndex]}…`
              : "Generating options…"
            : "Generate recovery options"}
        </button>
      </div>
    </>
  );

  return (
    <StickyFooterLayout footer={footer}>
      <div>
        <p className="text-metadata text-text-muted">
          <Link href="/operations" className="hover:text-primary hover:underline">
            Live operations
          </Link>{" "}
          / Recovery {RECOVERY_PLAN_ID}
        </p>

        <div className="mt-1 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-page-title text-text-primary">Inspector absence: impact review</h1>
            <p className="text-body text-text-secondary">
              {inspector.name} is unavailable for the remainder of September 18.
            </p>
          </div>
          <span className="mt-1 inline-flex h-[22px] shrink-0 items-center rounded-full bg-danger-bg px-2 text-[11px] font-[650] text-danger">
            Decision required
          </span>
        </div>

        <div className="mt-3">
          <DecisionStepper currentStep={1} />
        </div>

        <div className="mt-3 flex items-start gap-3 rounded-lg border border-border bg-surface px-4 py-3">
          <span className="mt-0.5 h-full w-[3px] self-stretch rounded-full bg-danger" />
          <OctagonAlert size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-danger" />
          <div>
            <p className="text-body-strong text-text-primary">
              {summary.affectedCount} inspections no longer have an available inspector
            </p>
            <p className="text-body text-text-secondary">
              {summary.windowsAtRiskCount} appointment window{summary.windowsAtRiskCount === 1 ? "" : "s"} at
              risk, including 1 final occupancy inspection.
            </p>
            <p className="text-metadata text-text-muted">Detected 7:05 AM · Inspector availability feed</p>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-5 gap-3">
          <MetricCard label="Affected inspections" value={summary.affectedCount} />
          <MetricCard label="Work remaining" value={summary.workRemainingLabel} />
          <MetricCard label="Existing travel" value={`${summary.existingTravelMinutes} min`} />
          <MetricCard label="Windows at risk" value={summary.windowsAtRiskCount} />
          <MetricCard label="High priority" value={summary.highPriorityCount} />
        </div>

        <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-[60%_minmax(0,1fr)]">
          <div className="rounded-lg border border-border bg-surface">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <span className="text-panel-title text-text-primary">Affected inspections</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-surface-subtle">
                  <tr className="text-table-header text-text-muted">
                    <th className="px-3 py-2">Priority</th>
                    <th className="px-3 py-2">Permit / inspection</th>
                    <th className="px-3 py-2">Address</th>
                    <th className="px-3 py-2">Window</th>
                    <th className="px-3 py-2">Duration</th>
                    <th className="px-3 py-2">Risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((row) => (
                    <tr key={row.id} className="text-table-cell text-text-primary hover:bg-surface-subtle">
                      <td className="px-3 py-2">{row.priority}</td>
                      <td className="px-3 py-2">
                        <div>{row.permitNumber}</div>
                        <div className="text-metadata text-text-muted">{row.typeName}</div>
                      </td>
                      <td className="px-3 py-2">
                        <div>{row.address}</div>
                        <div className="text-metadata text-text-muted">{DISTRICT_LABELS[row.district]}</div>
                      </td>
                      <td className="px-3 py-2">{row.windowLabel}</td>
                      <td className="px-3 py-2">{row.durationMinutes} min</td>
                      <td className="px-3 py-2">
                        <span
                          className={
                            row.risk === "At risk"
                              ? "text-warning"
                              : row.risk === "Unassigned"
                                ? "text-danger"
                                : "text-text-secondary"
                          }
                        >
                          {row.risk}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex h-[260px] flex-col rounded-lg border border-border bg-surface">
              <div className="border-b border-border px-4 py-3">
                <span className="text-panel-title text-text-primary">Geographic impact</span>
              </div>
              <div className="flex-1 p-2">
                <FullCountyMap
                  markers={markers}
                  inspections={inspections}
                  stage={stage}
                  showLegend={false}
                  showZoomControls={false}
                  showNorthIndicator={false}
                />
              </div>
            </div>
            <div className="rounded-lg border border-border bg-surface px-4 py-3">
              <p className="text-body text-text-secondary">
                {DISTRICT_LABELS[inspector.homeDistrict]} district capacity reduced {districtReduction}%
              </p>
              <p className="mt-1 text-body text-text-secondary">
                Nearest qualified available inspectors: {nearestQualified.join(", ")}
              </p>
            </div>
          </div>
        </div>
      </div>
    </StickyFooterLayout>
  );
}

function MetricCard({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex h-20 flex-col justify-center rounded-lg border border-border bg-surface px-4">
      <span className="text-label text-text-secondary">{label}</span>
      <span className="text-panel-title text-text-primary">{value}</span>
    </div>
  );
}
