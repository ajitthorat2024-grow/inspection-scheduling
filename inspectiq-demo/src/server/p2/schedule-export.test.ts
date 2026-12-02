import ExcelJS from "exceljs";
import { buildScheduleWorkbook, EXPORT_HEADERS, exportFileName, PROPOSAL_STATUS, SCHEDULE_STATUS, scheduleExportRows, type ScheduleExportInput } from "@/server/p2/schedule-export";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import type { P2Inspection, P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

const FRI = "2026-09-25";

function inspection(no: string, overrides: Partial<P2Inspection> = {}): P2Inspection {
  return {
    id: no,
    sourceRef: { sheet: "Inspections Due", row: 2 } as P2Inspection["sourceRef"],
    servProvCode: "MECKLENBURG",
    recordId: `R-${no}`,
    recordType: "Residential",
    recordTypeAlias: "Res Alias",
    inspectionTeam: "Team A",
    inspectionNo: no,
    inspectionType: "Building",
    scheduleDate: FRI,
    scheduleDateRaw: null,
    scheduledStartTime: null,
    scheduledStartTimeRaw: null,
    currentInspectorName: "Source Person",
    siteAddress: "1 Main St",
    siteCity: "CHARLOTTE",
    siteState: "NC",
    siteZip: "28202",
    parcelNumber: "12345678",
    inspectionDistrict: "7",
    normalisationNotes: [],
    ...overrides,
  };
}

function decision(no: string, overrides: Partial<P2ProposedAssignment>): P2ProposedAssignment {
  return {
    inspectionNo: no,
    result: "assigned",
    originalDate: FRI,
    proposedDate: FRI,
    proposedInspectorId: "AAA",
    startTime: "09:00",
    endTime: "09:15",
    travelMinutesBefore: 30,
    requiredDiscipline: "Res - Building",
    reasonCode: "IN_DISTRICT_ASSIGNMENT",
    sourceRefs: [`INSP:${no}`],
    comparisonWithCurrentAssignment: "same",
    changeFromPreviousProposal: null,
    changeNote: null,
    unassignedEvidence: null,
    ...overrides,
  };
}

const assignments = [
  decision("1", { travelMinutesBefore: 23, travelType: "simulated", travelConfigVersion: "poc-travel-sim-v1" }),
  decision("2", { result: "rescheduled_next_available", proposedDate: "2026-09-28", proposedInspectorId: "BBB", startTime: "13:30", endTime: "13:45" }),
  decision("3", { result: "unassigned", proposedDate: null, proposedInspectorId: null, startTime: null, endTime: null }),
  decision("4", { result: "needs_clarification", proposedDate: null, proposedInspectorId: null, startTime: null, endTime: null }),
];

const run = {
  runId: "run-1",
  scheduleDate: FRI,
  state: "completed",
  assumptions: P2_POC_ASSUMPTIONS,
  absenceEntries: [],
  proposal: { runId: "run-1", scheduleDate: FRI, status: "proposed", assignments },
} as unknown as P2ScheduleRun;

const input = (overrides: Partial<ScheduleExportInput> = {}): ScheduleExportInput => ({
  run,
  inspections: ["1", "2", "3", "4", "5"].map((no) => inspection(no, no === "5" ? { scheduledStartTime: "08:00" } : {})),
  inspectorNames: { AAA: "Al Adams", BBB: "Bea Brown" },
  approved: true,
  approvedAssignments: null,
  ...overrides,
});

type Row = (string | number | Date | null)[];
/** A cell by its column name. */
const cell = (r: Row, header: string) => r[EXPORT_HEADERS.indexOf(header as (typeof EXPORT_HEADERS)[number])];
const day = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : null);
const time = (v: unknown) => (v instanceof Date ? v.toISOString().slice(11, 16) : null);

