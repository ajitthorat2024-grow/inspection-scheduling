import { INSPECTORS } from "@/data/inspectors";
import { INSPECTIONS } from "@/data/inspections";
import { DISTRICT_CENTERS } from "@/data/districts";
import { getInspectionType } from "@/data/inspection-types";
import { calculateTravelTime } from "@/lib/routing/calculate-travel-time";
import { formatClockTime, formatDuration } from "@/lib/format";
import { getEffectiveInspectorStatus, nextActivityFor } from "@/features/operations/selectors";
import type { ScenarioStage } from "@/data/scenario-state";
import type {
  DistrictId,
  Inspection,
  InspectionStatus,
  Inspector,
  InspectorStatus,
  Priority,
  Trade,
} from "@/types";
import type { MapMarker } from "@/types";

const ALL_DISTRICT_IDS: DistrictId[] = ["huntersville", "charlotte", "matthews", "pineville", "steelecreek"];

export type MapLayer = "operations" | "routes" | "capacity" | "at-risk";

export interface MapFilters {
  district: DistrictId | "all";
  trade: Trade | "all";
  status: InspectionStatus | "all";
  priority: Priority | "all";
  inspectorIds: string[];
  showRoutes: boolean;
  showBoundaries: boolean;
}

export const DEFAULT_MAP_FILTERS: MapFilters = {
  district: "all",
  trade: "all",
  status: "all",
  priority: "all",
  inspectorIds: [],
  showRoutes: false,
  showBoundaries: true,
};

const MAX_OFFSET = 0.025;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function projectToDistrict(district: DistrictId, latitude: number, longitude: number) {
  const center = DISTRICT_CENTERS[district];
  return {
    relX: clamp01(0.5 + (longitude - center.longitude) / (2 * MAX_OFFSET)),
    relY: clamp01(0.5 - (latitude - center.latitude) / (2 * MAX_OFFSET)),
  };
}

function inspectionMarkerVisual(status: InspectionStatus): { colorToken: string; shape: "circle" | "diamond" } {
  switch (status) {
    case "Completed":
      return { colorToken: "success", shape: "circle" };
    case "InProgress":
      return { colorToken: "primary", shape: "circle" };
    case "AtRisk":
    case "Delayed":
      return { colorToken: "warning", shape: "diamond" };
    case "Unassigned":
      return { colorToken: "danger", shape: "diamond" };
    default:
      return { colorToken: "border-strong", shape: "circle" };
  }
}

function inspectorRingToken(status: InspectorStatus): string {
  switch (status) {
    case "Available":
      return "success";
    case "OnRoute":
    case "Inspecting":
      return "primary";
    case "Break":
      return "warning";
    default:
      return "border-strong";
  }
}

export function filterInspections(
  inspections: Inspection[],
  filters: MapFilters,
): Inspection[] {
  return inspections.filter((inspection) => {
    if (filters.district !== "all" && inspection.district !== filters.district) return false;
    if (filters.trade !== "all" && inspection.trade !== filters.trade) return false;
    if (filters.status !== "all" && inspection.status !== filters.status) return false;
    if (filters.priority !== "all" && inspection.priority !== filters.priority) return false;
    if (
      filters.inspectorIds.length > 0 &&
      (!inspection.assignedInspector || !filters.inspectorIds.includes(inspection.assignedInspector))
    ) {
      return false;
    }
    return true;
  });
}

function filterInspectors(inspectors: Inspector[], filters: MapFilters): Inspector[] {
  return inspectors.filter((inspector) => {
    if (filters.district !== "all" && inspector.homeDistrict !== filters.district) return false;
    if (filters.inspectorIds.length > 0 && !filters.inspectorIds.includes(inspector.id)) return false;
    return true;
  });
}

const INSPECTOR_JITTER = [
  { dx: 0, dy: 0 },
  { dx: 0.015, dy: -0.01 },
  { dx: -0.015, dy: 0.01 },
  { dx: 0.01, dy: 0.015 },
];

export interface MapResult {
  markers: MapMarker[];
  inspectionsCount: number;
  inspectorsCount: number;
}

