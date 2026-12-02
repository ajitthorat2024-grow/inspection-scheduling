import { INSPECTIONS } from "@/data/inspections";
import { INSPECTORS } from "@/data/inspectors";
import { DISTRICTS, DISTRICT_CENTERS } from "@/data/districts";
import { getInspectionType } from "@/data/inspection-types";
import { DISTRICT_LABELS } from "@/types";
import type { ScenarioStage } from "@/data/scenario-state";
import type {
  DistrictId,
  Inspection,
  InspectionStatus,
  Inspector,
  InspectorStatus,
} from "@/types";
import type { MapMarker } from "@/types";

export interface OverviewKpis {
  inspectionsToday: number;
  completed: number;
  inProgress: number;
  atRisk: number;
  unassigned: number;
  averageUtilization: number;
}

function activeInspectors(): Inspector[] {
  return INSPECTORS.filter((inspector) => inspector.status !== "OffDuty");
}

/**
 * Absence is currently a visual-only scenario stage (no recovery engine
 * exists yet to actually reassign work), so "who is absent" is derived here
 * rather than mutating the seeded INSPECTORS data.
 */
const ABSENCE_SCENARIO_INSPECTOR_ID = "inspector-michael-rodriguez";

export function getEffectiveInspectorStatus(
  inspector: Inspector,
  stage: ScenarioStage,
): InspectorStatus {
  if (stage !== "NORMAL_DAY" && inspector.id === ABSENCE_SCENARIO_INSPECTOR_ID) {
    return "Absent";
  }
  return inspector.status;
}

function getAbsenceScenarioInspector(): Inspector {
  const inspector = INSPECTORS.find((i) => i.id === ABSENCE_SCENARIO_INSPECTOR_ID);
  if (!inspector) {
    throw new Error("Absence-scenario inspector not found in dataset.");
  }
  return inspector;
}

/**
 * Every selector below takes an optional `inspections` array, defaulting to
 * the static seeded INSPECTIONS. This lets Overview/Control Tower pass the
 * scenario store's live (reactive, post-recovery-plan) array once one has
 * been applied, while every existing call site and test — which doesn't
 * pass it — keeps its exact original behavior.
 */

export function getOverviewKpis(inspections: Inspection[] = INSPECTIONS): OverviewKpis {
  const countByStatus = (status: InspectionStatus) =>
    inspections.filter((inspection) => inspection.status === status).length;

  const active = activeInspectors();
  const averageUtilization = Math.round(
    active.reduce((sum, inspector) => sum + inspector.utilization, 0) /
      active.length,
  );

  return {
    inspectionsToday: inspections.length,
    completed: countByStatus("Completed"),
    inProgress: countByStatus("InProgress"),
    atRisk: countByStatus("AtRisk"),
    // Matches the Schedule screen's own "Unassigned" lane/toggle: any
    // inspection with no inspector yet, not just the ones whose status is
    // literally "Unassigned" (which only flags the subset with no currently
    // capable inspector — "Requested" inspections awaiting later assignment
    // also belong here).
    unassigned: inspections.filter((i) => i.assignedInspector === null).length,
    averageUtilization,
  };
}

export function getActiveInspectorCount(): number {
  return activeInspectors().length;
}

export interface StatusSummary {
  tone: "normal" | "disruption";
  icon: "success" | "warning";
  headline: string;
  detail: string;
  action: { label: string; kind: "scroll"; target: string };
}

export function getStatusSummary(
  stage: ScenarioStage,
  inspections: Inspection[] = INSPECTIONS,
): StatusSummary {
  switch (stage) {
    case "NORMAL_DAY": {
      const staffedDistrictCount = DISTRICTS.filter((district) =>
        activeInspectors().some((inspector) => inspector.homeDistrict === district.id),
      ).length;
      const activeCount = activeInspectors().length;
      const districtWord =
        staffedDistrictCount === DISTRICTS.length ? "all five" : `${staffedDistrictCount}`;

      return {
        tone: "normal",
        icon: "success",
        headline: "Operations are within plan",
        detail: `Currently, ${districtWord} cities are staffed with ${activeCount} active inspectors today.`,
        action: { label: "View readiness details", kind: "scroll", target: "inspector-capacity-panel" },
      };
    }
    case "INSPECTOR_ABSENT":
    case "IMPACT_CALCULATED":
    case "RECOVERY_OPTIONS":
    case "PLAN_APPROVED": {
      const inspector = getAbsenceScenarioInspector();
      const affectedCount = inspections.filter(
        (i) => i.assignedInspector === inspector.id,
      ).length;

      return {
        tone: "disruption",
        icon: "warning",
        headline: `${DISTRICT_LABELS[inspector.homeDistrict]} district disruption requires a decision`,
        detail: `${inspector.name} is unavailable; ${affectedCount} inspections are affected.`,
        action: { label: "View readiness details", kind: "scroll", target: "inspector-capacity-panel" },
      };
    }
    case "SCHEDULE_REBALANCED":
    case "ACCELA_SYNCED": {
      const inspector = getAbsenceScenarioInspector();
      return {
        tone: "normal",
        icon: "success",
        headline: "Operations rebalanced",
        detail: `${inspector.name}'s affected inspections have been reassigned and synchronized.`,
        action: { label: "View readiness details", kind: "scroll", target: "inspector-capacity-panel" },
      };
    }
    default:
      throw new Error(`getStatusSummary: no copy defined yet for stage "${stage}"`);
  }
}

