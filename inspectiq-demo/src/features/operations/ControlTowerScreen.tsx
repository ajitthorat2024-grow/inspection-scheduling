"use client";

import { useMemo, useState } from "react";
import { FullCountyMap } from "@/features/map/FullCountyMap";
import { UtilizationBar } from "@/components/UtilizationBar";
import { useScenarioStore } from "@/data/scenario-state";
import { InspectorRail } from "@/features/operations/InspectorRail";
import { OperationalEventRail } from "@/features/operations/OperationalEventRail";
import { DEFAULT_MAP_FILTERS, getFullMapRoutes } from "@/features/map/selectors";
import {
  getEventLogEntries,
  getInspectorRailRows,
  getLiveMapMarkers,
} from "@/features/operations/selectors";

export function ControlTowerScreen() {
  const stage = useScenarioStore((s) => s.stage);
  const setStage = useScenarioStore((s) => s.setStage);
  const reset = useScenarioStore((s) => s.reset);
  const inspections = useScenarioStore((s) => s.inspections);
  const recordAuditEvent = useScenarioStore((s) => s.recordAuditEvent);

  const [selectedInspectorId, setSelectedInspectorId] = useState<string | null>(null);
  const [showRoutes, setShowRoutes] = useState(false);
  const [showDistrictBoundaries, setShowDistrictBoundaries] = useState(true);

  const railRows = getInspectorRailRows(stage, inspections);
  const events = getEventLogEntries(stage, inspections);
  const allMarkers = getLiveMapMarkers(stage, inspections);

  const selectedRow = railRows.find((r) => r.id === selectedInspectorId) ?? null;

  const visibleMarkers = useMemo(() => {
    if (!selectedRow) return allMarkers;
    const ids = new Set([selectedRow.id, ...selectedRow.assignedInspectionIds]);
    return allMarkers.filter((m) => ids.has(m.id));
  }, [allMarkers, selectedRow]);

  const routeFilters = useMemo(
    () => ({ ...DEFAULT_MAP_FILTERS, inspectorIds: selectedRow ? [selectedRow.id] : [] }),
    [selectedRow],
  );
  const routes = useMemo(
    () => (showRoutes ? getFullMapRoutes(routeFilters, stage, inspections) : []),
    [showRoutes, routeFilters, stage, inspections],
  );

  function handleSelectInspector(id: string) {
    setSelectedInspectorId((current) => (current === id ? null : id));
  }

  const isDisruptionActive = stage === "INSPECTOR_ABSENT";

  return (
    // Cancel AppShell's usual 24/32px page gutters — this screen is full-bleed per spec §9.1.
    <div className="-mx-6 -my-5 flex h-[calc(100vh-56px)] flex-col overflow-hidden min-[1600px]:-mx-8">
      <div className="flex min-h-0 flex-1">
        <InspectorRail
          rows={railRows}
          selectedId={selectedInspectorId}
          onSelect={handleSelectInspector}
        />

        <div className="relative min-w-[560px] flex-1 bg-canvas">
          <div className="absolute left-3 top-3 z-10 flex items-center gap-3 rounded-md border border-border bg-surface px-2 py-1.5 shadow-[var(--shadow-card)]">
            <div className="flex overflow-hidden rounded-md border border-border-strong text-[12px]">
              <span className="bg-surface-selected px-2 py-1 text-primary">Live</span>
              <button
                type="button"
                onClick={() => setShowRoutes((v) => !v)}
                className={`px-2 py-1 font-semibold ${
                  showRoutes ? "bg-surface-selected text-primary" : "text-text-secondary hover:bg-surface-subtle"
                }`}
              >
                Routes
              </button>
              <button
                type="button"
                onClick={() => setShowDistrictBoundaries((v) => !v)}
                className={`px-2 py-1 font-semibold ${
                  showDistrictBoundaries ? "bg-surface-selected text-primary" : "text-text-secondary hover:bg-surface-subtle"
                }`}
              >
                Cities
              </button>
            </div>
            <span className="text-metadata text-text-muted">
              Updated {isDisruptionActive ? "7:05 AM" : "7:00 AM"}
            </span>
          </div>

          <div className="absolute bottom-3 left-3 z-10 flex items-center gap-3 rounded-md border border-border bg-surface px-3 py-2 shadow-[var(--shadow-card)]">
            {isDisruptionActive ? (
              <>
                <span className="text-body-strong text-danger">Disruption active</span>
                <button
                  type="button"
                  disabled
                  title="Recovery engine not yet built"
                  className="h-8 cursor-not-allowed rounded-md bg-[#AAB5C0] px-3 text-[13px] font-semibold text-white opacity-65"
                >
                  Open recovery
                </button>
                <button
                  type="button"
                  onClick={() => {
                    reset();
                    setSelectedInspectorId(null);
                  }}
                  className="text-body-strong text-primary hover:underline"
                >
                  Reset demo
                </button>
              </>
            ) : (
              <>
                <span className="text-body-strong text-text-primary">Normal operations</span>
                <button
                  type="button"
                  onClick={() => {
                    setStage("INSPECTOR_ABSENT");
                    recordAuditEvent({
                      timestamp: "2026-09-18T07:05:02",
                      actor: "Inspector availability feed",
                      action: "Marked absent",
                      objectType: "Inspector",
                      objectId: "inspector-michael-rodriguez",
                      before: "Available",
                      after: "Absent",
                      reason: "Reported sick.",
                    });
                  }}
                  className="h-8 rounded-md bg-primary px-3 text-[13px] font-semibold text-white hover:bg-primary-hover"
                >
                  Simulate inspector absence
                </button>
              </>
            )}
          </div>

          <div className="h-full w-full p-2">
            <FullCountyMap
              markers={visibleMarkers}
              inspections={inspections}
              stage={stage}
              routes={routes}
              showRoutes={showRoutes}
              showDistrictBoundaries={showDistrictBoundaries}
              selectedMarkerId={selectedInspectorId}
              onMarkerSelect={(marker) => {
                if (marker.kind === "inspector") handleSelectInspector(marker.id);
              }}
              showLegend
              legendPosition="bottom-right"
              showNorthIndicator={false}
            />
          </div>
        </div>

        <OperationalEventRail
          events={events}
          selectedInspectorId={selectedInspectorId}
          onSelectInspector={handleSelectInspector}
          onClearInspectorFilter={() => setSelectedInspectorId(null)}
        />
      </div>

      {selectedRow && (
        <div className="flex h-[240px] shrink-0 items-center gap-6 border-t border-border bg-surface px-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-selected text-body-strong text-primary">
            {selectedRow.avatar}
          </div>
          <div>
            <p className="text-panel-title text-text-primary">{selectedRow.name}</p>
            <p className="text-body text-text-secondary">
              {selectedRow.status} · {selectedRow.nextActivity}
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-label text-text-secondary">Assigned inspections</span>
            <span className="text-body-strong text-text-primary">
              {selectedRow.assignedCount}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-label text-text-secondary">Utilization</span>
            <div className="flex items-center gap-2">
              <UtilizationBar utilization={selectedRow.utilization} widthPx={120} />
              <span className="text-body-strong text-text-primary">
                {selectedRow.utilization}%
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedInspectorId(null)}
            className="ml-auto text-body-strong text-primary hover:underline"
          >
            Close
          </button>
        </div>
      )}
    </div>
  );
}
