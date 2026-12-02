import { render, screen, within } from "@testing-library/react";
import { RunResultSection, withInspectorNames } from "@/features/p2/RunResultSection";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import type { P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

const DATE = "2026-09-25";

function d(no: string, overrides: Partial<P2ProposedAssignment>): P2ProposedAssignment {
  return {
    inspectionNo: no,
    result: "assigned",
    originalDate: DATE,
    proposedDate: DATE,
    proposedInspectorId: null,
    startTime: null,
    endTime: null,
    travelMinutesBefore: 30,
    requiredDiscipline: "Res Reno <40K - Mechanical",
    reasonCode: "ABSENCE_RECOVERY_REASSIGNMENT",
    sourceRefs: [`INSP:${no}`],
    comparisonWithCurrentAssignment: "changed",
    changeFromPreviousProposal: null,
    changeNote: null,
    unassignedEvidence: null,
    ...overrides,
  };
}

const assignments = [
  d("1", { proposedInspectorId: "HELMSWK", startTime: "10:45", endTime: "11:00", changeFromPreviousProposal: "Reassigned from SALASAR (absent) to HELMSWK at 10:45." }),
  d("2", { result: "rescheduled_next_available", proposedDate: "2026-09-28", proposedInspectorId: "BURKEMJ", startTime: "08:30", endTime: "08:45", reasonCode: "NEXT_AVAILABLE_BUSINESS_DAY" }),
  d("3", { result: "unassigned", proposedDate: null, reasonCode: "UNASSIGNED_NO_SAFE_WINDOW" }),
  d("99", { proposedInspectorId: "OTHER", startTime: "09:00", endTime: "09:15" }),
];

const run: P2ScheduleRun = {
  runId: "run-rec",
  scheduleDate: DATE,
  createdAt: "2026-09-25T08:00:00.000Z",
  updatedAt: "2026-09-25T08:01:30.000Z",
  state: "completed",
  errorMessage: null,
  mode: "absence_revision",
  revisionScope: { kind: "absence", baselineRunId: "run-base", baselineApprovedAt: "t", absentInspectorIds: ["SALASAR"], affectedInspectionNos: ["1", "2", "3"] },
  previousRunId: "run-base",
  assumptions: P2_POC_ASSUMPTIONS,
  absenceEntries: [{ id: "a", inspectorId: "SALASAR", inspectorName: "Anthony Salas", date: DATE, note: null, createdAt: "t" }],
  totalInspections: 4,
  batches: [],
  draftAssignments: assignments,
  draftUnresolvedItems: [],
  proposal: {
    runId: "run-rec",
    scheduleDate: DATE,
    status: "proposed",
    assumptionsUsed: [],
    absenceInputs: [],
    assignments,
    inspectorSummary: [],
    unresolvedItems: [],
    comparisonSummary: { sameInspector: 0, changedInspector: 4, newlyAssigned: 0, unassigned: 0, notComparable: 0 },
  },
  agent: { name: null, version: null, model: null, conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
  log: [],
  trace: { startedAt: "2026-09-25T08:00:00.000Z", finishedAt: "2026-09-25T08:01:30.000Z", modelRequests: 0, modelMs: 0, toolCalls: 0, toolMs: 0, toolResponseChars: 0, storageMs: 0, retries: 0, rateLimitWaits: 0, retryWaitMs: 0 },
};

it("shows the latest absence recovery result in a page section, grouped by absent inspector with serial numbers and full names", () => {
  render(
    <RunResultSection
      run={run}
      inspectorNames={{ HELMSWK: "Kyle Helms", BURKEMJ: "Michael Burke", SALASAR: "Anthony Salas" }}
      baselineAssignments={[
        d("1", { proposedInspectorId: "SALASAR", startTime: "09:00", endTime: "09:15" }),
        d("2", { proposedInspectorId: "SALASAR", startTime: "10:00", endTime: "10:15" }),
        d("3", { proposedInspectorId: "SALASAR", startTime: "11:00", endTime: "11:15" }),
        d("99", { proposedInspectorId: "OTHER", startTime: "09:00", endTime: "09:15" }),
      ]}
    />,
  );
  const section = screen.getByRole("region", { name: "Absence recovery result" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(section).toHaveTextContent(/took 1m 30s\. Absent: Anthony Salas\. Only the 3 affected inspections were re-decided/);
  expect(within(section).getByText(/1 reassigned today · 1 later business day · 1 unresolved/)).toBeInTheDocument();
  const headers = within(section).getAllByRole("columnheader").map((h) => h.textContent);
  expect(headers).toEqual(["S.No.", "Inspection", "Outcome", "Suggested Inspector", "Current schedule", "Suggested schedule", "Suggestion by agent (Not yet approved, supervisor approval is required.)"]);
  expect(within(section).getByRole("rowheader", { name: "Absent inspector: Anthony Salas · 3 inspections" })).toBeInTheDocument();
  const rows = within(section).getAllByRole("row").slice(2); // header row + group row
  expect(rows.map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual(["1", "2", "3"]);
  expect(within(section).getByText("Kyle Helms")).toBeInTheDocument();
  // Current (before the absence) and suggested slots, both with date and time.
  const row2 = within(section).getAllByRole("row")[3];
  expect(within(row2).getAllByRole("cell").slice(4, 6).map((c) => c.textContent)).toEqual(["2026-09-25 10:00–10:15", "2026-09-28 08:30–08:45"]);
  // The agent's note shows full names instead of INSPECTOR_IDs.
  expect(within(section).getByText(/Reassigned from Anthony Salas \(absent\) to Kyle Helms at 10:45\./)).toBeInTheDocument();
  expect(within(section).queryByText("99")).not.toBeInTheDocument();
  expect(within(section).getAllByRole("button", { name: "Why this decision?" })).toHaveLength(3);
});

it("replaces only known inspector IDs in a note", () => {
  expect(withInspectorNames("Reassigned from RUSSEAB to MCCLUMA due to RUSSEAB absent on 2026-09-25; LRI inspection.", { RUSSEAB: "Brian Russell", MCCLUMA: "Andy McClure" })).toBe(
    "Reassigned from Brian Russell to Andy McClure due to Brian Russell absent on 2026-09-25; LRI inspection.",
  );
});

it("after approval, says so instead of asking for approval", () => {
  render(<RunResultSection run={run} inspectorNames={{}} decision={{ decision: "approved", decidedAt: "2026-09-25T11:00:00.000Z" }} />);
  const section = screen.getByRole("region", { name: "Absence recovery result" });
  expect(section).toHaveTextContent(/Approved by the supervisor on /);
  expect(section).not.toHaveTextContent(/Not yet approved/);
  expect(within(section).getAllByRole("columnheader").at(-1)).toHaveTextContent("Suggestion by agent (Approved by the supervisor)");
});
