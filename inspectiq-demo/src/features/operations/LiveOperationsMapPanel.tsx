"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { FullCountyMap } from "@/features/map/FullCountyMap";
import type { MapMarker } from "@/types";
import { DISTRICTS } from "@/data/districts";
import type { ScenarioStage } from "@/data/scenario-state";
import type { DistrictId, Inspection, InspectionStatus } from "@/types";

interface LiveOperationsMapPanelProps {
  markers: MapMarker[];
  inspectionsCount: number;
  activeInspectorsCount: number;
  inspections: Inspection[];
  stage: ScenarioStage;
}

const STATUS_FILTERS: { value: InspectionStatus | "all"; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "Completed", label: "Completed" },
  { value: "InProgress", label: "In progress" },
  { value: "AtRisk", label: "At risk" },
  { value: "Unassigned", label: "Unassigned" },
];

const STATUS_TO_TOKEN: Record<string, string> = {
  Completed: "success",
  InProgress: "primary",
  AtRisk: "warning",
  Unassigned: "danger",
};

export function LiveOperationsMapPanel({
  markers,
  inspectionsCount,
  activeInspectorsCount,
  inspections,
  stage,
}: LiveOperationsMapPanelProps) {
  const [district, setDistrict] = useState<DistrictId | "all">("all");
  const [status, setStatus] = useState<InspectionStatus | "all">("all");

  const filteredMarkers = useMemo(() => {
    return markers.filter((marker) => {
      if (district !== "all" && marker.district !== district) return false;
      if (status !== "all" && marker.kind === "inspection") {
        const token = STATUS_TO_TOKEN[status];
        if (token && marker.colorToken !== token) return false;
      }
      return true;
    });
  }, [markers, district, status]);

  return (
    <div className="flex h-[350px] flex-col rounded-lg border border-border bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <div className="text-panel-title text-text-primary">Live operations map</div>
          <div className="text-label text-text-secondary">
            {inspectionsCount} inspections · {activeInspectorsCount} active inspectors
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Filter by city"
            value={district}
            onChange={(e) => setDistrict(e.target.value as DistrictId | "all")}
            className="h-8 rounded-md border border-border-strong bg-surface px-2 text-[13px] text-text-primary"
          >
            <option value="all">All cities</option>
            {DISTRICTS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value as InspectionStatus | "all")}
            className="h-8 rounded-md border border-border-strong bg-surface px-2 text-[13px] text-text-primary"
          >
            {STATUS_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <Link
            href="/map"
            className="h-8 rounded-md border border-border-strong px-3 text-[13px] font-semibold text-text-primary flex items-center hover:bg-surface-subtle"
          >
            Open full map
          </Link>
        </div>
      </div>

      <div className="min-h-0 flex-1 p-2">
        <FullCountyMap
          markers={filteredMarkers}
          inspections={inspections}
          stage={stage}
          showZoomControls={false}
          showNorthIndicator={false}
        />
      </div>
    </div>
  );
}
