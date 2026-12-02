import { render, screen, within } from "@testing-library/react";
import { describeDecision, formatClock, type P2DisplayLookup } from "@/features/p2/decision-text";
import { HistoryScreen } from "@/features/p2/HistoryScreen";
import { ScopeSummary } from "@/features/p2/ScopeSummary";
import { buildUnresolvedView, groupByInspector, runStateLabel } from "@/features/p2/proposal-view";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import type { P2ProposedAssignment, P2ScheduleRun, P2ScopeManifest, P2SupervisorDecision } from "@/types/p2";

/** Compact (v2) decision as the agent saves it. */
function item(overrides: Partial<P2ProposedAssignment>): P2ProposedAssignment {
  return {
    inspectionNo: "1",
    result: "assigned",
    proposedInspectorId: null,
    startTime: null,
    endTime: null,
    travelMinutesBefore: 0,
    requiredDiscipline: "Res - Building",
    reasonCode: "QUALIFIED_FREE_WINDOW",
    sourceRefs: ["INSP:1"],
    comparisonWithCurrentAssignment: "same",
    changeFromPreviousProposal: null,
    unassignedEvidence: null,
    ...overrides,
  };
}

const assignments: P2ProposedAssignment[] = [
  item({ inspectionNo: "101", proposedInspectorId: "BBB", startTime: "09:15", endTime: "09:30", travelMinutesBefore: 30, reasonCode: "IN_DISTRICT_ASSIGNMENT", sourceRefs: ["INSP:101", "DISC:BBB", "DISTRICT:D1"] }),
  item({ inspectionNo: "100", proposedInspectorId: "BBB", startTime: "08:30", endTime: "08:45", travelMinutesBefore: 30, comparisonWithCurrentAssignment: "changed" }),
  item({ inspectionNo: "102", proposedInspectorId: "AAA", startTime: "14:00", endTime: "14:15", changeFromPreviousProposal: "Moved from absent inspector" }),
  item({
    inspectionNo: "200",
    result: "unassigned",
    reasonCode: "UNASSIGNED_NO_SAFE_WINDOW",
    requiredDiscipline: "Res Reno <40K - Mechanical",
    comparisonWithCurrentAssignment: "currently_unassigned",
    unassignedEvidence: { qualifiedInspectorsConsidered: ["AAA", "BBB"], availableWindowsChecked: ["AAA 14:00-14:30 too short"] },
  }),
  item({
    inspectionNo: "201",
    result: "unassigned",
    reasonCode: "UNASSIGNED_NO_SAFE_WINDOW",
    requiredDiscipline: "Res Reno <40K - Mechanical",
    comparisonWithCurrentAssignment: "currently_unassigned",
    unassignedEvidence: { qualifiedInspectorsConsidered: ["AAA"], availableWindowsChecked: ["AAA full"] },
  }),
  item({ inspectionNo: "300", result: "needs_clarification", reasonCode: "NEEDS_SOURCE_CLARIFICATION", comparisonWithCurrentAssignment: "not_comparable" }),
];

const lookup: P2DisplayLookup = {
  inspectors: { AAA: "Al Adams", BBB: "Bea Brown" },
  inspections: Object.fromEntries(
    ["100", "101", "102", "200", "201", "300"].map((no) => [
      no,
      {
        recordId: `REC-${no}`,
        inspectionType: "FN - Final",
        inspectionTeam: no === "300" ? null : "Residential Team",
        inspectionDistrict: no === "300" ? null : "D1",
        sourceRow: `Inspections Due row ${no}`,
        currentInspectorName: no === "100" ? "Carl Current" : null,
      },
    ]),
  ),
};