export interface AttentionAlert {
  id: string;
  severity: "info" | "warning" | "critical";
  title: string;
  impact: string;
  detectedAt: string;
}

const CAPACITY_ATTENTION_THRESHOLD = 80;

export function getNeedsAttentionAlerts(
  stage: ScenarioStage = "NORMAL_DAY",
  inspections: Inspection[] = INSPECTIONS,
): AttentionAlert[] {
  const alerts: AttentionAlert[] = [];

  if (
    stage === "INSPECTOR_ABSENT" ||
    stage === "IMPACT_CALCULATED" ||
    stage === "RECOVERY_OPTIONS" ||
    stage === "PLAN_APPROVED"
  ) {
    const inspector = getAbsenceScenarioInspector();
    const affectedCount = inspections.filter(
      (i) => i.assignedInspector === inspector.id,
    ).length;
    alerts.push({
      id: "alert-absence",
      severity: "critical",
      title: "Inspector unavailable",
      impact: `${inspector.name} · ${affectedCount} inspections affected`,
      detectedAt: "7:05 AM",
    });
  }

  const unassigned = inspections.filter((i) => i.status === "Unassigned");
  if (unassigned.length > 0) {
    const districts = Array.from(new Set(unassigned.map((i) => DISTRICT_LABELS[i.district])));
    alerts.push({
      id: "alert-unassigned",
      severity: "critical",
      title: `${unassigned.length} inspection${unassigned.length === 1 ? "" : "s"} unassigned`,
      impact: `${districts.join(" and ")} ${districts.length === 1 ? "city has" : "cities have"} unassigned inspections requiring review.`,
      detectedAt: "6:50 AM",
    });
  }

  const atRisk = inspections.filter((i) => i.status === "AtRisk");
  if (atRisk.length > 0) {
    alerts.push({
      id: "alert-at-risk",
      severity: "warning",
      title: `${atRisk.length} inspection${atRisk.length === 1 ? "" : "s"} at risk`,
      impact: "These appointments may miss their promised service window.",
      detectedAt: "6:55 AM",
    });
  }

  const busiest = [...activeInspectors()].sort((a, b) => b.utilization - a.utilization)[0];
  if (busiest && busiest.utilization >= CAPACITY_ATTENTION_THRESHOLD) {
    alerts.push({
      id: "alert-capacity",
      severity: "warning",
      title: `${DISTRICT_LABELS[busiest.homeDistrict]} nearing capacity`,
      impact: `${busiest.name} is at ${busiest.utilization}% utilization.`,
      detectedAt: "6:58 AM",
    });
  }

  return alerts;
}

export interface InspectorCapacityRow {
  id: string;
  name: string;
  district: DistrictId;
  avatar: string;
  utilization: number;
  status: InspectorStatus;
}

function riskRank(status: InspectorStatus): number {
  if (status === "Absent") return 0;
  if (status === "OffDuty") return 2;
  return 1;
}

export function getInspectorCapacityRows(
  limit = 6,
  stage: ScenarioStage = "NORMAL_DAY",
): InspectorCapacityRow[] {
  return INSPECTORS.map((inspector) => ({
    ...inspector,
    status: getEffectiveInspectorStatus(inspector, stage),
  }))
    .sort((a, b) => riskRank(a.status) - riskRank(b.status) || b.utilization - a.utilization)
    .slice(0, limit)
    .map((inspector) => ({
      id: inspector.id,
      name: inspector.name,
      district: inspector.homeDistrict,
      avatar: inspector.avatar,
      utilization: inspector.utilization,
      status: inspector.status,
    }));
}

