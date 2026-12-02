"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { MapMarker } from "@/types";
import { FullCountyMap } from "@/features/map/FullCountyMap";
import { Drawer } from "@/components/Drawer";
import { StatusBadge, type StatusTone } from "@/components/StatusBadge";
import { useScenarioStore } from "@/data/scenario-state";
import { DISTRICT_LABELS } from "@/types";
import type { DistrictId, InspectionStatus, InspectorStatus, Priority, Trade } from "@/types";
import { INSPECTORS } from "@/data/inspectors";
import { getInspection } from "@/data/inspections";
import { getInspectionType } from "@/data/inspection-types";
import {
  DEFAULT_MAP_FILTERS,
  getDistrictCapacityFills,
  getDistrictSummaries,
  getFullMapRoutes,
  getMapMarkers,
  getSelectedInspectionRecord,
  getSelectedInspectorRecord,
  type MapFilters,
  type MapLayer,
} from "@/features/map/selectors";

const ALL_DISTRICTS: DistrictId[] = ["huntersville", "charlotte", "matthews", "pineville", "steelecreek"];
const ALL_TRADES: Trade[] = ["Building", "Electrical", "Plumbing", "Mechanical", "FireLifeSafety"];
const ALL_STATUSES: InspectionStatus[] = [
  "Scheduled",
  "Requested",
  "InProgress",
  "Completed",
  "AtRisk",
  "Delayed",
  "Unassigned",
];
const ALL_PRIORITIES: Priority[] = ["P1", "P2", "P3", "P4"];

const LAYERS: { id: MapLayer; label: string }[] = [
  { id: "operations", label: "Operations" },
  { id: "routes", label: "Routes" },
  { id: "capacity", label: "Capacity by city" },
  { id: "at-risk", label: "At-risk inspections" },
];

const INSPECTION_STATUS_TONE: Record<InspectionStatus, StatusTone> = {
  Scheduled: "neutral",
  Requested: "neutral",
  InProgress: "info",
  Completed: "success",
  AtRisk: "warning",
  Delayed: "warning",
  Unassigned: "danger",
};

const INSPECTOR_STATUS_TONE: Record<InspectorStatus, StatusTone> = {
  Available: "success",
  OnRoute: "info",
  Inspecting: "info",
  Break: "warning",
  Absent: "danger",
  OffDuty: "neutral",
};

