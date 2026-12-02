import { toMinutes } from "@/features/p2/calendar";
import type { P2InspectorDiscipline, P2InspectorDistrict, P2ScheduleRun } from "@/types/p2";

/**
 * Inspector overview rows: source capabilities (disciplines, districts),
 * recorded absences, and the load the saved proposal puts on each inspector.
 * Display arithmetic only (counts and minutes from the agent's saved
 * decisions); it never judges or changes an assignment.
 */
export interface InspectorOverviewRow {
  inspectorId: string;
  inspectorName: string;
  disciplines: string[];
  districts: string[];
  /** Absence dates recorded for the schedule date and its search window. */
  absentDates: string[];
  absentOnScheduleDate: boolean;
  /** Bookings on the schedule date in the selected proposal. */
  inspections: number;
  workMinutes: number;
  travelMinutes: number;
  firstStart: string | null;
  lastEnd: string | null;
  /** (work + travel) / shift length, 0–100+ (can exceed 100 only if a proposal overbooked). */
  utilizationPercent: number;
  /** Proposed later-business-day bookings (pending supervisor approval). */
  laterDayBookings: number;
}

export function buildInspectorRows(input: {
  run: P2ScheduleRun | null;
  scheduleDate: string | null;
  known: { inspectorId: string; inspectorName: string | null }[];
  disciplines: P2InspectorDiscipline[];
  districts: P2InspectorDistrict[];
  absences: { inspectorId: string; date: string }[];
  shiftStart: string;
  shiftEnd: string;
}): InspectorOverviewRow[] {
  const shiftMinutes = toMinutes(input.shiftEnd) - toMinutes(input.shiftStart);
  const assignments = input.run?.proposal?.assignments ?? input.run?.draftAssignments ?? [];
  const runDate = input.run?.scheduleDate ?? input.scheduleDate ?? "";

  return input.known.map((k) => {
    const own = assignments.filter(
      (a) => (a.result === "assigned" || a.result === "rescheduled_next_available") && a.proposedInspectorId === k.inspectorId && a.startTime && a.endTime,
    );
    const today = own.filter((a) => (a.proposedDate ?? runDate) === runDate).sort((x, y) => x.startTime!.localeCompare(y.startTime!));
    const workMinutes = today.reduce((n, a) => n + (toMinutes(a.endTime!) - toMinutes(a.startTime!)), 0);
    const travelMinutes = today.reduce((n, a) => n + a.travelMinutesBefore, 0);
    const absentDates = input.absences.filter((a) => a.inspectorId === k.inspectorId).map((a) => a.date);
    return {
      inspectorId: k.inspectorId,
      inspectorName: k.inspectorName ?? k.inspectorId,
      disciplines: [...new Set(input.disciplines.filter((d) => d.inspectorId === k.inspectorId && d.discipline).map((d) => d.discipline!))],
      districts: [...new Set(input.districts.filter((d) => d.inspectorId === k.inspectorId && d.district).map((d) => d.district!))],
      absentDates,
      absentOnScheduleDate: absentDates.includes(runDate),
      inspections: today.length,
      workMinutes,
      travelMinutes,
      firstStart: today[0]?.startTime ?? null,
      lastEnd: today.at(-1)?.endTime ?? null,
      utilizationPercent: shiftMinutes > 0 ? Math.round(((workMinutes + travelMinutes) / shiftMinutes) * 100) : 0,
      laterDayBookings: own.length - today.length,
    };
  });
}
