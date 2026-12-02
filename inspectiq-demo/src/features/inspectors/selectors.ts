import { INSPECTORS } from "@/data/inspectors";
import { INSPECTIONS } from "@/data/inspections";
import { DISTRICT_CENTERS } from "@/data/districts";
import { getInspectionType } from "@/data/inspection-types";
import { calculateTravelTime } from "@/lib/routing/calculate-travel-time";
import { optimizeRoute } from "@/lib/routing/optimize-route";
import { formatClockTime, formatDuration, formatMiles } from "@/lib/format";
import { getEffectiveInspectorStatus, nextActivityFor } from "@/features/operations/selectors";
import type { ScenarioStage } from "@/data/scenario-state";
import type {
  Certification,
  DistrictId,
  Inspection,
  InspectionStatus,
  Inspector,
  InspectorStatus,
  Skill,
} from "@/types";

/**
 * Every selector below takes an optional `inspections` array, defaulting to
 * the static seeded INSPECTIONS — same additive pattern as
 * features/operations/selectors.ts, so the reactive scenario store's live
 * array can be threaded through once a recovery plan has been applied.
 */

const UTILIZATION_RISK_HIGH_THRESHOLD = 85;
const UTILIZATION_RISK_MEDIUM_THRESHOLD = 60;

export type UtilizationRisk = "high" | "medium" | "low";

export function utilizationRiskOf(utilization: number): UtilizationRisk {
  if (utilization >= UTILIZATION_RISK_HIGH_THRESHOLD) return "high";
  if (utilization >= UTILIZATION_RISK_MEDIUM_THRESHOLD) return "medium";
  return "low";
}

function riskRank(status: InspectorStatus): number {
  if (status === "Absent") return 0;
  if (status === "OffDuty") return 2;
  return 1;
}

export interface InspectorDirectoryRow {
  id: string;
  name: string;
  title: string;
  avatar: string;
  status: InspectorStatus;
  homeDistrict: DistrictId;
  skills: Skill[];
  inspectionsCount: number;
  workMinutes: number;
  travelMinutes: number;
  utilization: number;
  utilizationRisk: UtilizationRisk;
  nextActivity: string;
}

export function getInspectorDirectoryRows(
  stage: ScenarioStage = "NORMAL_DAY",
  inspections: Inspection[] = INSPECTIONS,
  inspectors: Inspector[] = INSPECTORS,
): InspectorDirectoryRow[] {
  return inspectors.map((inspector) => {
    const effectiveStatus = getEffectiveInspectorStatus(inspector, stage);
    const assigned = inspections.filter((i) => i.assignedInspector === inspector.id);
    const workMinutes = assigned.reduce((sum, i) => sum + i.estimatedDuration, 0);

    return {
      id: inspector.id,
      name: inspector.name,
      title: inspector.title,
      avatar: inspector.avatar,
      status: effectiveStatus,
      homeDistrict: inspector.homeDistrict,
      skills: inspector.skills,
      inspectionsCount: assigned.length,
      workMinutes,
      travelMinutes: inspector.travelMinutes,
      utilization: inspector.utilization,
      utilizationRisk: utilizationRiskOf(inspector.utilization),
      nextActivity: nextActivityFor(inspector, effectiveStatus, inspections),
    };
  }).sort(
    (a, b) => riskRank(a.status) - riskRank(b.status) || b.utilization - a.utilization,
  );
}

export interface InspectorFilters {
  search: string;
  district: DistrictId | "all";
  skill: Skill | "all";
  status: InspectorStatus | "all";
  utilizationRisk: UtilizationRisk | "all";
}

export const DEFAULT_INSPECTOR_FILTERS: InspectorFilters = {
  search: "",
  district: "all",
  skill: "all",
  status: "all",
  utilizationRisk: "all",
};

export function filterInspectorRows(
  rows: InspectorDirectoryRow[],
  filters: InspectorFilters,
): InspectorDirectoryRow[] {
  const search = filters.search.trim().toLowerCase();
  return rows.filter((row) => {
    if (search && !row.name.toLowerCase().includes(search)) return false;
    if (filters.district !== "all" && row.homeDistrict !== filters.district) return false;
    if (filters.skill !== "all" && !row.skills.includes(filters.skill)) return false;
    if (filters.status !== "all" && row.status !== filters.status) return false;
    if (filters.utilizationRisk !== "all" && row.utilizationRisk !== filters.utilizationRisk) {
      return false;
    }
    return true;
  });
}

// --- Inspector Detail (Screen 9) ---

export interface InspectorTimelineRow {
  id: string;
  time: string;
  travelMinutesBefore: number | null;
  inspectionTypeName: string;
  permitNumber: string;
  address: string;
  windowLabel: string;
  status: InspectionStatus;
  isReassigned: boolean;
}

export interface InspectorRouteStop {
  inspectionId: string;
  sequence: number;
  district: DistrictId;
  relX: number;
  relY: number;
  permitNumber: string;
  isNext: boolean;
}

const MAP_MAX_OFFSET = 0.025;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Same relative-position math as features/operations/selectors.ts's map projection. */
function projectToDistrict(district: DistrictId, latitude: number, longitude: number) {
  const center = DISTRICT_CENTERS[district];
  return {
    relX: clamp01(0.5 + (longitude - center.longitude) / (2 * MAP_MAX_OFFSET)),
    relY: clamp01(0.5 - (latitude - center.latitude) / (2 * MAP_MAX_OFFSET)),
  };
}

