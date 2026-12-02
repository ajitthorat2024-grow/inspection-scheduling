import { INSPECTORS } from "@/data/inspectors";
import { INSPECTIONS } from "@/data/inspections";
import { getInspectionType } from "@/data/inspection-types";
import { calculateTravelTime } from "@/lib/routing/calculate-travel-time";
import { calculateInspectorEligibility } from "@/lib/eligibility/calculate-inspector-eligibility";
import { formatClockTime } from "@/lib/format";
import { getEffectiveInspectorStatus } from "@/features/operations/selectors";
import type { ScenarioStage } from "@/data/scenario-state";
import type {
  DistrictId,
  Inspection,
  InspectionStatus,
  Inspector,
  Priority,
  Skill,
  Trade,
} from "@/types";

/**
 * Fixed narrative "now" for the schedule view's current-time indicator.
 * Never a live clock (CLAUDE.md: synthetic deterministic data only) — chosen
 * to sit between the seed data's completed morning cluster and its remaining
 * scheduled work, so the line lands somewhere plausible on the timeline.
 */
export const SCHEDULE_CURRENT_TIME_ISO = "2026-09-18T10:35:00";
/**
 * The fixed synthetic demo day (same date as SCHEDULE_CURRENT_TIME_ISO) —
 * all 42 seeded inspections live here. Used only to decide whether to show
 * the calibrated "now" line on the timeline; NOT the day-selector's anchor
 * (see getScheduleDays) — real permit-intake submissions carry real dates,
 * so the 7-day window has to be anchored to the real calendar date or a
 * request for "tomorrow" would never land inside it.
 */
export const SCHEDULE_TODAY_DATE = "2026-09-18";
export const SCHEDULE_DAY_COUNT = 7;

/** Real calendar "today" in US Eastern time (this county is in NC) — the
 *  anchor for the Schedule day-selector's 7-day window, so a real intake
 *  request for "today"/"tomorrow"/"day after" lands on the right tab. */
export function getRealTodayDateString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export const TIMELINE_START_MINUTES = 7 * 60 + 30;
export const TIMELINE_END_MINUTES = 16 * 60 + 30;
export const HOUR_WIDTH_PX = 120;
export const LANE_HEIGHT_PX = 72;
export const LABEL_COLUMN_PX = 220;
export const MINUTE_WIDTH_PX = HOUR_WIDTH_PX / 60;

export const UNASSIGNED_LANE_ID = "unassigned";

function minutesSinceMidnight(iso: string): number {
  const date = new Date(iso);
  return date.getHours() * 60 + date.getMinutes();
}

/** Parses a "YYYY-MM-DD" string as a local-time date (never UTC — a bare
 *  Date("YYYY-MM-DD") parse is UTC midnight, which can roll back a day
 *  once formatted in a timezone behind UTC). */