function makeRun(overrides: Partial<P2ScheduleRun> = {}): P2ScheduleRun {
  return {
    runId: "run-1",
    scheduleDate: "2026-09-25",
    createdAt: "2026-09-25T10:00:00.000Z",
    updatedAt: "2026-09-25T10:10:00.000Z",
    state: "completed",
    errorMessage: null,
    mode: "initial",
    previousRunId: null,
    assumptions: P2_POC_ASSUMPTIONS,
    absenceEntries: [],
    totalInspections: assignments.length,
    batches: [],
    draftAssignments: assignments,
    draftUnresolvedItems: [],
    proposal: {
      runId: "run-1",
      scheduleDate: "2026-09-25",
      status: "needs_clarification",
      assumptionsUsed: [],
      absenceInputs: [],
      assignments,
      inspectorSummary: [
        { inspectorId: "BBB", inspectorName: "Bea Brown", assignedInspectionCount: 2, plannedWorkMinutes: 30, plannedTravelMinutes: 60, totalPlannedMinutes: 90, withinShift: true },
      ],
      unresolvedItems: [
        { inspectionNo: "200", issue: "Capacity shortfall in Res Reno <40K - Mechanical", requiredClientInput: "Decide on extra capacity or another date" },
        { inspectionNo: "300", issue: "No InspectionDistrict", requiredClientInput: "Confirm the district" },
        { inspectionNo: null, issue: "Res Reno <40K group fully booked", requiredClientInput: "Decide overtime or another date" },
        { inspectionNo: "101", issue: "Out-of-district cover", requiredClientInput: "Confirm out-of-district cover" },
      ],
      comparisonSummary: { sameInspector: 3, changedInspector: 1, newlyAssigned: 0, unassigned: 2, notComparable: 1 },
    },
    agent: { name: "agent", version: "1", model: "gpt-5", conversationIds: [], responseCount: 3, inputTokens: 1000, outputTokens: 200, cacheReadInputTokens: 600 },
    log: [],
    ...overrides,
  };
}

/** Scope manifest excluding 200 (capacity exception) out of 7 source inspections. */
const scope: P2ScopeManifest = {
  version: 1,
  createdAt: "2026-09-25T09:00:00.000Z",
  note: "n",
  sourceWorkbookSha256: "x",
  sourceInspectionCount: 7,
  exclusions: [
    {
      inspectionNo: "200",
      category: "capacity_exception",
      reason: "No safe qualified-inspector window exists within the current POC shift, travel, and duration assumptions.",
      originalRunId: "run-0",
      originalScheduleDate: "2026-09-23",
      excludedAt: "2026-09-25T09:00:00.000Z",
      sourceEvidence: {
        sourceRow: "Inspections Due row 200",
        requiredDiscipline: "Res Reno <40K - Mechanical",
        qualifiedInspectorsConsidered: ["AAA", "BBB"],
        availableWindowsChecked: ["AAA 14:00-14:30 too short"],
        agentReason: "Every qualified inspector is fully booked.",
        agentReferences: [],
      },
    },
  ],
  derivedFrom: { runId: "run-0", scheduleDate: "2026-09-23", workbookSha256: "old", assigned: 409, unassigned: 48, needsClarification: 30 },
};

describe("display template (no model call)", () => {
  it("describes a saved decision from its own fields only, without changing it", () => {
    const d = assignments[2];
    const before = JSON.stringify(d);
    expect(describeDecision(d, lookup)).toBe(
      "Assigned to Al Adams at 2:00 PM. Required discipline: Res - Building. No travel before this stop. Qualified inspector with a free window.",
    );
    expect(describeDecision(assignments[0], lookup)).toMatch(/at 9:15 AM\. .* 30 min travel before\. In-district inspector\./);
    expect(describeDecision(assignments[3], lookup)).toBe(
      "Not scheduled: no qualified inspector has a safe in-shift window (2 qualified inspectors checked). Required discipline: Res Reno <40K - Mechanical.",
    );
    expect(describeDecision(assignments[5], lookup)).toMatch(/^Needs source clarification/);
    expect(JSON.stringify(d)).toBe(before);
    expect(formatClock("12:05")).toBe("12:05 PM");
  });

  it("still reads earlier long-form (v1) decisions", () => {
    const legacy = { ...assignments[1], reasonCode: undefined, sourceRefs: undefined, proposedInspectorName: "Bea Brown", reason: "Old narrative", evidence: ["row 5"] };
    expect(describeDecision(legacy, { inspectors: {}, inspections: {} })).toBe("Assigned to Bea Brown at 8:30 AM. Required discipline: Res - Building. 30 min travel before.");
  });
});