export interface InspectorDetailData {
  inspector: Inspector;
  effectiveStatus: InspectorStatus;
  kpis: {
    inspectionsCount: number;
    workLabel: string;
    travelLabel: string;
    utilization: number;
    routeEfficiency: number;
  };
  timeline: InspectorTimelineRow[];
  routeStops: InspectorRouteStop[];
  routeFooterLabel: string;
  qualifications: {
    skills: Skill[];
    certifications: Certification[];
    allowedDistricts: DistrictId[];
  };
  availability: {
    workStart: string;
    workEnd: string;
    breakMinutes: number;
    maxDailyMinutes: number;
    assignedMinutes: number;
    remainingLabel: string;
  };
}

function computeRouteMetrics(inspector: Inspector, chronological: Inspection[]) {
  if (chronological.length === 0) {
    return { actualMiles: 0, actualMinutes: 0, efficiency: 100 };
  }

  let current = inspector.currentLocation;
  let actualMiles = 0;
  let actualMinutes = 0;
  for (const stop of chronological) {
    const estimate = calculateTravelTime(current, { latitude: stop.latitude, longitude: stop.longitude });
    actualMiles += estimate.miles;
    actualMinutes += estimate.minutes;
    current = { latitude: stop.latitude, longitude: stop.longitude };
  }

  const optimized = optimizeRoute(
    inspector.currentLocation,
    chronological.map((stop) => ({
      id: stop.id,
      location: { latitude: stop.latitude, longitude: stop.longitude },
    })),
  );

  const efficiency =
    actualMinutes === 0 ? 100 : Math.min(100, Math.round((optimized.totalMinutes / actualMinutes) * 100));

  return { actualMiles: Math.round(actualMiles * 10) / 10, actualMinutes, efficiency };
}

export function getInspectorDetail(
  inspectorId: string,
  stage: ScenarioStage = "NORMAL_DAY",
  inspections: Inspection[] = INSPECTIONS,
  inspectors: Inspector[] = INSPECTORS,
): InspectorDetailData | undefined {
  const inspector = inspectors.find((i) => i.id === inspectorId);
  if (!inspector) return undefined;

  const effectiveStatus = getEffectiveInspectorStatus(inspector, stage);
  const assigned = inspections.filter((i) => i.assignedInspector === inspectorId);
  const chronological = [...assigned].sort(
    (a, b) => Date.parse(a.serviceWindowStart) - Date.parse(b.serviceWindowStart),
  );

  const nextStop = chronological.find((i) => i.status !== "Completed");
  const { actualMiles, actualMinutes, efficiency } = computeRouteMetrics(inspector, chronological);
  const workMinutes = assigned.reduce((sum, i) => sum + i.estimatedDuration, 0);

  const timeline: InspectorTimelineRow[] = chronological.map((inspection, index) => {
    const type = getInspectionType(inspection.inspectionType);
    const previous = chronological[index - 1];
    const original = INSPECTIONS.find((i) => i.id === inspection.id);
    const isReassigned = Boolean(original && original.assignedInspector !== inspectorId);

    return {
      id: inspection.id,
      time: formatClockTime(inspection.serviceWindowStart),
      travelMinutesBefore: previous
        ? calculateTravelTime(
            { latitude: previous.latitude, longitude: previous.longitude },
            { latitude: inspection.latitude, longitude: inspection.longitude },
          ).minutes
        : null,
      inspectionTypeName: type.name,
      permitNumber: inspection.permitNumber,
      address: inspection.address,
      windowLabel: `${formatClockTime(inspection.serviceWindowStart)}–${formatClockTime(inspection.serviceWindowEnd)}`,
      status: inspection.status,
      isReassigned,
    };
  });

  const routeStops: InspectorRouteStop[] = chronological.map((inspection, index) => ({
    inspectionId: inspection.id,
    sequence: index + 1,
    district: inspection.district,
    ...projectToDistrict(inspection.district, inspection.latitude, inspection.longitude),
    permitNumber: inspection.permitNumber,
    isNext: inspection.id === nextStop?.id,
  }));

  const remainingMinutes = inspector.maxDailyMinutes - workMinutes - inspector.travelMinutes;

  return {
    inspector,
    effectiveStatus,
    kpis: {
      inspectionsCount: assigned.length,
      workLabel: formatDuration(workMinutes),
      travelLabel: formatDuration(actualMinutes || inspector.travelMinutes),
      utilization: inspector.utilization,
      routeEfficiency: efficiency,
    },
    timeline,
    routeStops,
    routeFooterLabel: `${formatMiles(actualMiles)} · ${formatDuration(actualMinutes)} travel · ${chronological.length} stop${chronological.length === 1 ? "" : "s"}`,
    qualifications: {
      skills: inspector.skills,
      certifications: inspector.certifications,
      allowedDistricts: inspector.allowedDistricts,
    },
    availability: {
      workStart: inspector.workStart,
      workEnd: inspector.workEnd,
      breakMinutes: inspector.breakMinutes,
      maxDailyMinutes: inspector.maxDailyMinutes,
      assignedMinutes: workMinutes,
      remainingLabel:
        remainingMinutes >= 0
          ? `${formatDuration(remainingMinutes)} remaining`
          : `Over capacity by ${formatDuration(Math.abs(remainingMinutes))}`,
    },
  };
}
