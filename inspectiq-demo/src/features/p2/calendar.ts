import { addDays, formatDay, isBusinessDay, schedulingWindow } from "@/server/p2/business-days";
import { inspectorLabel, type P2DisplayLookup } from "@/features/p2/decision-text";
import { bookingStatusRule, proposalStatusLabel } from "@/features/p2/schedule-status";
import { ESTIMATED_TRAVEL_LABEL, TRAVEL_TYPE_LABELS } from "@/features/p2/travel-labels";
import type { P2AssignmentResult, P2ProposedAssignment, P2ScheduleRun, P2TravelType } from "@/types/p2";

/**
 * Day-calendar view model for the Proposed Schedule page. Layout only: it
 * places the agent's saved bookings on a time scale, marks recorded absences,
 * and shows the gaps between blocks as free time. It never chooses an
 * inspector, day, or time. "Eligible" inspectors are exactly the ones the
 * agent recorded as checked (unassignedEvidence) — code does not work them out.
 */

/** Inspection blocks: "scheduled", "proposed" (awaiting the supervisor), or "rejected" (a rejected proposal opened from History). */
export type CalendarBlockKind = "scheduled" | "proposed" | "rejected" | "travel";

export interface CalendarBlock {
  kind: CalendarBlockKind;
  /** Minutes from midnight. */
  from: number;
  to: number;
  inspectionNo: string;
  label: string;
  selected: boolean;
  /** Booked with an inspector who is marked absent on this day: needs reassignment. */
  atRisk: boolean;
  /** Travel blocks: the saved travel minutes and type (type is absent on decisions saved before the POC simulator). */
  travel?: { minutes: number; type: P2TravelType | null };
  /** Inspection blocks reached without travel: why (remote / LRI, or same parcel as the previous stop). */
  noTravelReason?: string;
  /** The inspection's fixed source start time (only for fixed-time inspections). */
  fixedTime?: string;
  /** An open Intervention Required item. */
  interventionRequired?: boolean;
  /** A supervisor's manual booking (exception: it bypasses a safety condition). */
  supervisorOverride?: { exception: boolean; text: string };
}

export interface CalendarRow {
  inspectorId: string;
  inspectorName: string;
  absent: boolean;
  /** In the selected inspection's agent-checked list of qualified inspectors. */
  highlighted: boolean;
  /** Bookings on this day that belong to an absent inspector (0 when none). */
  atRisk: number;
  blocks: CalendarBlock[];
  free: { from: number; to: number }[];
}

export interface CalendarSelection {
  inspectionNo: string;
  result: P2AssignmentResult;
  requiredDiscipline: string;
  /** The agent found no safe slot on the original day (rescheduled or unassigned). */
  noSafeSlotToday: boolean;
  proposed: { date: string; dayLabel: string; startTime: string; endTime: string; inspectorId: string; inspectorName: string } | null;
  changeNote: string | null;
  eligibleInspectorIds: string[];
}

export interface CalendarPickItem {
  inspectionNo: string;
  result: P2AssignmentResult;
  requiredDiscipline: string;
  proposedDate: string | null;
}