describe("P2 display helpers", () => {
  it("groups assigned items by the agent's inspector in the agent's time order, without adding or dropping any", () => {
    const lanes = groupByInspector(makeRun().proposal!, lookup);
    expect(lanes.map((l) => l.inspectorName)).toEqual(["Al Adams", "Bea Brown"]);
    expect(lanes[1].stops.map((s) => s.inspectionNo)).toEqual(["100", "101"]);
    expect(lanes.flatMap((l) => l.stops)).toHaveLength(3);
  });

  it("lists every agent unassigned / needs-clarification decision, with the agent's items attached, and keeps the rest", () => {
    const view = buildUnresolvedView(makeRun().proposal!);
    expect(view.supervisorDecisions.map((d) => [d.assignment.inspectionNo, d.items.length])).toEqual([
      ["200", 1],
      ["201", 0],
    ]);
    expect(view.clientInput.map((d) => d.assignment.inspectionNo)).toEqual(["300"]);
    expect(view.general.map((i) => i.issue)).toEqual(["Res Reno <40K group fully booked"]);
    expect(view.confirmations.map((c) => c.assignment.inspectionNo)).toEqual(["101"]);
  });

  it("names the run states from the implementation prompt", () => {
    expect(runStateLabel("preparing_source_data", null).label).toBe("Preparing source data");
    expect(runStateLabel("agent_reviewing", null).label).toBe("Agent reviewing");
    expect(runStateLabel("completed", "proposed").label).toBe("Proposal ready");
    expect(runStateLabel("completed", "needs_clarification").label).toBe("Needs clarification");
    expect(runStateLabel("error", null).label).toBe("Error");
  });
});

describe("Dashboard scope cards", () => {
  it("derive every count from the stored scope manifest and the selected proposal", () => {
    render(<ScopeSummary scope={scope} proposal={makeRun().proposal} lookup={lookup} />);
    const card = (label: string) => screen.getByText(label).nextElementSibling?.textContent;
    expect(screen.queryByText("Total inspections")).not.toBeInTheDocument();
    expect(card("Scheduled today")).toBe("3");
    expect(card("Intervention required")).toBe("1");
    expect(screen.queryByText("Active POC scope")).not.toBeInTheDocument();
    expect(screen.queryByText("Capacity exceptions excluded")).not.toBeInTheDocument();
  });
});

describe("History & Approval", () => {
  const run = makeRun({
    absenceEntries: [{ id: "a1", inspectorId: "MCCANPJ", inspectorName: "Pete McCann", date: "2026-09-25", note: null, createdAt: "2026-09-25T09:00:00.000Z" }],
    trace: {
      startedAt: "2026-09-25T10:00:00.000Z",
      finishedAt: "2026-09-25T10:01:30.000Z",
      modelRequests: 4,
      modelMs: 80_000,
      toolCalls: 9,
      toolMs: 1_500,
      toolResponseChars: 12_345,
      storageMs: 300,
      retries: 1,
      rateLimitWaits: 1,
      retryWaitMs: 20_000,
    },
  });

  it("lists runs without a State column, and distinguishes a technical test approval", () => {
    const decisions: P2SupervisorDecision[] = [
      { id: "d1", runId: "run-1", decision: "approved", note: "Technical test approval — not a real supervisor decision.", decidedAt: "2026-09-25T11:00:00.000Z" },
    ];
    render(<HistoryScreen runs={[run]} selected={null} decisions={decisions} picker={null} details={null} />);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Saved", "Run", "Absences used", "Outcome", "Supervisor"]);
    expect(screen.getByText("Pete McCann")).toBeInTheDocument();
    expect(screen.getByText("3 assigned · 2 supervisor decision · 1 client input")).toBeInTheDocument();
    expect(screen.getByText("Technical test approval")).toBeInTheDocument();
    expect(screen.queryByText("Approved")).not.toBeInTheDocument();
  });

  it("shows a real supervisor approval as Approved", () => {
    const decisions: P2SupervisorDecision[] = [{ id: "d2", runId: "run-1", decision: "approved", note: null, decidedAt: "2026-09-25T11:00:00.000Z", kind: "supervisor" }];
    render(<HistoryScreen runs={[run]} selected={null} decisions={decisions} picker={null} details={null} />);
    expect(screen.getByText("Approved")).toBeInTheDocument();
  });

  it("opens only the clicked run's proposal, right under its row", () => {
    render(<HistoryScreen runs={[run]} selected={run} decisions={[]} picker={null} details={<p>the proposal</p>} />);
    const rows = screen.getAllByRole("row");
    const opened = rows[rows.findIndex((r) => r.getAttribute("class")?.includes("bg-surface-selected")) + 1];
    expect(within(opened).getByText("the proposal")).toBeInTheDocument();
    expect(screen.queryByText("Run details")).not.toBeInTheDocument();
    expect(screen.queryByText(/Assumptions used/)).not.toBeInTheDocument();
  });

  it("shows nothing under the table until a run is clicked", () => {
    render(<HistoryScreen runs={[run]} selected={null} decisions={[]} picker={null} details={<p>the proposal</p>} />);
    expect(screen.queryByText("the proposal")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /2026/ })).toHaveAttribute("href", expect.stringContaining("#run-details"));
  });
});
