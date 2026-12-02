"use client";

import { useState } from "react";
import { FullCountyMap } from "@/features/map/FullCountyMap";
import { DISTRICT_CENTERS } from "@/data/districts";
import type { AssignmentChange, MapMarker, RecoveryStrategy } from "@/types";
import { INSPECTIONS } from "@/data/inspections";
import { INSPECTORS } from "@/data/inspectors";
import { useScenarioStore } from "@/data/scenario-state";

const MAX_OFFSET = 0.025;
function clamp01(v: number) {
  return Math.min(1, Math.max(0, v));
}
function project(districtId: keyof typeof DISTRICT_CENTERS, lat: number, lng: number) {
  const c = DISTRICT_CENTERS[districtId];
  return {
    relX: clamp01(0.5 + (lng - c.longitude) / (2 * MAX_OFFSET)),
    relY: clamp01(0.5 - (lat - c.latitude) / (2 * MAX_OFFSET)),
  };
}

const INSPECTOR_COLOR_CYCLE = ["success", "primary", "warning", "danger"];

interface RouteImpactTabProps {
  strategy: RecoveryStrategy;
  assignments: AssignmentChange[];
}

export function RouteImpactTab({ strategy, assignments }: RouteImpactTabProps) {
  const [view, setView] = useState<"before" | "proposed">("proposed");
  const inspections = useScenarioStore((s) => s.inspections);
  const stage = useScenarioStore((s) => s.stage);

  const beforeMarkers: MapMarker[] = assignments.map((a) => {
    const inspection = INSPECTIONS.find((i) => i.id === a.inspectionId)!;
    const { relX, relY } = project(inspection.district, inspection.latitude, inspection.longitude);
    return {
      id: inspection.id,
      district: inspection.district,
      kind: "inspection",
      relX,
      relY,
      colorToken: "border-strong",
      shape: "circle",
      label: `${inspection.permitNumber} (before)`,
    };
  });

  const colorByInspector = new Map<string, string>();
  let colorIndex = 0;
  const proposedMarkers: MapMarker[] = assignments
    .filter((a) => a.newInspectorId)
    .map((a) => {
      const inspection = INSPECTIONS.find((i) => i.id === a.inspectionId)!;
      if (!colorByInspector.has(a.newInspectorId!)) {
        colorByInspector.set(a.newInspectorId!, INSPECTOR_COLOR_CYCLE[colorIndex % INSPECTOR_COLOR_CYCLE.length]);
        colorIndex += 1;
      }
      const inspector = INSPECTORS.find((i) => i.id === a.newInspectorId)!;
      const { relX, relY } = project(inspection.district, inspection.latitude, inspection.longitude);
      return {
        id: inspection.id,
        district: inspection.district,
        kind: "inspection",
        relX,
        relY,
        colorToken: colorByInspector.get(a.newInspectorId!)!,
        shape: "circle",
        label: `${inspection.permitNumber} → ${inspector.name}`,
      };
    });

  return (
    <div>
      <div className="mb-3 grid grid-cols-4 gap-3">
        <Metric label="Added travel" value={`+${strategy.impact.totalAddedTravelMinutes} min`} />
        <Metric label="Added distance" value={`+${strategy.impact.totalAddedTravelMiles} mi`} />
        <Metric label="Windows preserved" value={String(strategy.impact.windowsPreserved)} />
        <Metric label="Inspectors changed" value={String(strategy.impact.inspectorsChanged)} />
      </div>

      <div className="mb-2 inline-flex overflow-hidden rounded-md border border-border-strong text-[12px]">
        <button
          type="button"
          onClick={() => setView("before")}
          className={`px-3 py-1 ${view === "before" ? "bg-surface-selected text-primary" : "text-text-secondary"}`}
        >
          Before
        </button>
        <button
          type="button"
          onClick={() => setView("proposed")}
          className={`px-3 py-1 ${view === "proposed" ? "bg-surface-selected text-primary" : "text-text-secondary"}`}
        >
          Proposed
        </button>
      </div>

      <div className="h-[280px] rounded-lg border border-border bg-surface p-2">
        <FullCountyMap
          markers={view === "before" ? beforeMarkers : proposedMarkers}
          inspections={inspections}
          stage={stage}
          showLegend={false}
          showZoomControls={false}
          showNorthIndicator={false}
        />
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2">
      <p className="text-metadata text-text-muted">{label}</p>
      <p className="text-body-strong text-text-primary">{value}</p>
    </div>
  );
}