export function getMapMarkers(
  layer: MapLayer,
  filters: MapFilters,
  stage: ScenarioStage = "NORMAL_DAY",
  inspections: Inspection[] = INSPECTIONS,
): MapResult {
  let scopedInspections = filterInspections(inspections, filters);
  if (layer === "at-risk") {
    scopedInspections = scopedInspections.filter(
      (i) => i.status === "AtRisk" || i.status === "Delayed" || i.status === "Unassigned",
    );
  }

  const markers: MapMarker[] = [];

  if (layer !== "capacity") {
    for (const inspection of scopedInspections) {
      const { relX, relY } = projectToDistrict(inspection.district, inspection.latitude, inspection.longitude);
      const { colorToken, shape } = inspectionMarkerVisual(inspection.status);
      markers.push({
        id: inspection.id,
        district: inspection.district,
        kind: "inspection",
        relX,
        relY,
        colorToken,
        shape,
        label: `${inspection.permitNumber} · ${inspection.status}`,
      });
    }
  }

  if (layer === "operations" || layer === "routes" || layer === "capacity") {
    const activeInspectors = filterInspectors(INSPECTORS, filters)
      .map((inspector) => ({ ...inspector, status: getEffectiveInspectorStatus(inspector, stage) }))
      .filter((inspector) => inspector.status !== "OffDuty" && inspector.status !== "Absent");

    const byDistrict = new Map<DistrictId, Inspector[]>();
    for (const inspector of activeInspectors) {
      const list = byDistrict.get(inspector.homeDistrict) ?? [];
      list.push(inspector);
      byDistrict.set(inspector.homeDistrict, list);
    }

    for (const [district, districtInspectors] of byDistrict) {
      const center = DISTRICT_CENTERS[district];
      districtInspectors.forEach((inspector, index) => {
        const jitter = INSPECTOR_JITTER[index % INSPECTOR_JITTER.length];
        const { relX, relY } = projectToDistrict(district, center.latitude + jitter.dy, center.longitude + jitter.dx);
        markers.push({
          id: inspector.id,
          district,
          kind: "inspector",
          relX,
          relY,
          colorToken: inspectorRingToken(inspector.status),
          shape: "circle",
          label: `${inspector.name} · ${inspector.status}`,
        });
      });
    }
  }

  return {
    markers,
    inspectionsCount: scopedInspections.length,
    inspectorsCount: filterInspectors(INSPECTORS, filters).filter((i) => i.status !== "OffDuty").length,
  };
}

export interface FullMapRoutePoint {
  inspectionId: string;
  district: DistrictId;
  relX: number;
  relY: number;
  sequence: number;
  /** Already visited (status Completed) — renders as the "previous" dashed-gray leg. */
  completed: boolean;
  permitNumber: string;
}

export interface FullMapRoute {
  id: string;
  inspectorId: string;
  inspectorName: string;
  points: FullMapRoutePoint[];
  totalMiles: number;
  totalMinutes: number;
}

/**
 * One route per active, filtered inspector connecting their chronological
 * stops. Straight lines across the schematic zone layout, not real roads —
 * a deliberate simplification of this map's non-geographic grid. Each
 * route's completed/remaining split is real, derived from each stop's
 * actual status (not a fabricated before/after-recovery comparison, which
 * doesn't apply on this normal-operations screen).
 */
export function getFullMapRoutes(
  filters: MapFilters,
  stage: ScenarioStage = "NORMAL_DAY",
  inspections: Inspection[] = INSPECTIONS,
): FullMapRoute[] {
  const candidateIds =
    filters.inspectorIds.length > 0 ? filters.inspectorIds : INSPECTORS.map((i) => i.id);
  const inspectorIds = candidateIds.filter((id) => {
    const inspector = INSPECTORS.find((i) => i.id === id);
    if (!inspector) return false;
    const effectiveStatus = getEffectiveInspectorStatus(inspector, stage);
    return effectiveStatus !== "Absent" && effectiveStatus !== "OffDuty";
  });

  const routes: FullMapRoute[] = [];
  for (const inspectorId of inspectorIds) {
    const inspector = INSPECTORS.find((i) => i.id === inspectorId)!;
    const stops = inspections
      .filter((i) => i.assignedInspector === inspectorId)
      .sort((a, b) => Date.parse(a.serviceWindowStart) - Date.parse(b.serviceWindowStart));
    if (stops.length < 2) continue;

    let totalMiles = 0;
    let totalMinutes = 0;
    for (let i = 1; i < stops.length; i += 1) {
      const leg = calculateTravelTime(
        { latitude: stops[i - 1].latitude, longitude: stops[i - 1].longitude },
        { latitude: stops[i].latitude, longitude: stops[i].longitude },
      );
      totalMiles += leg.miles;
      totalMinutes += leg.minutes;
    }

    routes.push({
      id: `route-${inspectorId}`,
      inspectorId,
      inspectorName: inspector.name,
      points: stops.map((stop, index) => ({
        inspectionId: stop.id,
        district: stop.district,
        ...projectToDistrict(stop.district, stop.latitude, stop.longitude),
        sequence: index + 1,
        completed: stop.status === "Completed",
        permitNumber: stop.permitNumber,
      })),
      totalMiles: Math.round(totalMiles * 10) / 10,
      totalMinutes,
    });
  }
  return routes;
}

export interface DistrictSummary {
  district: DistrictId;
  inspectionCount: number;
  activeInspectorCount: number;
  atRiskCount: number;
}

