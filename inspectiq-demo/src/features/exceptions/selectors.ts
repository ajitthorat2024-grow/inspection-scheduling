import { INSPECTIONS } from "@/data/inspections";
import { INSPECTORS } from "@/data/inspectors";
import { getInspectionType } from "@/data/inspection-types";
import { getEffectiveInspectorStatus } from "@/features/operations/selectors";
import { DEMO_SUPERVISOR_NAME, RECOVERY_PLAN_ID, type ScenarioStage } from "@/data/scenario-state";
import type { AuditEvent, DistrictId, Inspection } from "@/types";

export type ExceptionTab = "action-required" | "monitoring" | "resolved-today";
export type ExceptionSeverity = "Critical" | "High" | "Medium" | "Low";
export type ExceptionStatus = "Open" | "Resolved";

export interface ExceptionRow {
  id: string;
  severity: ExceptionSeverity;
  title: string;
  description: string;
  affectedCount: number;
  district: DistrictId | null;
  recommendedAction: string;
  actionLabel: string;
  actionHref: string;
  owner: string;
  detectedAt: string;
  status: ExceptionStatus;
  tab: ExceptionTab;
  relatedInspectionIds: string[];
}

const ABSENCE_INSPECTOR_ID = "inspector-michael-rodriguez";
const CAPACITY_EXCEEDED_THRESHOLD = 90;

const ABSENCE_ACTIVE_STAGES: ScenarioStage[] = [
  "INSPECTOR_ABSENT",
  "IMPACT_CALCULATED",
  "RECOVERY_OPTIONS",
  "PLAN_APPROVED",
];
const ABSENCE_RESOLVED_STAGES: ScenarioStage[] = ["SCHEDULE_REBALANCED", "ACCELA_SYNCED"];

/**
 * Every row here is derived from real inspection/inspector/audit-event state.
 * Two of the spec's eight named exception types — Certification mismatch and
 * Applicant unavailable — have no scripted trigger anywhere in this backlog
 * (no scenario produces that condition), so they never appear here rather
 * than being faked; see README "Milestone 8" for the honest accounting.
 * Emergency inspection and Travel delay appear once Milestone 9's scenarios
 * inject that state.
 */