const ORDER = [
  "SERV_PROV_CODE",
  "RecordID",
  "RecordType",
  "InspectionNo",
  "Inspection Team",
  "InspectionType",
  "ParcelNumber",
  "InspectorID",
  "InspectorName",
  "InspectionDistrict",
  "ScheduleStatus",
  "ScheduleDate",
  "ScheduledStartTime",
  "ScheduledEndTime",
  "InspectionTime",
  "TravelTime",
  "RecordTypeAlias",
  "SITE_ADDR",
  "SITECITY",
  "SITESTATE",
  "SITEZIP",
  "TravelType",
  "ReasonCode",
  "ProposalStatus",
  // Supervisor intervention columns (after the existing ones).
  "Intervention",
  "SupervisorAction",
  "AgentOriginalResult",
];

describe("schedule export", () => {
  it("fills date, times, inspector and travel from the schedule, and says what each row is", () => {
    const rows = scheduleExportRows(input());
    const pick = (r: Row) => [
      cell(r, "InspectionNo"),
      day(cell(r, "ScheduleDate")),
      time(cell(r, "ScheduledStartTime")),
      time(cell(r, "ScheduledEndTime")),
      cell(r, "InspectionTime"),
      cell(r, "TravelTime"),
      cell(r, "InspectorName"),
      cell(r, "InspectorID"),
      cell(r, "ScheduleStatus"),
    ];
    expect(rows.map(pick)).toEqual([
      [1, FRI, "09:00", "09:15", 15, 23, "Al Adams", "AAA", SCHEDULE_STATUS.scheduled],
      [2, "2026-09-28", "13:30", "13:45", 15, 30, "Bea Brown", "BBB", SCHEDULE_STATUS.scheduled],
      [3, FRI, null, null, null, null, null, null, SCHEDULE_STATUS.unassigned],
      [4, FRI, null, null, null, null, null, null, SCHEDULE_STATUS.needs_clarification],
      // Not in the proposal (outside POC scope): the source row as supplied, no travel.
      [5, FRI, "08:00", null, null, null, "Source Person", null, SCHEDULE_STATUS.notPlanned],
    ]);
    // Numeric source fields stay numbers, as in the report.
    expect([cell(rows[0], "SITEZIP"), cell(rows[0], "ParcelNumber"), cell(rows[0], "InspectionDistrict")]).toEqual([28202, 12345678, 7]);
  });

  const status = (rows: Row[]) => rows.map((r) => cell(r, "ScheduleStatus"));
  const proposalStatus = (rows: Row[]) => rows.map((r) => cell(r, "ProposalStatus"));

  it("an unapproved initial proposal exports every booking as proposed — never Scheduled, same day included", () => {
    // Even when an older approved schedule exists for the date, an initial proposal is not compared with it.
    const rows = scheduleExportRows(input({ approved: false, approvedAssignments: [decision("1", {})] }));
    expect(status(rows)).toEqual([SCHEDULE_STATUS.proposed, SCHEDULE_STATUS.proposed, SCHEDULE_STATUS.unassigned, SCHEDULE_STATUS.needs_clarification, SCHEDULE_STATUS.notPlanned]);
    expect(status(rows)).not.toContain(SCHEDULE_STATUS.scheduled);
    expect(proposalStatus(rows)).toEqual([PROPOSAL_STATUS.pending, PROPOSAL_STATUS.pending, PROPOSAL_STATUS.pending, PROPOSAL_STATUS.pending, null]);
  });

  it("an unapproved recovery keeps unchanged approved bookings Scheduled and marks every changed booking proposed", () => {
    const revision = { ...run, revisionScope: { kind: "absence", baselineRunId: "base", baselineApprovedAt: "t", absentInspectorIds: ["CCC"], affectedInspectionNos: ["2"] } } as P2ScheduleRun;
    const approvedAssignments = [decision("1", {}), decision("2", { result: "rescheduled_next_available", proposedDate: "2026-09-28", proposedInspectorId: "CCC", startTime: "13:30", endTime: "13:45" })];
    const rows = scheduleExportRows(input({ run: revision, approved: false, approvedAssignments }));
    expect(status(rows).slice(0, 4)).toEqual([SCHEDULE_STATUS.scheduled, SCHEDULE_STATUS.proposed, SCHEDULE_STATUS.unassigned, SCHEDULE_STATUS.needs_clarification]);
    // Without an approved baseline nothing is Scheduled.
    expect(status(scheduleExportRows(input({ run: revision, approved: false, approvedAssignments: null }))).slice(0, 2)).toEqual([SCHEDULE_STATUS.proposed, SCHEDULE_STATUS.proposed]);
  });

  it("after approval bookings are Scheduled; a rejected proposal's bookings are not", () => {
    expect(status(scheduleExportRows(input())).slice(0, 2)).toEqual([SCHEDULE_STATUS.scheduled, SCHEDULE_STATUS.scheduled]);
    expect(proposalStatus(scheduleExportRows(input())).slice(0, 1)).toEqual([PROPOSAL_STATUS.approved]);
    const rejected = scheduleExportRows(input({ approved: false, rejected: true }));
    expect(status(rejected).slice(0, 2)).toEqual([SCHEDULE_STATUS.rejected, SCHEDULE_STATUS.rejected]);
    expect(proposalStatus(rejected)[0]).toBe(PROPOSAL_STATUS.rejected);
  });

  it("exports the saved travel type and reason code", () => {
    const rows = scheduleExportRows(input());
    expect(rows.slice(0, 4).map((r) => [cell(r, "TravelType"), cell(r, "ReasonCode")])).toEqual([
      ["simulated", "IN_DISTRICT_ASSIGNMENT"],
      [null, "IN_DISTRICT_ASSIGNMENT"],
      [null, "IN_DISTRICT_ASSIGNMENT"],
      [null, "IN_DISTRICT_ASSIGNMENT"],
    ]);
    expect([cell(rows[4], "TravelType"), cell(rows[4], "ReasonCode"), cell(rows[4], "ProposalStatus")]).toEqual([null, null, null]);
  });

  it("writes one Inspections Due sheet with the supervisor's 21 columns in order, then TravelType, ReasonCode and ProposalStatus, and date and time formats", async () => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load((await buildScheduleWorkbook(input())) as unknown as ArrayBuffer);
    expect(workbook.worksheets.map((s) => s.name)).toEqual(["Inspections Due"]);
    const sheet = workbook.getWorksheet("Inspections Due")!;
    expect((sheet.getRow(1).values as unknown[]).slice(1)).toEqual(ORDER);
    expect(sheet.rowCount).toBe(6);
    const at = (h: string) => ORDER.indexOf(h) + 1;
    expect(sheet.getRow(2).getCell(at("ScheduleDate")).numFmt).toBe("mm-dd-yy");
    expect(sheet.getRow(2).getCell(at("ScheduledStartTime")).numFmt).toBe("h:mm AM/PM");
    expect(sheet.getRow(2).getCell(at("ScheduledEndTime")).numFmt).toBe("h:mm AM/PM");
    expect(sheet.getRow(2).getCell(at("InspectionTime")).value).toBe(15);
  });

  it("exports each trip's travel minutes exactly as saved (never recalculated)", () => {
    const withTravel = [
      ...assignments.slice(0, 1),
      decision("2", { proposedInspectorId: "AAA", startTime: "09:15", endTime: "09:30", travelMinutesBefore: 0, travelType: "same_parcel", travelConfigVersion: "poc-travel-sim-v1" }),
      decision("3", { proposedInspectorId: "AAA", startTime: "10:00", endTime: "10:15", travelMinutesBefore: 0, travelType: "remote_lri", travelConfigVersion: "poc-travel-sim-v1" }),
      // Saved before the simulator: minutes as saved.
      decision("4", { proposedInspectorId: "AAA", startTime: "11:00", endTime: "11:15", travelMinutesBefore: 30 }),
    ];
    const rows = scheduleExportRows(input({ run: { ...run, proposal: { ...run.proposal!, assignments: withTravel } } as typeof run }));
    expect(rows.slice(0, 4).map((r) => cell(r, "TravelTime"))).toEqual([23, 0, 0, 30]);
    expect(cell(rows[4], "TravelTime")).toBeNull();
  });

  it("names the file 'Export Inspection Schedule_<date>_<time>.xlsx' from the export moment", () => {
    expect(exportFileName(new Date(2026, 8, 28, 14, 5))).toBe("Export Inspection Schedule_2026-09-28_14-05.xlsx");
  });
});