/** Real counts per district, shown persistently on the Full Map screen. */
export function getDistrictSummaries(
  stage: ScenarioStage = "NORMAL_DAY",
  inspections: Inspection[] = INSPECTIONS,
): DistrictSummary[] {
  return ALL_DISTRICT_IDS.map((district) => {
    const districtInspections = inspections.filter((i) => i.district === district);
    const activeInspectorCount = INSPECTORS.filter((i) => {
      if (i.homeDistrict !== district) return false;
      const effectiveStatus = getEffectiveInspectorStatus(i, stage);
      return effectiveStatus !== "OffDuty" && effectiveStatus !== "Absent";
    }).length;
    const atRiskCount = districtInspections.filter(
      (i) => i.status === "AtRisk" || i.status === "Delayed" || i.status === "Unassigned",
    ).length;

    return {
      district,
      inspectionCount: districtInspections.length,
      activeInspectorCount,
      atRiskCount,
    };
  });
}

const CAPACITY_SCALE_MAX = 100;

export function getDistrictCapacityFills(
  stage: ScenarioStage = "NORMAL_DAY",
): Partial<Record<DistrictId, string>> {
  const fills: Partial<Record<DistrictId, string>> = {};

  for (const district of ALL_DISTRICT_IDS) {
    const districtInspectors = INSPECTORS.filter((i) => i.homeDistrict === district).map((i) => ({
      ...i,
      status: getEffectiveInspectorStatus(i, stage),
    }));
    const active = districtInspectors.filter((i) => i.status !== "OffDuty" && i.status !== "Absent");
    if (active.length === 0) {
      fills[district] = "rgba(37, 99, 235, 0.05)";
      continue;
    }
    const averageUtilization =
      active.reduce((sum, i) => sum + i.utilization, 0) / active.length;
    const alpha = Math.min(0.55, Math.max(0.08, averageUtilization / CAPACITY_SCALE_MAX / 2));
    fills[district] = `rgba(37, 99, 235, ${alpha.toFixed(2)})`;
  }

  return fills;
}

export type SelectedRecordKind = "inspection" | "inspector";

export interface SelectedInspectionRecord {
  kind: "inspection";
  id: string;
  permitNumber: string;
  inspectionTypeName: string;
  address: string;
  windowLabel: string;
  assignedInspectorName: string;
  status: InspectionStatus;
  riskLabel: string;
  assignedInspectorId: string | null;
}

export interface SelectedInspectorRecord {
  kind: "inspector";
  id: string;
  name: string;
  status: InspectorStatus;
  nextActivity: string;
  inspectionsRemaining: number;
  utilization: number;
  travelLabel: string;
}

export function getSelectedInspectionRecord(
  inspectionId: string,
  inspections: Inspection[] = INSPECTIONS,
): SelectedInspectionRecord | undefined {
  const inspection = inspections.find((i) => i.id === inspectionId);
  if (!inspection) return undefined;
  const type = getInspectionType(inspection.inspectionType);
  const inspector = INSPECTORS.find((i) => i.id === inspection.assignedInspector);

  const riskLabel =
    inspection.status === "AtRisk"
      ? "At risk"
      : inspection.status === "Delayed"
        ? "Delayed"
        : inspection.status === "Unassigned"
          ? "Unassigned"
          : "On track";

  return {
    kind: "inspection",
    id: inspection.id,
    permitNumber: inspection.permitNumber,
    inspectionTypeName: type.name,
    address: inspection.address,
    windowLabel: `${formatClockTime(inspection.serviceWindowStart)}–${formatClockTime(inspection.serviceWindowEnd)}`,
    assignedInspectorName: inspector?.name ?? "Unassigned",
    status: inspection.status,
    riskLabel,
    assignedInspectorId: inspector?.id ?? null,
  };
}

export function getSelectedInspectorRecord(
  inspectorId: string,
  stage: ScenarioStage = "NORMAL_DAY",
  inspections: Inspection[] = INSPECTIONS,
): SelectedInspectorRecord | undefined {
  const inspector = INSPECTORS.find((i) => i.id === inspectorId);
  if (!inspector) return undefined;
  const effectiveStatus = getEffectiveInspectorStatus(inspector, stage);
  const assigned = inspections.filter((i) => i.assignedInspector === inspectorId);
  const remaining = assigned.filter((i) => i.status !== "Completed").length;

  return {
    kind: "inspector",
    id: inspector.id,
    name: inspector.name,
    status: effectiveStatus,
    nextActivity: nextActivityFor(inspector, effectiveStatus, inspections),
    inspectionsRemaining: remaining,
    utilization: inspector.utilization,
    travelLabel: formatDuration(inspector.travelMinutes),
  };
}