export interface DayCalendarModel {
  day: string;
  dayLabel: string;
  originalDate: string;
  isOriginalDay: boolean;
  isBusinessDay: boolean;
  inWindow: boolean;
  prevDay: string;
  nextDay: string;
  /** Original day + the five-business-day search window, with the number of bookings on each. */
  window: { date: string; label: string; isOriginal: boolean; bookings: number }[];
  shiftStart: number;
  shiftEnd: number;
  rows: CalendarRow[];
  selection: CalendarSelection | null;
  /** Unresolved and rescheduled inspections that can be selected. */
  pickList: CalendarPickItem[];
  /** Bookings on this day held by inspectors marked absent (critical: they need reassignment). */
  atRiskCount: number;
  /** The shown proposal is supervisor-approved: all its bookings are scheduled. */
  approved: boolean;
  /** The shown proposal was rejected by the supervisor: none of its bookings is scheduled. */
  rejected: boolean;
  /** The proposal's status in the export's words (ProposalStatus). */
  proposalStatus: string;
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

const dayOf = (a: P2ProposedAssignment, runDate: string) => a.proposedDate ?? runDate;
export const booked = (a: P2ProposedAssignment) =>
  (a.result === "assigned" || a.result === "rescheduled_next_available") && !!a.proposedInspectorId && !!a.startTime && !!a.endTime;


export function buildDayCalendar(input: {
  run: P2ScheduleRun;
  day: string | null;
  selectedInspectionNo: string | null;
  lookup: P2DisplayLookup;
  /** Absences recorded now (e.g. marked after the proposal was made); merged with the run's own. */
  absences?: { inspectorId: string; date: string }[];
  /** Whether the supervisor has approved this proposal. */
  approved?: boolean;
  /** Whether the supervisor has rejected this proposal. */
  rejected?: boolean;
  /**
   * An unapproved recovery or review: the bookings of the approved schedule it
   * revises. A booking identical to its approved one stays scheduled; only
   * changed or new bookings are proposed. An initial proposal ignores it: until
   * approved, all its bookings are proposed.
   */
  approvedAssignments?: P2ProposedAssignment[] | null;
  /** InspectionNos with an open Intervention Required item. */
  interventionOpen?: string[];
  /** Supervisor manual bookings shown on the calendar, by InspectionNo. */
  supervisorOverrides?: Record<string, { exception: boolean; text: string }>;
}): DayCalendarModel {
  const approved = input.approved === true;
  const rejected = !approved && input.rejected === true;
  // The same rule and words as the export's ScheduleStatus (features/p2/schedule-status.ts).
  const kindOf = bookingStatusRule(input.run, { approved, rejected, approvedAssignments: input.approvedAssignments ?? null });
  const { run, lookup } = input;
  const originalDate = run.scheduleDate;
  const day = input.day && /^\d{4}-\d{2}-\d{2}$/.test(input.day) ? input.day : originalDate;
  const assignments = run.proposal?.assignments ?? run.draftAssignments;
  const window = schedulingWindow(originalDate);
  const windowDays = [originalDate, ...window.searchDays];
  const shiftStart = toMinutes(run.assumptions.shiftStart);
  const shiftEnd = toMinutes(run.assumptions.shiftEnd);

  const selectedDecision = input.selectedInspectionNo ? (assignments.find((a) => a.inspectionNo === input.selectedInspectionNo) ?? null) : null;
  const eligible = new Set(selectedDecision?.unassignedEvidence?.qualifiedInspectorsConsidered ?? []);
  const openItems = new Set(input.interventionOpen ?? []);
  const absentToday = new Set([...run.absenceEntries, ...(input.absences ?? [])].filter((a) => a.date === day).map((a) => a.inspectorId));

  const rows = new Map<string, CalendarRow>();
  const row = (id: string): CalendarRow => {
    let r = rows.get(id);
    if (!r) {
      r = {
        inspectorId: id,
        inspectorName: inspectorLabel(id, lookup),
        absent: absentToday.has(id),
        highlighted: eligible.has(id),
        atRisk: 0,
        blocks: [],
        free: [],
      };
      rows.set(id, r);
    }
    return r;
  };

  if (isBusinessDay(day)) {
    for (const a of assignments) {
      if (!booked(a) || dayOf(a, originalDate) !== day) continue;
      const start = toMinutes(a.startTime!);
      const end = toMinutes(a.endTime!);
      const r = row(a.proposedInspectorId!);
      const selected = a.inspectionNo === input.selectedInspectionNo;
      const atRisk = r.absent;
      if (atRisk) r.atRisk += 1;
      // The saved travel minutes and type are shown as saved; nothing is recalculated for display.
      if (a.travelMinutesBefore > 0) {
        r.blocks.push({
          kind: "travel",
          from: start - a.travelMinutesBefore,
          to: start,
          inspectionNo: a.inspectionNo,
          label: a.travelType === "simulated" ? `${ESTIMATED_TRAVEL_LABEL} · ${a.travelMinutesBefore} min` : `Travel ${a.travelMinutesBefore} min`,
          selected,
          atRisk,
          travel: { minutes: a.travelMinutesBefore, type: a.travelType ?? null },
        });
      }
      const noTravelReason =
        a.travelMinutesBefore === 0 && (a.travelType === "remote_lri" || a.travelType === "same_parcel") ? TRAVEL_TYPE_LABELS[a.travelType] : undefined;
      const fixedTime = lookup.inspections[a.inspectionNo]?.scheduledStartTime ?? undefined;
      const interventionRequired = openItems.has(a.inspectionNo);
      const supervisorOverride = input.supervisorOverrides?.[a.inspectionNo];
      r.blocks.push({
        kind: kindOf(a),
        from: start,
        to: end,
        inspectionNo: a.inspectionNo,
        label:
          `${a.inspectionNo} · ${a.startTime}–${a.endTime}${noTravelReason ? ` · ${noTravelReason}` : ""}${atRisk ? " · inspector absent — needs reassignment" : ""}` +
          `${fixedTime ? ` · Fixed time ${fixedTime}` : ""}${interventionRequired ? " · Intervention required" : ""}` +
          `${supervisorOverride ? ` · ${supervisorOverride.exception ? "Supervisor exception" : "Supervisor override"}: ${supervisorOverride.text}` : ""}`,
        noTravelReason,
        selected,
        atRisk,
        ...(fixedTime ? { fixedTime } : {}),
        ...(interventionRequired ? { interventionRequired } : {}),
        ...(supervisorOverride ? { supervisorOverride } : {}),
      });
    }
    for (const id of absentToday) row(id);
    for (const id of eligible) row(id);
  }

  for (const r of rows.values()) {
    r.blocks.sort((x, y) => x.from - y.from);
    if (r.absent) continue;
    let cursor = shiftStart;
    for (const b of r.blocks) {
      if (b.from > cursor) r.free.push({ from: cursor, to: Math.min(b.from, shiftEnd) });
      cursor = Math.max(cursor, b.to);
    }
    if (cursor < shiftEnd) r.free.push({ from: cursor, to: shiftEnd });
  }

  const selection: CalendarSelection | null = selectedDecision
    ? {
        inspectionNo: selectedDecision.inspectionNo,
        result: selectedDecision.result,
        requiredDiscipline: selectedDecision.requiredDiscipline,
        noSafeSlotToday: selectedDecision.result === "rescheduled_next_available" || selectedDecision.result === "unassigned",
        proposed:
          selectedDecision.result === "rescheduled_next_available" && selectedDecision.proposedDate && selectedDecision.startTime && selectedDecision.endTime
            ? {
                date: selectedDecision.proposedDate,
                dayLabel: formatDay(selectedDecision.proposedDate),
                startTime: selectedDecision.startTime,
                endTime: selectedDecision.endTime,
                inspectorId: selectedDecision.proposedInspectorId!,
                inspectorName: inspectorLabel(selectedDecision.proposedInspectorId, lookup),
              }
            : null,
        changeNote: selectedDecision.changeNote ?? null,
        eligibleInspectorIds: [...eligible],
      }
    : null;

  return {
    day,
    dayLabel: formatDay(day),
    originalDate,
    isOriginalDay: day === originalDate,
    isBusinessDay: isBusinessDay(day),
    inWindow: windowDays.includes(day),
    prevDay: addDays(day, -1),
    nextDay: addDays(day, 1),
    window: windowDays.map((d) => ({
      date: d,
      label: formatDay(d),
      isOriginal: d === originalDate,
      bookings: assignments.filter((a) => booked(a) && dayOf(a, originalDate) === d).length,
    })),
    shiftStart,
    shiftEnd,
    // Absent inspectors with bookings first (critical), then highlighted (agent-checked) inspectors, then by name.
    rows: [...rows.values()].sort(
      (x, y) =>
        Number(y.atRisk > 0) - Number(x.atRisk > 0) ||
        Number(y.highlighted) - Number(x.highlighted) ||
        x.inspectorName.localeCompare(y.inspectorName),
    ),
    atRiskCount: [...rows.values()].reduce((n, r) => n + r.atRisk, 0),
    approved,
    rejected,
    proposalStatus: proposalStatusLabel({ approved, rejected }),
    selection,
    pickList: assignments
      .filter((a) => a.result !== "assigned")
      .map((a) => ({ inspectionNo: a.inspectionNo, result: a.result, requiredDiscipline: a.requiredDiscipline, proposedDate: a.proposedDate ?? null })),
  };
}
