import { render, screen, within } from "@testing-library/react";
import { buildDayCalendar } from "@/features/p2/calendar";
import { DayCalendar } from "@/features/p2/DayCalendar";
import { ElapsedTimer, formatDuration } from "@/features/p2/ElapsedTimer";
import { InspectorsScreen } from "@/features/p2/InspectorsScreen";
import { buildInspectorRows } from "@/features/p2/inspectors-view";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import type { P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

const FRI = "2026-09-25";

function booking(no: string, inspector: string, start: string, end: string, travel = 30): P2ProposedAssignment {
  return {
    inspectionNo: no,
    result: "assigned",
    originalDate: FRI,
    proposedDate: FRI,
    proposedInspectorId: inspector,
    startTime: start,
    endTime: end,
    travelMinutesBefore: travel,
    requiredDiscipline: "Res Reno <40K - Mechanical",
    reasonCode: "IN_DISTRICT_ASSIGNMENT",
    sourceRefs: [`INSP:${no}`],
    comparisonWithCurrentAssignment: "same",
    changeFromPreviousProposal: null,
    changeNote: null,
    unassignedEvidence: null,
  };
}

const assignments = [
  booking("1", "SALASAR", "08:30", "08:45"),
  booking("2", "SALASAR", "09:15", "09:30"),
  booking("3", "OTHER", "10:00", "10:15"),
];

const run: P2ScheduleRun = {
  runId: "run-1",
  scheduleDate: FRI,
  createdAt: "t",
  updatedAt: "t",
  state: "completed",
  errorMessage: null,
  previousRunId: null,
  assumptions: P2_POC_ASSUMPTIONS,
  absenceEntries: [],
  totalInspections: 3,
  batches: [],
  draftAssignments: assignments,
  draftUnresolvedItems: [],
  proposal: {
    runId: "run-1",
    scheduleDate: FRI,
    status: "proposed",
    assumptionsUsed: [],
    absenceInputs: [],
    assignments,
    inspectorSummary: [],
    unresolvedItems: [],
    comparisonSummary: { sameInspector: 3, changedInspector: 0, newlyAssigned: 0, unassigned: 0, notComparable: 0 },
  },
  agent: { name: null, version: null, model: null, conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
  log: [],
};

const lookup = { inspectors: { SALASAR: "Anthony Salas", OTHER: "Olive Other" }, inspections: {} };

describe("calendar flags an absent inspector's bookings as soon as the absence is marked", () => {
  it("marks those bookings critical, lists the row first, and counts them — using absences recorded after the proposal", () => {
    const m = buildDayCalendar({ run, day: FRI, selectedInspectionNo: null, lookup, absences: [{ inspectorId: "SALASAR", date: FRI }] });
    expect(m.atRiskCount).toBe(2);
    expect(m.rows[0]).toMatchObject({ inspectorId: "SALASAR", absent: true, atRisk: 2, free: [] });
    expect(m.rows[0].blocks.every((b) => b.atRisk)).toBe(true);
    expect(m.rows.find((r) => r.inspectorId === "OTHER")?.atRisk).toBe(0);
    // Without the current absence nothing is flagged (the proposal itself recorded none).
    expect(buildDayCalendar({ run, day: FRI, selectedInspectionNo: null, lookup }).atRiskCount).toBe(0);
  });

  it("shows a critical banner and warning-marked blocks", () => {
    const model = buildDayCalendar({ run, day: FRI, selectedInspectionNo: null, lookup, absences: [{ inspectorId: "SALASAR", date: FRI }] });
    render(<DayCalendar model={model} base={{ date: FRI, run: "run-1" }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Critical: 2 inspections are booked on this day with Anthony Salas, marked absent. They need reassignment — run absence recovery.");
    expect(screen.getByText("(absent · 2 to reassign)")).toBeInTheDocument();
    expect(screen.getByText("⚠ 1")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Legend" })).getByText("Absent or unavailable")).toBeInTheDocument();
  });
});

describe("run timer", () => {
  it("formats durations and shows a fixed time once the run has finished", () => {
    expect(formatDuration(187_000)).toBe("3m 07s");
    expect(formatDuration(3_720_000)).toBe("1h 02m");
    render(<ElapsedTimer startedAt="2026-09-25T07:00:00.000Z" finishedAt="2026-09-25T07:03:12.000Z" />);
    expect(screen.getByLabelText("Elapsed time")).toHaveTextContent("3m 12s");
  });
});

describe("Inspectors page", () => {
  const rows = buildInspectorRows({
    run,
    scheduleDate: FRI,
    known: [
      { inspectorId: "SALASAR", inspectorName: "Anthony Salas" },
      { inspectorId: "OTHER", inspectorName: "Olive Other" },
      { inspectorId: "IDLE", inspectorName: "Ida Idle" },
    ],
    disciplines: [
      { inspectorId: "SALASAR", inspectorName: "Anthony Salas", discipline: "Res Reno <40K - Mechanical", sourceRef: { sheet: "Inspector-Discipline", row: 2 } },
      { inspectorId: "SALASAR", inspectorName: "Anthony Salas", discipline: "Res Reno <40K - Plumbing", sourceRef: { sheet: "Inspector-Discipline", row: 3 } },
    ],
    districts: [{ inspectorId: "SALASAR", inspectorName: "Anthony Salas", district: "27", sourceRef: { sheet: "Inspector-District", row: 2 } }],
    absences: [{ inspectorId: "SALASAR", date: FRI }],
    shiftStart: "08:00",
    shiftEnd: "15:00",
  });

  it("derives capability, availability, and utilization from source rows and the saved proposal", () => {
    expect(rows[0]).toMatchObject({
      inspectorId: "SALASAR",
      disciplines: ["Res Reno <40K - Mechanical", "Res Reno <40K - Plumbing"],
      districts: ["27"],
      absentOnScheduleDate: true,
      inspections: 2,
      workMinutes: 30,
      travelMinutes: 60,
      firstStart: "08:30",
      lastEnd: "09:30",
      utilizationPercent: 21,
    });
    expect(rows[2]).toMatchObject({ inspectorId: "IDLE", inspections: 0, utilizationPercent: 0, absentOnScheduleDate: false });
  });

  it("lists inspectors by utilization with status, and filters by search", () => {
    const { rerender } = render(<InspectorsScreen rows={rows} scheduleDate={FRI} runId="run-1" query="" />);
    expect(screen.getByRole("heading", { name: "Inspectors" })).toBeInTheDocument();
    const bodyRows = screen.getAllByRole("row").slice(1);
    expect(bodyRows.map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual(["Anthony SalasSALASAR", "Olive OtherOTHER", "Ida IdleIDLE"]);
    expect(within(bodyRows[0]).getByText("Absent")).toBeInTheDocument();
    expect(within(bodyRows[0]).getByText("21%")).toBeInTheDocument();
    rerender(<InspectorsScreen rows={rows} scheduleDate={FRI} runId="run-1" query="plumbing" />);
    expect(screen.getAllByRole("row")).toHaveLength(2);
  });
});