function toLocalDate(dateStr: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function toDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export interface ScheduleDay {
  /** "YYYY-MM-DD" */
  date: string;
  /** e.g. "Fri 18" */
  label: string;
  isToday: boolean;
}

/** The 7-day window the Schedule screen's day selector offers: real
 *  calendar today through 6 days out, so a request for a future date (e.g.
 *  a real permit intake landing 2 days from now) is actually visible
 *  somewhere, instead of every inspection being silently projected onto a
 *  single fixed day regardless of its real service-window date. */
export function getScheduleDays(): ScheduleDay[] {
  const base = toLocalDate(getRealTodayDateString());
  return Array.from({ length: SCHEDULE_DAY_COUNT }, (_, i) => {
    const date = new Date(base);
    date.setDate(date.getDate() + i);
    const dateStr = toDateString(date);
    return {
      date: dateStr,
      label: date.toLocaleDateString("en-US", { weekday: "short", day: "numeric" }),
      isToday: i === 0,
    };
  });
}

/** e.g. "Friday, September 18, 2026" — for the Schedule header. */
export function formatScheduleDateHeading(dateStr: string): string {
  return toLocalDate(dateStr).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export interface ScheduleAppointment {
  inspectionId: string;
  inspectorId: string | null;
  permitNumber: string;
  inspectionTypeName: string;
  district: DistrictId;
  trade: Trade;
  status: InspectionStatus;
  priority: Priority;
  address: string;
  /** "YYYY-MM-DD", from the inspection's real serviceWindowStart date. */
  date: string;
  startMinutes: number;
  durationMinutes: number;
  windowLabel: string;
  serviceWindowStart: string;
  serviceWindowEnd: string;
}

export function getScheduleAppointments(
  inspections: Inspection[] = INSPECTIONS,
): ScheduleAppointment[] {
  return inspections.map((inspection) => {
    const type = getInspectionType(inspection.inspectionType);
    return {
      inspectionId: inspection.id,
      inspectorId: inspection.assignedInspector,
      permitNumber: inspection.permitNumber,
      inspectionTypeName: type.name,
      district: inspection.district,
      trade: inspection.trade,
      status: inspection.status,
      priority: inspection.priority,
      address: inspection.address,
      date: inspection.serviceWindowStart.slice(0, 10),
      startMinutes: minutesSinceMidnight(inspection.serviceWindowStart),
      durationMinutes: inspection.estimatedDuration,
      windowLabel: `${formatClockTime(inspection.serviceWindowStart)}–${formatClockTime(inspection.serviceWindowEnd)}`,
      serviceWindowStart: inspection.serviceWindowStart,
      serviceWindowEnd: inspection.serviceWindowEnd,
    };
  });
}

/** Scopes appointments down to one day of the schedule's 7-day window. */
export function filterAppointmentsByDate(
  appointments: ScheduleAppointment[],
  date: string,
): ScheduleAppointment[] {
  return appointments.filter((appointment) => appointment.date === date);
}

export interface ScheduleFilters {
  district: DistrictId | "all";
  trade: Trade | "all";
  status: InspectionStatus | "all";
}

export const DEFAULT_SCHEDULE_FILTERS: ScheduleFilters = {
  district: "all",
  trade: "all",
  status: "all",
};

export function filterScheduleAppointments(
  appointments: ScheduleAppointment[],
  filters: ScheduleFilters,
): ScheduleAppointment[] {
  return appointments.filter((appointment) => {
    if (filters.district !== "all" && appointment.district !== filters.district) return false;
    if (filters.trade !== "all" && appointment.trade !== filters.trade) return false;
    if (filters.status !== "all" && appointment.status !== filters.status) return false;
    return true;
  });
}

export interface ScheduleLane {
  id: string;
  name: string;
  avatar: string;
  skills: Skill[];
  homeDistrict: DistrictId | null;
  appointments: ScheduleAppointment[];
}

/**
 * Every inspector gets a lane (even Off duty ones, per the spec's timeline
 * layout), plus one pseudo-lane for unassigned inspections so they remain
 * visible and draggable onto a real inspector. Takes an optional `inspectors`
 * roster (same additive pattern as `inspections`) so the reactive store's
 * live roster — after an add/remove — produces matching lanes.
 */
export function getScheduleLanes(
  appointments: ScheduleAppointment[],
  inspectors: Inspector[] = INSPECTORS,
): ScheduleLane[] {
  const unassigned: ScheduleLane = {
    id: UNASSIGNED_LANE_ID,
    name: "Unassigned",
    avatar: "—",
    skills: [],
    homeDistrict: null,
    appointments: appointments.filter((a) => a.inspectorId === null),
  };

  const inspectorLanes: ScheduleLane[] = inspectors.map((inspector) => ({
    id: inspector.id,
    name: inspector.name,
    avatar: inspector.avatar,
    skills: inspector.skills,
    homeDistrict: inspector.homeDistrict,
    appointments: appointments.filter((a) => a.inspectorId === inspector.id),
  }));

  return [unassigned, ...inspectorLanes];
}

export interface ScheduleCardLayout {
  column: number;
  columnCount: number;
}

/**
 * Detects same-lane appointments whose time windows overlap and assigns
 * each a side-by-side column instead of letting them fully stack. This
 * matters most for the Unassigned pseudo-lane: unlike a real inspector's
 * schedule (where the eligibility engine prevents double-booking), two
 * unassigned inspections can genuinely share a time window, and without
 * this, one card renders completely on top of the other — clicking or
 * dragging always hits whichever was drawn last, silently grabbing the
 * wrong inspection.
 */
export function assignOverlapColumns(
  appointments: ScheduleAppointment[],
): Map<string, ScheduleCardLayout> {
  const layout = new Map<string, ScheduleCardLayout>();
  const sorted = [...appointments].sort((a, b) => a.startMinutes - b.startMinutes);

  let cluster: ScheduleAppointment[] = [];
  let clusterEnd = -Infinity;

  function flushCluster() {
    if (cluster.length === 0) return;
    const columnEnds: number[] = [];
    const assigned: { id: string; column: number }[] = [];
    for (const appt of cluster) {
      let column = columnEnds.findIndex((end) => appt.startMinutes >= end);
      if (column === -1) {
        column = columnEnds.length;
        columnEnds.push(0);
      }
      columnEnds[column] = appt.startMinutes + appt.durationMinutes;
      assigned.push({ id: appt.inspectionId, column });
    }
    const columnCount = columnEnds.length;
    for (const { id, column } of assigned) {
      layout.set(id, { column, columnCount });
    }
    cluster = [];
    clusterEnd = -Infinity;
  }

  for (const appt of sorted) {
    if (cluster.length > 0 && appt.startMinutes >= clusterEnd) {
      flushCluster();
    }
    cluster.push(appt);
    clusterEnd = Math.max(clusterEnd, appt.startMinutes + appt.durationMinutes);
  }
  flushCluster();

  return layout;
}

export interface ScheduleListRow {
  inspectionId: string;
  time: string;
  inspectionTypeName: string;
  permitNumber: string;
  address: string;
  district: DistrictId;
  inspectorName: string;
  windowLabel: string;
  /** Service window start, from Inspection.serviceWindowStart. */
  windowStartLabel: string;
  /** Service window end, from Inspection.serviceWindowEnd. */
  windowEndLabel: string;
  durationLabel: string;
  priority: Priority;
  status: InspectionStatus;
  riskLabel: string;
}

function riskLabelFor(status: InspectionStatus): string {
  switch (status) {
    case "AtRisk":
      return "At risk";
    case "Delayed":
      return "Delayed";
    case "Unassigned":
      return "Unassigned";
    default:
      return "On track";
  }
}

export function getScheduleListRows(
  appointments: ScheduleAppointment[],
): ScheduleListRow[] {
  return [...appointments]
    .sort((a, b) => a.startMinutes - b.startMinutes)
    .map((appointment) => {
      const inspector = INSPECTORS.find((i) => i.id === appointment.inspectorId);
      return {
        inspectionId: appointment.inspectionId,
        time: appointment.windowLabel.split("–")[0],
        inspectionTypeName: appointment.inspectionTypeName,
        permitNumber: appointment.permitNumber,
        address: appointment.address,
        district: appointment.district,
        inspectorName: inspector ? inspector.name : "Unassigned",
        windowLabel: appointment.windowLabel,
        windowStartLabel: formatClockTime(appointment.serviceWindowStart),
        windowEndLabel: formatClockTime(appointment.serviceWindowEnd),
        durationLabel: `${appointment.durationMinutes} min`,
        priority: appointment.priority,
        status: appointment.status,
        riskLabel: riskLabelFor(appointment.status),
      };
    });
}

// --- Drag/drop reassignment validation ---

export type ReassignmentLevel = "valid" | "soft-risk" | "invalid";

export interface ReassignmentValidation {
  level: ReassignmentLevel;
  reasons: string[];
  addedTravelMinutes: number;
  projectedUtilization: number;
}

export interface PendingScheduleChange {
  inspectionId: string;
  fromInspectorId: string | null;
  toInspectorId: string | null;
  addedTravelMinutes: number;
  projectedUtilization: number;
}

/** Applies staged-but-not-yet-committed drag/drop changes so validation and
 *  lane rendering both account for edits the supervisor has already made in
 *  this review session, before "Review changes" commits them to the store. */
export function applyPendingOverrides(
  inspections: Inspection[],
  pendingChanges: PendingScheduleChange[],
): Inspection[] {
  if (pendingChanges.length === 0) return inspections;
  const overrideByInspectionId = new Map(
    pendingChanges.map((change) => [change.inspectionId, change.toInspectorId]),
  );
  return inspections.map((inspection) =>
    overrideByInspectionId.has(inspection.id)
      ? { ...inspection, assignedInspector: overrideByInspectionId.get(inspection.id) ?? null }
      : inspection,
  );
}

const SOFT_RISK_ADDED_TRAVEL_MINUTES = 15;
const SOFT_RISK_UTILIZATION_PERCENT = 90;

function effectiveInspector(inspector: Inspector, stage: ScenarioStage): Inspector {
  return { ...inspector, status: getEffectiveInspectorStatus(inspector, stage) };
}

export function validateReassignment(
  inspectionId: string,
  targetInspectorId: string,
  inspections: Inspection[] = INSPECTIONS,
  stage: ScenarioStage = "NORMAL_DAY",
  inspectors: Inspector[] = INSPECTORS,
): ReassignmentValidation {
  const inspection = inspections.find((i) => i.id === inspectionId);
  const targetInspector = inspectors.find((i) => i.id === targetInspectorId);

  if (!inspection || !targetInspector) {
    return { level: "invalid", reasons: ["Unknown inspection or inspector."], addedTravelMinutes: 0, projectedUtilization: 0 };
  }

  const inspectionType = getInspectionType(inspection.inspectionType);
  const target = effectiveInspector(targetInspector, stage);
  const currentAssignments = inspections.filter(
    (i) => i.assignedInspector === targetInspectorId && i.id !== inspectionId,
  );

  const eligibility = calculateInspectorEligibility(target, inspection, inspectionType, {
    currentAssignments,
  });

  if (!eligibility.eligible) {
    return {
      level: "invalid",
      reasons: eligibility.reasons,
      addedTravelMinutes: 0,
      projectedUtilization: targetInspector.utilization,
    };
  }

  const priorStop = currentAssignments
    .filter((i) => Date.parse(i.serviceWindowEnd) <= Date.parse(inspection.serviceWindowStart))
    .sort((a, b) => Date.parse(b.serviceWindowEnd) - Date.parse(a.serviceWindowEnd))[0];

  const fromLocation = priorStop
    ? { latitude: priorStop.latitude, longitude: priorStop.longitude }
    : targetInspector.currentLocation;
  const addedTravelMinutes = calculateTravelTime(fromLocation, {
    latitude: inspection.latitude,
    longitude: inspection.longitude,
  }).minutes;

  const projectedWorkMinutes =
    currentAssignments.reduce((sum, i) => sum + i.estimatedDuration, 0) +
    inspection.estimatedDuration +
    targetInspector.travelMinutes +
    addedTravelMinutes;
  const projectedUtilization = Math.round(
    (projectedWorkMinutes / targetInspector.maxDailyMinutes) * 100,
  );

  const isSoftRisk =
    addedTravelMinutes >= SOFT_RISK_ADDED_TRAVEL_MINUTES ||
    projectedUtilization >= SOFT_RISK_UTILIZATION_PERCENT;

  return {
    level: isSoftRisk ? "soft-risk" : "valid",
    reasons: isSoftRisk
      ? [`This change adds ${addedTravelMinutes} travel minutes and moves utilization to ${projectedUtilization}%.`]
      : [],
    addedTravelMinutes,
    projectedUtilization,
  };
}