export function getExceptionRows(
  stage: ScenarioStage = "NORMAL_DAY",
  inspections: Inspection[] = INSPECTIONS,
): ExceptionRow[] {
  const rows: ExceptionRow[] = [];

  if (ABSENCE_ACTIVE_STAGES.includes(stage)) {
    const inspector = INSPECTORS.find((i) => i.id === ABSENCE_INSPECTOR_ID)!;
    const affected = inspections.filter((i) => i.assignedInspector === ABSENCE_INSPECTOR_ID);
    rows.push({
      id: "exception-absence",
      severity: "Critical",
      title: "Inspector unavailable",
      description: `${inspector.name} is absent; ${affected.length} inspections are affected.`,
      affectedCount: affected.length,
      district: inspector.homeDistrict,
      recommendedAction: "Review recovery options and approve a reassignment plan.",
      actionLabel: "Open recovery",
      actionHref: `/recovery/${RECOVERY_PLAN_ID}/impact`,
      owner: DEMO_SUPERVISOR_NAME,
      detectedAt: "7:05 AM",
      status: "Open",
      tab: "action-required",
      relatedInspectionIds: affected.map((i) => i.id),
    });
  } else if (ABSENCE_RESOLVED_STAGES.includes(stage)) {
    const inspector = INSPECTORS.find((i) => i.id === ABSENCE_INSPECTOR_ID)!;
    rows.push({
      id: "exception-absence",
      severity: "Critical",
      title: "Inspector unavailable",
      description: `${inspector.name}'s affected inspections were reassigned and synchronized with Accela.`,
      affectedCount: 0,
      district: inspector.homeDistrict,
      recommendedAction: "Recovery plan applied — no further action required.",
      actionLabel: "View audit trail",
      actionHref: "/audit",
      owner: DEMO_SUPERVISOR_NAME,
      detectedAt: "7:05 AM",
      status: "Resolved",
      tab: "resolved-today",
      relatedInspectionIds: [],
    });
  }

  for (const inspection of inspections.filter((i) => i.status === "Unassigned")) {
    const type = getInspectionType(inspection.inspectionType);
    rows.push({
      id: `exception-unassigned-${inspection.id}`,
      severity: "High",
      title: "Unassigned inspection",
      description: `${type.name} · ${inspection.permitNumber} has no assigned inspector.${
        inspection.specialInstructions ? ` ${inspection.specialInstructions}` : ""
      }`,
      affectedCount: 1,
      district: inspection.district,
      recommendedAction: "Assign a qualified inspector from the Schedule screen.",
      actionLabel: "Assign inspection",
      actionHref: "/schedule",
      owner: DEMO_SUPERVISOR_NAME,
      detectedAt: "6:50 AM",
      status: "Open",
      tab: "action-required",
      relatedInspectionIds: [inspection.id],
    });
  }

  const atRisk = inspections.filter((i) => i.status === "AtRisk");
  if (atRisk.length > 0) {
    const districts = Array.from(new Set(atRisk.map((i) => i.district)));
    rows.push({
      id: "exception-at-risk",
      severity: "Medium",
      title: "Appointments at risk",
      description: `${atRisk.length} inspection${atRisk.length === 1 ? "" : "s"} may miss its promised service window.`,
      affectedCount: atRisk.length,
      district: districts.length === 1 ? districts[0] : null,
      recommendedAction: "Review the schedule and adjust assignments before the window closes.",
      actionLabel: "Open in schedule",
      actionHref: "/schedule",
      owner: DEMO_SUPERVISOR_NAME,
      detectedAt: "6:55 AM",
      status: "Open",
      tab: "monitoring",
      relatedInspectionIds: atRisk.map((i) => i.id),
    });
  }

  const delayed = inspections.filter((i) => i.status === "Delayed");
  if (delayed.length > 0) {
    const districts = Array.from(new Set(delayed.map((i) => i.district)));
    rows.push({
      id: "exception-travel-delay",
      severity: "Medium",
      title: "Travel delay",
      description: `${delayed.length} inspection${delayed.length === 1 ? "" : "s"} running behind the original route plan.`,
      affectedCount: delayed.length,
      district: districts.length === 1 ? districts[0] : null,
      recommendedAction: "Confirm whether reassignment is worthwhile or notify the next applicant.",
      actionLabel: "Open in schedule",
      actionHref: "/schedule",
      owner: DEMO_SUPERVISOR_NAME,
      detectedAt: "6:55 AM",
      status: "Open",
      tab: "monitoring",
      relatedInspectionIds: delayed.map((i) => i.id),
    });
  }

  const activeInspectors = INSPECTORS.map((i) => ({ ...i, status: getEffectiveInspectorStatus(i, stage) })).filter(
    (i) => i.status !== "OffDuty" && i.status !== "Absent",
  );
  const busiest = [...activeInspectors].sort((a, b) => b.utilization - a.utilization)[0];
  if (busiest && busiest.utilization >= CAPACITY_EXCEEDED_THRESHOLD) {
    rows.push({
      id: "exception-capacity",
      severity: "Medium",
      title: "Capacity exceeded",
      description: `${busiest.name} is at ${busiest.utilization}% utilization, above the ${CAPACITY_EXCEEDED_THRESHOLD}% threshold.`,
      affectedCount: 1,
      district: busiest.homeDistrict,
      recommendedAction: "Consider redistributing upcoming work to a less-loaded inspector.",
      actionLabel: "View inspector",
      actionHref: `/inspectors/${busiest.id}`,
      owner: DEMO_SUPERVISOR_NAME,
      detectedAt: "6:58 AM",
      status: "Open",
      tab: "monitoring",
      relatedInspectionIds: [],
    });
  }

  return rows;
}

export interface ExceptionCounts {
  actionRequired: number;
  monitoring: number;
  resolvedToday: number;
}

export function getExceptionCounts(rows: ExceptionRow[]): ExceptionCounts {
  return {
    actionRequired: rows.filter((r) => r.tab === "action-required").length,
    monitoring: rows.filter((r) => r.tab === "monitoring").length,
    resolvedToday: rows.filter((r) => r.tab === "resolved-today").length,
  };
}

export function getExceptionEventHistory(row: ExceptionRow, auditEvents: AuditEvent[]): AuditEvent[] {
  if (row.relatedInspectionIds.length === 0) {
    return auditEvents.filter((e) => e.objectId === RECOVERY_PLAN_ID);
  }
  return auditEvents.filter((e) => row.relatedInspectionIds.includes(e.objectId));
}