export function FullMapScreen() {
  const stage = useScenarioStore((state) => state.stage);
  const inspections = useScenarioStore((state) => state.inspections);

  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [layer, setLayer] = useState<MapLayer>("operations");
  const [filters, setFilters] = useState<MapFilters>(DEFAULT_MAP_FILTERS);
  const [selected, setSelected] = useState<{ id: string; kind: "inspection" | "inspector" } | null>(null);
  const [detailDrawerOpen, setDetailDrawerOpen] = useState(false);

  const effectiveFilters: MapFilters = useMemo(
    () => ({ ...filters, showRoutes: filters.showRoutes || layer === "routes" }),
    [filters, layer],
  );

  const { markers, inspectionsCount, inspectorsCount } = useMemo(
    () => getMapMarkers(layer, effectiveFilters, stage, inspections),
    [layer, effectiveFilters, stage, inspections],
  );

  const routes = useMemo(
    () =>
      effectiveFilters.showRoutes
        ? getFullMapRoutes(effectiveFilters, stage, inspections)
        : [],
    [effectiveFilters, stage, inspections],
  );

  const districtFills = useMemo(
    () => (layer === "capacity" ? getDistrictCapacityFills(stage) : undefined),
    [layer, stage],
  );

  const districtSummaries = useMemo(() => getDistrictSummaries(stage, inspections), [stage, inspections]);

  const selectedInspection =
    selected?.kind === "inspection" ? getSelectedInspectionRecord(selected.id, inspections) : undefined;
  const selectedInspector =
    selected?.kind === "inspector" ? getSelectedInspectorRecord(selected.id, stage, inspections) : undefined;

  const drawerInspection = detailDrawerOpen && selectedInspection ? getInspection(selectedInspection.id) : undefined;

  const filtersActive = JSON.stringify(filters) !== JSON.stringify(DEFAULT_MAP_FILTERS);

  function handleMarkerSelect(marker: MapMarker) {
    setSelected({ id: marker.id, kind: marker.kind });
  }

  function toggleInspectorFilter(id: string) {
    setFilters((f) => ({
      ...f,
      inspectorIds: f.inspectorIds.includes(id)
        ? f.inspectorIds.filter((existing) => existing !== id)
        : [...f.inspectorIds, id],
    }));
  }

  return (
    <div className="-mx-6 -my-5 flex h-[calc(100vh-56px)] min-[1600px]:-mx-8">
      <div
        className={`relative shrink-0 overflow-hidden border-r border-border bg-surface transition-[width] duration-150 ${
          panelCollapsed ? "w-12" : "w-[304px]"
        }`}
      >
        <button
          type="button"
          onClick={() => setPanelCollapsed((v) => !v)}
          aria-label={panelCollapsed ? "Expand map filters" : "Collapse map filters"}
          className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-md text-text-secondary hover:bg-surface-subtle"
        >
          {panelCollapsed ? <PanelLeftOpen size={16} strokeWidth={1.75} /> : <PanelLeftClose size={16} strokeWidth={1.75} />}
        </button>

        {!panelCollapsed && (
          <div className="flex h-full flex-col overflow-y-auto px-4 py-4">
            <p className="text-panel-title text-text-primary">Map filters</p>

            <FilterField label="Date">
              <input
                disabled
                value="Sep 18, 2026"
                className="h-8 w-full rounded-md border border-border-strong bg-surface-subtle px-2 text-[13px] text-text-secondary"
              />
            </FilterField>

            <FilterField label="City">
              <select
                value={filters.district}
                onChange={(e) => setFilters((f) => ({ ...f, district: e.target.value as MapFilters["district"] }))}
                className="h-8 w-full rounded-md border border-border-strong bg-surface px-2 text-[13px] text-text-primary"
              >
                <option value="all">All cities</option>
                {ALL_DISTRICTS.map((d) => (
                  <option key={d} value={d}>
                    {DISTRICT_LABELS[d]}
                  </option>
                ))}
              </select>
            </FilterField>

            <FilterField label="Trade">
              <select
                value={filters.trade}
                onChange={(e) => setFilters((f) => ({ ...f, trade: e.target.value as MapFilters["trade"] }))}
                className="h-8 w-full rounded-md border border-border-strong bg-surface px-2 text-[13px] text-text-primary"
              >
                <option value="all">All trades</option>
                {ALL_TRADES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </FilterField>

            <FilterField label="Status">
              <select
                value={filters.status}
                onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value as MapFilters["status"] }))}
                className="h-8 w-full rounded-md border border-border-strong bg-surface px-2 text-[13px] text-text-primary"
              >
                <option value="all">All statuses</option>
                {ALL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </FilterField>

            <FilterField label="Priority">
              <select
                value={filters.priority}
                onChange={(e) => setFilters((f) => ({ ...f, priority: e.target.value as MapFilters["priority"] }))}
                className="h-8 w-full rounded-md border border-border-strong bg-surface px-2 text-[13px] text-text-primary"
              >
                <option value="all">All priorities</option>
                {ALL_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </FilterField>

            <FilterField label="Inspectors">
              <div className="max-h-32 overflow-y-auto rounded-md border border-border-strong">
                {INSPECTORS.map((inspector) => (
                  <label
                    key={inspector.id}
                    className="flex h-7 items-center gap-2 px-2 text-[13px] text-text-primary hover:bg-surface-subtle"
                  >
                    <input
                      type="checkbox"
                      checked={filters.inspectorIds.includes(inspector.id)}
                      onChange={() => toggleInspectorFilter(inspector.id)}
                    />
                    {inspector.name}
                  </label>
                ))}
              </div>
            </FilterField>

            <label className="mt-3 flex h-8 items-center gap-2 text-[13px] text-text-primary">
              <input
                type="checkbox"
                checked={filters.showRoutes}
                onChange={(e) => setFilters((f) => ({ ...f, showRoutes: e.target.checked }))}
              />
              Show routes
            </label>
            <label className="flex h-8 items-center gap-2 text-[13px] text-text-primary">
              <input
                type="checkbox"
                checked={filters.showBoundaries}
                onChange={(e) => setFilters((f) => ({ ...f, showBoundaries: e.target.checked }))}
              />
              Show city boundaries
            </label>

            {filtersActive && (
              <button
                type="button"
                onClick={() => setFilters(DEFAULT_MAP_FILTERS)}
                className="mt-3 self-start text-[13px] font-semibold text-primary hover:underline"
              >
                Clear filters
              </button>
            )}

            <p className="mt-auto pt-3 text-metadata text-text-muted">
              {inspectionsCount} inspection{inspectionsCount === 1 ? "" : "s"} · {inspectorsCount} inspector
              {inspectorsCount === 1 ? "" : "s"}
            </p>
          </div>
        )}
      </div>

      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="absolute right-3 top-3 z-10 flex h-8 items-center gap-1 rounded-md border border-border bg-surface p-0.5 shadow-[var(--shadow-card)]">
          {LAYERS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setLayer(option.id)}
              className={`h-7 rounded px-2.5 text-[12px] font-semibold ${
                layer === option.id ? "bg-primary text-white" : "text-text-secondary hover:bg-surface-subtle"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="flex-1 bg-canvas">
          <FullCountyMap
            markers={markers}
            routes={routes}
            showRoutes={effectiveFilters.showRoutes}
            districtFills={districtFills}
            showDistrictBoundaries={filters.showBoundaries}
            districtSummaries={districtSummaries}
            showDistrictSummaries={layer !== "routes"}
            selectedMarkerId={selected?.id ?? null}
            onMarkerSelect={handleMarkerSelect}
            inspections={inspections}
            stage={stage}
            onClearFilters={() => setFilters(DEFAULT_MAP_FILTERS)}
            hasActiveFilters={filtersActive}
          />
        </div>

        {selected && (
          <div className="flex h-[112px] shrink-0 items-center justify-between border-t border-border bg-surface px-4">
            {selectedInspection && (
              <>
                <div className="min-w-0">
                  <p className="text-body-strong text-text-primary">
                    {selectedInspection.inspectionTypeName} · {selectedInspection.permitNumber}
                  </p>
                  <p className="truncate text-body text-text-secondary">{selectedInspection.address}</p>
                  <p className="text-metadata text-text-muted">
                    {selectedInspection.windowLabel} · {selectedInspection.assignedInspectorName}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <StatusBadge label={selectedInspection.status} tone={INSPECTION_STATUS_TONE[selectedInspection.status]} />
                  <StatusBadge label={selectedInspection.riskLabel} tone={selectedInspection.riskLabel === "On track" ? "success" : "warning"} />
                  <button
                    type="button"
                    onClick={() => setDetailDrawerOpen(true)}
                    className="flex h-8 items-center rounded-md border border-border-strong px-3 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
                  >
                    View inspection
                  </button>
                  {selectedInspection.assignedInspectorId && (
                    <Link
                      href={`/inspectors/${selectedInspection.assignedInspectorId}`}
                      className="flex h-8 items-center rounded-md border border-border-strong px-3 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
                    >
                      View inspector
                    </Link>
                  )}
                  <Link
                    href="/schedule"
                    className="flex h-8 items-center rounded-md bg-primary px-3 text-[13px] font-semibold text-white hover:bg-primary-hover"
                  >
                    Open in schedule
                  </Link>
                </div>
              </>
            )}
            {selectedInspector && (
              <>
                <div className="min-w-0">
                  <p className="text-body-strong text-text-primary">{selectedInspector.name}</p>
                  <p className="text-body text-text-secondary">{selectedInspector.nextActivity}</p>
                  <p className="text-metadata text-text-muted">
                    {selectedInspector.inspectionsRemaining} remaining · {selectedInspector.utilization}% utilization ·{" "}
                    {selectedInspector.travelLabel} travel
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <StatusBadge label={selectedInspector.status} tone={INSPECTOR_STATUS_TONE[selectedInspector.status]} />
                  <Link
                    href={`/inspectors/${selectedInspector.id}`}
                    className="flex h-8 items-center rounded-md bg-primary px-3 text-[13px] font-semibold text-white hover:bg-primary-hover"
                  >
                    Open inspector detail
                  </Link>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <Drawer open={detailDrawerOpen} onClose={() => setDetailDrawerOpen(false)} title="Inspection detail">
        {drawerInspection && (
          <div className="flex flex-col gap-3">
            <div>
              <p className="text-body-strong text-text-primary">
                {getInspectionType(drawerInspection.inspectionType).name}
              </p>
              <p className="text-body text-text-secondary">{drawerInspection.permitNumber}</p>
            </div>
            <DetailRow label="Address" value={drawerInspection.address} />
            <DetailRow label="Applicant" value={drawerInspection.applicant} />
            <DetailRow label="Contractor" value={drawerInspection.contractor} />
            <DetailRow
              label="Appointment window"
              value={`${new Date(drawerInspection.serviceWindowStart).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}–${new Date(drawerInspection.serviceWindowEnd).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`}
            />
            <DetailRow label="Permit status" value={drawerInspection.permitStatus} />
            <DetailRow label="Eligibility" value={drawerInspection.eligibility} />
            {drawerInspection.specialInstructions && (
              <DetailRow label="Special instructions" value={drawerInspection.specialInstructions} />
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-3">
      <p className="text-label text-text-secondary">{label}</p>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-label text-text-secondary">{label}</p>
      <p className="text-body text-text-primary">{value}</p>
    </div>
  );
}
