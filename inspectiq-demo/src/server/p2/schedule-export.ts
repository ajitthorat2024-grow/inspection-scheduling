import ExcelJS from "exceljs";
import { booked } from "@/features/p2/calendar";
import { SUPERVISOR_EXCEPTION_LABEL, SUPERVISOR_OVERRIDE_LABEL, describeIntervention, type InterventionItem } from "@/features/p2/interventions";
import {
  bookingStatusRule,
  PROPOSAL_STATUS,
  proposalStatusLabel,
  SCHEDULE_STATUS,
  type ProposalStatusContext,
} from "@/features/p2/schedule-status";
import type { P2Repository } from "@/server/p2/repository";
import type { P2Inspection, P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

/**
 * Excel export of the current schedule ("Inspections Due" sheet), one row per
 * source inspection: the supervisor's 21 columns in order, then TravelType,
 * ReasonCode and ProposalStatus. ScheduleDate, times, inspector, travel and
 * reason code carry the saved decisions exactly (nothing is recalculated).
 * ScheduleStatus and ProposalStatus are application workflow state — whether
 * the supervisor has approved — never chosen by the agent.
 * Read-only: it reformats saved decisions and never changes them.
 */

type Cell = string | number | Date | null;

/** The export's columns, in order. Widths follow the supplied daily report where it has the column. */
const COLUMNS = [
  { header: "SERV_PROV_CODE", width: 16.36 },
  { header: "RecordID", width: 22.91 },
  { header: "RecordType", width: 37.82 },
  { header: "InspectionNo", width: 11.63 },
  { header: "Inspection Team", width: 34.82 },
  { header: "InspectionType", width: 42.91 },
  { header: "ParcelNumber", width: 12.82 },
  { header: "InspectorID", width: 12 },
  { header: "InspectorName", width: 20.63 },
  { header: "InspectionDistrict", width: 15.18 },
  { header: "ScheduleStatus", width: 40 },
  { header: "ScheduleDate", width: 12.18 },
  { header: "ScheduledStartTime", width: 17.36 },
  { header: "ScheduledEndTime", width: 17.36 },
  { header: "InspectionTime", width: 14 },
  { header: "TravelTime", width: 11 },
  { header: "RecordTypeAlias", width: 37 },
  { header: "SITE_ADDR", width: 33.91 },
  { header: "SITECITY", width: 13.82 },
  { header: "SITESTATE", width: 9.18 },
  { header: "SITEZIP", width: 6.82 },
  // Added after the supervisor's 21 columns (existing column positions unchanged).
  { header: "TravelType", width: 14 },
  { header: "ReasonCode", width: 30 },
  { header: "ProposalStatus", width: 28 },
  // Supervisor intervention (after the existing columns; positions above unchanged).
  { header: "Intervention", width: 36 },
  { header: "SupervisorAction", width: 60 },
  { header: "AgentOriginalResult", width: 44 },
] as const;

type ColumnHeader = (typeof COLUMNS)[number]["header"];
export const EXPORT_HEADERS: ColumnHeader[] = COLUMNS.map((c) => c.header);

// Status words and the scheduled/proposed rule are shared with the calendar (features/p2/schedule-status.ts).
export { PROPOSAL_STATUS, SCHEDULE_STATUS };

/** Excel serial date (days since 1899-12-30) for a YYYY-MM-DD date, as the report stores it. */
function excelDate(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

/** Excel time-of-day for HH:MM, as the report stores it (a time on 1899-12-30). */
function excelTime(hhmm: string): Date {
  return new Date(`1899-12-30T${hhmm}:00.000Z`);
}

const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Numbers stay numbers (as in the report); anything else is kept as text. */
function numberOrText(value: string | null): number | string | null {
  if (value === null || value === "") return null;
  return /^\d+$/.test(value) ? Number(value) : value;
}

export interface ScheduleExportInput extends ProposalStatusContext {
  run: P2ScheduleRun;
  inspections: P2Inspection[];
  inspectorNames: Record<string, string | null>;
  /**
   * Intervention Required items of the proposal (the run passed is then the
   * schedule with the supervisor's actions shown on top; the agent's original
   * result is kept in AgentOriginalResult).
   */
  interventionItems?: InterventionItem[];
}

/** ScheduleStatus of one booking (workflow state only; the same rule as the calendar). */
function exportBookingStatus(input: ScheduleExportInput): (a: P2ProposedAssignment) => string {
  const statusOf = bookingStatusRule(input.run, input);
  return (a) => SCHEDULE_STATUS[statusOf(a)];
}

/** The intervention columns of one row: open item, supervisor action (exceptions marked), and the agent's original result. */
function interventionCells(item: InterventionItem | undefined): Pick<Record<ColumnHeader, Cell>, "Intervention" | "SupervisorAction" | "AgentOriginalResult"> {
  if (!item) return { Intervention: null, SupervisorAction: null, AgentOriginalResult: null };
  const x = item.lastAction;
  const original = x?.originalDecision;
  return {
    Intervention: `${item.status} · ${item.category}`,
    SupervisorAction: x
      ? `${x.exception ? SUPERVISOR_EXCEPTION_LABEL : SUPERVISOR_OVERRIDE_LABEL}: ${describeIntervention(x)} — ${x.supervisor}: ${x.reason}${x.exceptionReason ? ` (exception reason: ${x.exceptionReason})` : ""}`
      : null,
    AgentOriginalResult: original
      ? `${original.result}${original.proposedInspectorId ? ` ${original.proposedInspectorId} ${original.proposedDate ?? ""} ${original.startTime ?? ""}–${original.endTime ?? ""}` : ""} (${original.reasonCode})`
      : null,
  };
}

/** One row per source inspection, cells in EXPORT_HEADERS order. */
export function scheduleExportRows(input: ScheduleExportInput): Cell[][] {
  const { run, inspections, inspectorNames } = input;
  const decisions = new Map((run.proposal?.assignments ?? []).map((a) => [a.inspectionNo, a]));
  const statusOf = exportBookingStatus(input);
  const proposalStatus = proposalStatusLabel(input);
  const itemByNo = new Map((input.interventionItems ?? []).map((x) => [x.inspectionNo, x]));

  return inspections.map((i) => {
    const a = decisions.get(i.inspectionNo);
    let date = i.scheduleDate;
    let start = i.scheduledStartTime;
    let end: string | null = null;
    let inspectorId: string | null = null;
    let inspectorName = i.currentInspectorName;
    let status: string = SCHEDULE_STATUS.notPlanned;
    // Travel exactly as saved with the decision (never recalculated for the export).
    let travel: number | null = null;
    if (a) {
      inspectorId = a.proposedInspectorId;
      if (booked(a)) {
        date = a.proposedDate ?? run.scheduleDate;
        start = a.startTime;
        end = a.endTime;
        inspectorName = inspectorNames[a.proposedInspectorId!] ?? a.proposedInspectorId;
        status = statusOf(a);
        travel = a.travelMinutesBefore;
      } else {
        // No slot: the inspection stays on its original day, without a time or inspector.
        date = a.originalDate ?? i.scheduleDate;
        start = null;
        inspectorName = null;
        status = a.result === "needs_clarification" ? SCHEDULE_STATUS.needs_clarification : SCHEDULE_STATUS.unassigned;
      }
    }
    const row: Record<ColumnHeader, Cell> = {
      SERV_PROV_CODE: i.servProvCode,
      RecordID: i.recordId,
      RecordType: i.recordType,
      InspectionNo: numberOrText(i.inspectionNo),
      "Inspection Team": i.inspectionTeam,
      InspectionType: i.inspectionType,
      ParcelNumber: numberOrText(i.parcelNumber),
      InspectorID: inspectorId,
      InspectorName: inspectorName,
      InspectionDistrict: numberOrText(i.inspectionDistrict),
      ScheduleStatus: status,
      ScheduleDate: date ? excelDate(date) : null,
      ScheduledStartTime: start ? excelTime(start) : null,
      ScheduledEndTime: end ? excelTime(end) : null,
      // Inspection duration in minutes (end − start) for a scheduled row.
      InspectionTime: start && end ? minutesOf(end) - minutesOf(start) : null,
      TravelTime: travel,
      RecordTypeAlias: i.recordTypeAlias,
      SITE_ADDR: i.siteAddress,
      SITECITY: i.siteCity,
      SITESTATE: i.siteState,
      SITEZIP: numberOrText(i.siteZip),
      TravelType: a && booked(a) ? (a.travelType ?? null) : null,
      ReasonCode: a?.reasonCode ?? null,
      ProposalStatus: a ? proposalStatus : null,
      ...interventionCells(itemByNo.get(i.inspectionNo)),
    };
    return EXPORT_HEADERS.map((h) => row[h]);
  });
}

/** The .xlsx file: one "Inspections Due" sheet in EXPORT_HEADERS order. */
export async function buildScheduleWorkbook(input: ScheduleExportInput): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Inspections Due");
  sheet.columns = COLUMNS.map((c) => ({ header: c.header, width: c.width }));
  for (const row of scheduleExportRows(input)) sheet.addRow(row);
  // Display formats as in the daily report: dates mm-dd-yy, times h:mm AM/PM.
  const col = (header: ColumnHeader) => sheet.getColumn(EXPORT_HEADERS.indexOf(header) + 1);
  col("ScheduleDate").numFmt = "mm-dd-yy";
  col("ScheduledStartTime").numFmt = "h:mm AM/PM";
  col("ScheduledEndTime").numFmt = "h:mm AM/PM";
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** "Export Inspection Schedule_2026-09-28_14-05.xlsx" — the date and time of the export. */
export function exportFileName(at: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `Export Inspection Schedule_${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}_${p(at.getHours())}-${p(at.getMinutes())}.xlsx`;
}

/**
 * The supervisor's decision on a run for the calendar and the export:
 * approved, rejected, and — for an unapproved recovery or review — the
 * bookings of the revised baseline, only if that baseline is approved. An
 * unapproved initial proposal is compared with nothing (it is pending throughout).
 */
export async function loadProposalStatusContext(repository: P2Repository, run: P2ScheduleRun): Promise<ProposalStatusContext> {
  const latest = (await repository.listDecisions(run.runId))[0]?.decision;
  if (latest === "approved") return { approved: true, rejected: false, approvedAssignments: null };
  if (latest === "rejected") return { approved: false, rejected: true, approvedAssignments: null };
  const baselineId = run.revisionScope?.baselineRunId;
  if (!baselineId) return { approved: false, rejected: false, approvedAssignments: null };
  const baselineApproved = (await repository.listDecisions(baselineId))[0]?.decision === "approved";
  const baseline = baselineApproved ? await repository.getRun(baselineId) : null;
  return { approved: false, rejected: false, approvedAssignments: baseline?.proposal?.assignments ?? null };
}
