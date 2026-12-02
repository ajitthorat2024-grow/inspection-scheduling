import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { P2DecisionForm } from "@/features/p2/P2DecisionForm";
import { PendingRecoveryPanel } from "@/features/p2/PendingRecoveryPanel";
import { scheduleViewLabel } from "@/features/p2/proposal-view";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import type { P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

const router = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn() };
let pathname = "/p2/schedule";
jest.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams("date=2026-09-23&run=run-rec"),
}));

const WED = "2026-09-23";

function d(no: string, o: Partial<P2ProposedAssignment>): P2ProposedAssignment {
  return {
    inspectionNo: no,
    result: "assigned",
    originalDate: WED,
    proposedDate: WED,
    proposedInspectorId: "HELMSWK",
    startTime: "09:00",
    endTime: "09:15",
    travelMinutesBefore: 20,
    requiredDiscipline: "D",
    reasonCode: "ABSENCE_RECOVERY_REASSIGNMENT",
    sourceRefs: [`INSP:${no}`],
    comparisonWithCurrentAssignment: "changed",
    changeFromPreviousProposal: null,
    changeNote: null,
    unassignedEvidence: null,
    ...o,
  };
}

const assignments = [
  d("1", {}),
  d("2", { result: "rescheduled_next_available", proposedDate: "2026-09-24", startTime: "08:16", endTime: "08:31", reasonCode: "NEXT_AVAILABLE_BUSINESS_DAY" }),
  d("3", { result: "needs_clarification", proposedDate: null, proposedInspectorId: null, startTime: null, endTime: null, reasonCode: "NEEDS_SOURCE_CLARIFICATION" }),
  d("99", { proposedInspectorId: "OTHER" }),
];

const recovery: P2ScheduleRun = {
  runId: "run-rec",
  scheduleDate: WED,
  createdAt: "2026-09-28T11:00:21.000Z",
  updatedAt: "t",
  state: "completed",
  errorMessage: null,
  mode: "absence_revision",
  revisionScope: { kind: "absence", baselineRunId: "run-base", baselineApprovedAt: "t", absentInspectorIds: ["THORNDM"], affectedInspectionNos: ["1", "2", "3"] },
  previousRunId: "run-base",
  assumptions: P2_POC_ASSUMPTIONS,
  absenceEntries: [{ id: "a", inspectorId: "THORNDM", inspectorName: "Doug Thornhill", date: WED, note: null, createdAt: "t" }],
  totalInspections: 4,
  batches: [],
  draftAssignments: assignments,
  draftUnresolvedItems: [],
  proposal: {
    runId: "run-rec",
    scheduleDate: WED,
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
};

describe("Pending Absence Recovery Proposal panel", () => {
  it("6. shows the absent inspector, counts, creation time, approval status, a details link, and Approve / Reject", () => {
    render(<PendingRecoveryPanel run={recovery} inspectorNames={{ HELMSWK: "Kyle Helms", THORNDM: "Doug Thornhill" }} />);
    const panel = screen.getByRole("region", { name: "Pending Absence Recovery Proposal" });
    const stat = (label: string) => within(panel).getByText(label).nextElementSibling?.textContent;
    expect(stat("Absent inspector")).toBe("Doug Thornhill");
    expect(stat("Affected inspections")).toBe("3");
    expect(stat("Reassigned")).toBe("1");
    expect(stat("Moved to next business day")).toBe("1");
    expect(stat("Needs clarification")).toBe("1");
    expect(stat("Proposal created")).toMatch(/Sep 28, 2026/);
    expect(within(panel).getByText("Supervisor approval required")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "View full proposal details" })).toHaveAttribute("href", `/p2/history?date=${WED}&run=run-rec#run-details`);
    expect(within(panel).getByRole("button", { name: /Approve proposal/ })).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: /Reject proposal/ })).toBeInTheDocument();
  });
});

describe("approving or rejecting refreshes the screen at once", () => {
  beforeEach(() => {
    router.replace.mockClear();
    router.refresh.mockClear();
    global.fetch = jest.fn(async () => ({ ok: true, status: 201, json: async () => ({}) })) as unknown as typeof fetch;
  });

  it("8. Reject records the decision and reloads the Schedule page on the current proposal (so the pending panel and proposed slots go)", async () => {
    pathname = "/p2/schedule";
    render(<P2DecisionForm runId="run-rec" />);
    fireEvent.click(screen.getByRole("button", { name: /Reject proposal/ }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(global.fetch).toHaveBeenCalledWith("/api/p2/runs/run-rec/decision", expect.objectContaining({ method: "POST", body: JSON.stringify({ decision: "rejected", note: null }) }));
    // The decided proposal is no longer pinned in the URL.
    expect(router.replace).toHaveBeenCalledWith(`/p2/schedule?date=${WED}`);
  });

  it("8. Approve does the same; on History the opened proposal stays open and shows its new status", async () => {
    pathname = "/p2/history";
    render(<P2DecisionForm runId="run-rec" />);
    fireEvent.click(screen.getByRole("button", { name: /Approve proposal/ }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe("which schedule the supervisor is looking at", () => {
  it("7. is always labelled: approved, pending supervisor proposal, or rejected", () => {
    // The export's ProposalStatus words.
    expect(scheduleViewLabel("approved")).toEqual({ label: "Approved", tone: "success" });
    expect(scheduleViewLabel(undefined)).toEqual({ label: "Pending supervisor approval", tone: "warning" });
    expect(scheduleViewLabel("rejected")).toEqual({ label: "Rejected", tone: "danger" });
  });
});