const MAX_OFFSET = 0.025;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function normalize(centerLat: number, centerLng: number, lat: number, lng: number) {
  return {
    relX: clamp01(0.5 + (lng - centerLng) / (2 * MAX_OFFSET)),
    relY: clamp01(0.5 - (lat - centerLat) / (2 * MAX_OFFSET)),
  };
}

function inspectionMarkerVisual(status: InspectionStatus): {
  colorToken: string;
  shape: "circle" | "diamond";
} {
  switch (status) {
    case "Completed":
      return { colorToken: "success", shape: "circle" };
    case "InProgress":
      return { colorToken: "primary", shape: "circle" };
    case "AtRisk":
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

const INSPECTOR_JITTER = [
  { dx: 0, dy: 0 },
  { dx: 0.015, dy: -0.01 },
  { dx: -0.015, dy: 0.01 },
  { dx: 0.01, dy: 0.015 },
];

export function getLiveMapMarkers(
  stage: ScenarioStage = "NORMAL_DAY",
  inspections: Inspection[] = INSPECTIONS,
): MapMarker[] {
  const markers: MapMarker[] = [];

  for (const inspection of inspections) {
    const center = DISTRICT_CENTERS[inspection.district];
    const { relX, relY } = normalize(
      center.latitude,
      center.longitude,
      inspection.latitude,
      inspection.longitude,
    );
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

  const active = INSPECTORS.map((inspector) => ({
    ...inspector,
    status: getEffectiveInspectorStatus(inspector, stage),
  })).filter((inspector) => inspector.status !== "OffDuty" && inspector.status !== "Absent");

  const byDistrict = new Map<DistrictId, Inspector[]>();
  for (const inspector of active) {
    const list = byDistrict.get(inspector.homeDistrict) ?? [];
    list.push(inspector);
    byDistrict.set(inspector.homeDistrict, list);
  }

  for (const [district, inspectors] of byDistrict) {
    const center = DISTRICT_CENTERS[district];
    inspectors.forEach((inspector, index) => {
      const jitter = INSPECTOR_JITTER[index % INSPECTOR_JITTER.length];
      const { relX, relY } = normalize(
        center.latitude,
        center.longitude,
        center.latitude + jitter.dy,
        center.longitude + jitter.dx,
      );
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

  return markers;
}

export interface ProgressBucket {
  hourLabel: string;
  completed: number;
  remaining: number;
  atRisk: number;
}

const PROGRESS_HOURS_24H = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16];

export function getTodaysProgressSeries(
  inspections: Inspection[] = INSPECTIONS,
): ProgressBucket[] {
  return PROGRESS_HOURS_24H.map((hour) => {
    const bucket = inspections.filter(
      (inspection) => new Date(inspection.serviceWindowStart).getHours() === hour,
    );
    const completed = bucket.filter((i) => i.status === "Completed").length;
    const atRisk = bucket.filter((i) => i.status === "AtRisk").length;
    const remaining = bucket.length - completed;
    const hourLabel = hour <= 12 ? String(hour) : String(hour - 12);
    return { hourLabel, completed, remaining, atRisk };
  });
}

// --- Live Operations Control Tower (Screen 2) ---

export type RailSortGroup = "Needs attention" | "Active" | "Available" | "Off duty";

export interface InspectorRailRow {
  id: string;
  name: string;
  avatar: string;
  status: InspectorStatus;
  district: DistrictId;
  utilization: number;
  assignedCount: number;
  assignedInspectionIds: string[];
  nextActivity: string;
  sortGroup: RailSortGroup;
}

function railSortGroup(status: InspectorStatus): RailSortGroup {
  if (status === "Absent") return "Needs attention";
  if (status === "OffDuty") return "Off duty";
  if (status === "Available") return "Available";
  return "Active";
}

const RAIL_GROUP_ORDER: RailSortGroup[] = ["Needs attention", "Active", "Available", "Off duty"];

function formatClockTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function nextActivityFor(
  inspector: Inspector,
  effectiveStatus: InspectorStatus,
  inspections: Inspection[],
): string {
  const assigned = inspections.filter((i) => i.assignedInspector === inspector.id);

  if (effectiveStatus === "Absent") {
    return assigned.length > 0 ? `${assigned.length} inspections need reassignment` : "No inspections assigned today";
  }

  if (assigned.length === 0) {
    return "No inspections assigned today";
  }

  const upcoming = [...assigned]
    .filter((i) => i.status !== "Completed")
    .sort((a, b) => Date.parse(a.serviceWindowStart) - Date.parse(b.serviceWindowStart))[0];

  if (!upcoming) {
    return "No further inspections today";
  }

  const type = getInspectionType(upcoming.inspectionType);
  return `${formatClockTime(upcoming.serviceWindowStart)} · ${type.name}`;
}

export function getInspectorRailRows(
  stage: ScenarioStage = "NORMAL_DAY",
  inspections: Inspection[] = INSPECTIONS,
): InspectorRailRow[] {
  return INSPECTORS.map((inspector) => {
    const effectiveStatus = getEffectiveInspectorStatus(inspector, stage);
    const assignedInspectionIds = inspections
      .filter((i) => i.assignedInspector === inspector.id)
      .map((i) => i.id);

    return {
      id: inspector.id,
      name: inspector.name,
      avatar: inspector.avatar,
      status: effectiveStatus,
      district: inspector.homeDistrict,
      utilization: inspector.utilization,
      assignedCount: assignedInspectionIds.length,
      assignedInspectionIds,
      nextActivity: nextActivityFor(inspector, effectiveStatus, inspections),
      sortGroup: railSortGroup(effectiveStatus),
    };
  }).sort((a, b) => {
    const groupDiff = RAIL_GROUP_ORDER.indexOf(a.sortGroup) - RAIL_GROUP_ORDER.indexOf(b.sortGroup);
    if (groupDiff !== 0) return groupDiff;
    return b.utilization - a.utilization;
  });
}

export interface EventLogEntry {
  id: string;
  time: string;
  text: string;
  severity: "info" | "warning" | "critical";
  actionRequired: boolean;
  relatedInspectorId?: string;
}

export function getEventLogEntries(
  stage: ScenarioStage = "NORMAL_DAY",
  inspections: Inspection[] = INSPECTIONS,
): EventLogEntry[] {
  const unassignedCount = inspections.filter((i) => i.status === "Unassigned").length;
  const atRiskCount = inspections.filter((i) => i.status === "AtRisk").length;
  const busiest = [...activeInspectors()].sort((a, b) => b.utilization - a.utilization)[0];

  const entries: EventLogEntry[] = [
    {
      id: "event-shift-start",
      time: "6:45 AM",
      text: `Shift start confirmed for ${getActiveInspectorCount()} inspectors`,
      severity: "info",
      actionRequired: false,
    },
    {
      id: "event-unassigned",
      time: "6:50 AM",
      text: `${unassignedCount} inspections unassigned`,
      severity: "critical",
      actionRequired: true,
    },
    {
      id: "event-at-risk",
      time: "6:55 AM",
      text: `${atRiskCount} inspections at risk of missing their service window`,
      severity: "warning",
      actionRequired: false,
    },
  ];

  if (busiest && busiest.utilization >= CAPACITY_ATTENTION_THRESHOLD) {
    entries.push({
      id: "event-capacity",
      time: "6:58 AM",
      text: `${busiest.name} nearing capacity at ${busiest.utilization}% utilization`,
      severity: "warning",
      actionRequired: false,
      relatedInspectorId: busiest.id,
    });
  }

  if (
    stage === "INSPECTOR_ABSENT" ||
    stage === "IMPACT_CALCULATED" ||
    stage === "RECOVERY_OPTIONS" ||
    stage === "PLAN_APPROVED"
  ) {
    const inspector = getAbsenceScenarioInspector();
    const affectedCount = inspections.filter(
      (i) => i.assignedInspector === inspector.id,
    ).length;
    entries.push(
      {
        id: "event-absence",
        time: "7:05 AM",
        text: `${inspector.name} marked absent`,
        severity: "critical",
        actionRequired: true,
        relatedInspectorId: inspector.id,
      },
      {
        id: "event-absence-followup",
        time: "7:05 AM",
        text: `${affectedCount} assignments require review before recovery analysis is available`,
        severity: "warning",
        actionRequired: true,
        relatedInspectorId: inspector.id,
      },
    );
  }

  if (stage === "SCHEDULE_REBALANCED" || stage === "ACCELA_SYNCED") {
    entries.push({
      id: "event-rebalanced",
      time: "7:13 AM",
      text: "Recovery plan applied and synchronized with Accela",
      severity: "info",
      actionRequired: false,
    });
  }

  return entries;
}
