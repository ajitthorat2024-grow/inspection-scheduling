import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describeAbsenceImpact, P2RunControls } from "@/features/p2/P2RunControls";
import { NO_APPROVED_PROPOSAL, type P2AbsenceRecoveryStatus } from "@/server/p2/absence-recovery";
import type { P2AbsenceEntry } from "@/types/p2";

const router = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn() };
jest.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/p2/schedule",
  useSearchParams: () => new URLSearchParams("date=2026-09-25&run=run-old"),
}));

const DATE = "2026-09-25";
const absence: P2AbsenceEntry = { id: "a1", inspectorId: "BUTLESA", inspectorName: "Sherrill Butler", date: DATE, note: null, createdAt: "t" };
const nine = Array.from({ length: 9 }, (_, i) => String(705100 + i));

const ready: P2AbsenceRecoveryStatus = {
  scheduleDate: DATE,
  ready: true,
  blockedReason: null,
  approved: { runId: "run-approved", approvedAt: "t", technicalTest: true },
  countedFrom: { runId: "run-approved", approved: true },
  absences: [{ inspectorId: "BUTLESA", inspectorName: "Sherrill Butler", date: DATE, affectedInspectionNos: nine, handled: false }],
  affectedInspectionNos: nine,
};

function renderControls(recovery: P2AbsenceRecoveryStatus, absences: P2AbsenceEntry[] = [absence]) {
  return render(<P2RunControls date={DATE} dates={[DATE]} activeRun={null} absences={absences} inspectors={[]} recovery={recovery} inScopeCount={439} />);
}

/** jsdom has no fetch Response; the component only reads ok, status, and json(). */
function jsonResponse(status: number, body: unknown) {
  return { ok: status < 400, status, json: async () => body } as unknown as Response;
}

function mockFetch() {
  const calls: { url: string; body: unknown }[] = [];
  global.fetch = jest.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
    return jsonResponse(202, { run: { runId: "r", state: "preparing_source_data", mode: "absence_revision", reopenedInspections: 9, redecidedInspections: 0 } });
  }) as typeof fetch;
  return calls;
}

describe("P2RunControls — absence recovery vs initial schedule", () => {
  it("shows the absent inspector, date, and affected count before any agent call, and runs only the scoped recovery", async () => {
    const calls = mockFetch();
    renderControls(ready);
    const panel = screen.getByLabelText("Absence recovery");
    expect(within(panel).getByText(/Sherrill Butler/)).toHaveTextContent("Sherrill Butler (BUTLESA) is absent on 2026-09-25. 9 assigned inspections are affected.");
    expect(within(panel).getByText("Absence recovery will review only 9 affected inspections.")).toBeInTheDocument();
    expect(calls).toHaveLength(0);

    // A full-day run cannot be started while an absence recovery is pending.
    expect(screen.getByRole("button", { name: /Create proposed schedule/ })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Run absence recovery/ }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({ url: "/api/p2/runs", body: { date: DATE, mode: "absence_recovery" } });
  });

  it("without an approval, still shows the absent inspector's assigned count from the current proposal, but offers no recovery yet", () => {
    renderControls({
      ...ready,
      ready: false,
      blockedReason: NO_APPROVED_PROPOSAL,
      approved: null,
      countedFrom: { runId: "run-current", approved: false },
      absences: [{ inspectorId: "SALASAR", inspectorName: "Anthony Salas", date: DATE, affectedInspectionNos: nine, handled: false }],
      affectedInspectionNos: nine,
    });
    expect(screen.getByText(/Anthony Salas/)).toHaveTextContent("Anthony Salas (SALASAR) is absent on 2026-09-25. 9 assigned inspections are affected in the current proposal (not yet approved).");
    expect(
      screen.getByText((_, el) => el?.tagName === "P" && /^Once proposal run-current is approved on History & approval, absence recovery will review only these 9 inspections\.$/.test(el.textContent ?? "")),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Run absence recovery/ })).not.toBeInTheDocument();
  });

  it("without an approved proposal, disables recovery and explains why", () => {
    renderControls({ ...ready, ready: false, blockedReason: NO_APPROVED_PROPOSAL, approved: null, absences: [{ ...ready.absences[0], affectedInspectionNos: [] }], affectedInspectionNos: [] });
    expect(screen.getByText(NO_APPROVED_PROPOSAL)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Run absence recovery/ })).not.toBeInTheDocument();
  });

  it("without a recorded absence, offers no absence recovery", () => {
    renderControls({ ...ready, ready: false, blockedReason: "No inspector is marked absent for 2026-09-25. Mark an inspector absent first.", absences: [], affectedInspectionNos: [] }, []);
    expect(screen.queryByRole("button", { name: /Run absence recovery/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Absence recovery will review/)).not.toBeInTheDocument();
    expect(screen.getByText(/No inspector is marked absent/)).toBeInTheDocument();
  });

  it("an initial schedule needs explicit confirmation of the full-day count and is never labelled absence recovery", async () => {
    const calls = mockFetch();
    renderControls({ ...ready, ready: false, blockedReason: NO_APPROVED_PROPOSAL, approved: null, affectedInspectionNos: [] });
    fireEvent.click(screen.getByRole("button", { name: /Create proposed schedule/ }));
    expect(calls).toHaveLength(0);
    const dialog = screen.getByRole("dialog", { name: "Create an initial schedule?" });
    expect(within(dialog).getByText(/full-day initial schedule of all 439 in-scope inspections .* It is not an absence recovery/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Inspectors marked absent will be excluded from the whole-day plan/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Plan all 439 inspections" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toEqual({ date: DATE, mode: "initial_schedule" });
  });

  it("shows a Stop button while the agent is running, which calls the stop endpoint", async () => {
    const calls: { url: string }[] = [];
    global.fetch = jest.fn(async (url: RequestInfo | URL) => {
      calls.push({ url: String(url) });
      return jsonResponse(200, { run: { runId: "run-9", state: "cancelled", mode: "initial", reopenedInspections: null, redecidedInspections: null, decidedInspections: 0, totalInspections: 439 } });
    }) as typeof fetch;
    const active = {
      runId: "run-9",
      scheduleDate: DATE,
      createdAt: "t",
      updatedAt: "t",
      state: "agent_reviewing" as const,
      errorMessage: null,
      mode: "initial" as const,
      previousRunId: null,
      proposalStatus: null,
      totalInspections: 439,
      decidedInspections: 0,
      absenceCount: 0,
      reopenedInspections: null,
      redecidedInspections: null,
      lastLogMessage: "Model rate limit reached (deployment tokens-per-minute quota); waiting 90s before retrying.",
      startedAt: new Date(Date.now() - 125_000).toISOString(),
      finishedAt: null,
    };
    render(<P2RunControls date={DATE} dates={[DATE]} activeRun={active} absences={[]} inspectors={[]} recovery={null} inScopeCount={439} />);
    expect(screen.getByText(/0 of 439 inspections decided/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(calls).toEqual([{ url: "/api/p2/runs/run-9/stop" }]));
    expect(await screen.findByText(/Stopped by the supervisor\. Nothing further is processed/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();
  });

  it("when the day is already scheduled, the Initial schedule section is not shown at all", () => {
    const existing = { runId: "run-20260924184346-f80a2bfd", createdAt: "t", approved: true, assigned: 403, unassigned: 0, needsClarification: 36 };
    render(<P2RunControls date={DATE} dates={[DATE]} activeRun={null} absences={[absence]} inspectors={[]} recovery={ready} inScopeCount={439} existingProposal={existing} />);
    expect(screen.queryByText("Initial schedule")).not.toBeInTheDocument();
    expect(screen.queryByText(/Already scheduled/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Create proposed schedule|Re-plan whole day/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Run absence recovery/ })).toBeInTheDocument();
  });

  it("offers Approve and Reject right next to the absences, for the current proposal", async () => {
    const calls = mockFetch();
    const existing = { runId: "run-current", createdAt: "t", approved: false, assigned: 403, unassigned: 48, needsClarification: 36 };
    render(
      <P2RunControls
        date={DATE}
        dates={[DATE]}
        activeRun={null}
        absences={[absence]}
        inspectors={[]}
        recovery={{ ...ready, ready: false, blockedReason: NO_APPROVED_PROPOSAL, approved: null, countedFrom: { runId: "run-current", approved: false } }}
        inScopeCount={439}
        existingProposal={existing}
      />,
    );
    const panel = screen.getByLabelText("Supervisor approval");
    expect(within(panel).getByText("Awaiting supervisor")).toBeInTheDocument();
    expect(within(panel).getByText(/Approve it to enable absence recovery/)).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: /Reject proposal/ })).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: /Approve proposal/ }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({ url: "/api/p2/runs/run-current/decision", body: { decision: "approved", note: null } });
  });

  it("once the proposal is approved, the approval box disappears", () => {
    const existing = { runId: "run-current", createdAt: "t", approved: true, assigned: 403, unassigned: 48, needsClarification: 36 };
    render(<P2RunControls date={DATE} dates={[DATE]} activeRun={null} absences={[absence]} inspectors={[]} recovery={ready} inScopeCount={439} existingProposal={existing} />);
    expect(screen.queryByLabelText("Supervisor approval")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve proposal/ })).not.toBeInTheDocument();
    // The absent inspector is still listed.
    expect(screen.getByText("Inspectors marked absent")).toBeInTheDocument();
  });

  it("with nobody absent and nothing awaiting approval, the absences and approval section is hidden", () => {
    const existing = { runId: "run-current", createdAt: "t", approved: true, assigned: 403, unassigned: 48, needsClarification: 36 };
    const handled = { ...ready, ready: false, blockedReason: "x", absences: [{ ...ready.absences[0], affectedInspectionNos: [], handled: true }], affectedInspectionNos: [] };
    render(<P2RunControls date={DATE} dates={[DATE]} activeRun={null} absences={[{ ...absence, inspectorId: "BUTLESA", date: DATE }]} inspectors={[]} recovery={handled} inScopeCount={439} existingProposal={existing} />);
    expect(screen.queryByText("Inspectors marked absent")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Supervisor approval")).not.toBeInTheDocument();
  });

  it("shows how long the last finished run took", () => {
    const lastRun = {
      runId: "run-done",
      scheduleDate: DATE,
      createdAt: "t",
      updatedAt: "t",
      state: "completed" as const,
      errorMessage: null,
      mode: "absence_revision" as const,
      previousRunId: "run-current",
      proposalStatus: "proposed" as const,
      totalInspections: 439,
      decidedInspections: 439,
      absenceCount: 1,
      reopenedInspections: 9,
      redecidedInspections: 9,
      lastLogMessage: null,
      startedAt: "2026-09-25T07:00:00.000Z",
      finishedAt: "2026-09-25T07:03:12.000Z",
    };
    render(<P2RunControls date={DATE} dates={[DATE]} activeRun={null} absences={[]} inspectors={[]} recovery={ready} inScopeCount={439} lastRun={lastRun} />);
    expect(screen.getByLabelText("Last run")).toHaveTextContent(/Last run: Absence recovery · Proposal ready · took 3m 12s · finished/);
  });

  it("no longer lists an absence a completed recovery already handled, but keeps the open ones", () => {
    const salas = { id: "s", inspectorId: "SALASAR", inspectorName: "Anthony Salas", date: DATE, note: null, createdAt: "t" };
    const bryant = { id: "b", inspectorId: "BRYANBC1", inspectorName: "Ben Bryant", date: DATE, note: null, createdAt: "t" };
    const seven = nine.slice(0, 7);
    render(
      <P2RunControls
        date={DATE}
        dates={[DATE]}
        activeRun={null}
        absences={[salas, bryant]}
        inspectors={[]}
        recovery={{
          ...ready,
          absences: [
            { inspectorId: "SALASAR", inspectorName: "Anthony Salas", date: DATE, affectedInspectionNos: [], handled: true },
            { inspectorId: "BRYANBC1", inspectorName: "Ben Bryant", date: DATE, affectedInspectionNos: seven, handled: false },
          ],
          affectedInspectionNos: seven,
        }}
        inScopeCount={439}
      />,
    );
    expect(screen.queryByText(/Anthony Salas/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Ben Bryant/).length).toBe(2); // recovery panel + marked-absent list
    expect(screen.getByText("Absence recovery will review only 7 affected inspections.")).toBeInTheDocument();
  });
});


it("describes an absence's impact in a full sentence", () => {
  expect(describeAbsenceImpact("Chris Dellinger", "DELLIC", "2026-09-25", 0, false)).toBe("Chris Dellinger (DELLIC) is absent on 2026-09-25. No assigned inspections are affected.");
  expect(describeAbsenceImpact("Chris Dellinger", "DELLIC", "2026-09-25", 1, false)).toBe("Chris Dellinger (DELLIC) is absent on 2026-09-25. 1 assigned inspection is affected.");
});

describe("refresh when an absence recovery finishes", () => {
  afterEach(() => jest.useRealTimers());

  it("5. reloads the Schedule page data (calendar, cards, pending panel) as soon as the run completes, without a browser refresh", async () => {
    jest.useFakeTimers();
    router.push.mockClear();
    router.refresh.mockClear();
    const active = {
      runId: "run-rec",
      scheduleDate: DATE,
      createdAt: "t",
      updatedAt: "t",
      state: "agent_reviewing" as const,
      errorMessage: null,
      mode: "absence_revision" as const,
      previousRunId: "run-base",
      proposalStatus: null,
      totalInspections: 100,
      decidedInspections: 88,
      absenceCount: 1,
      reopenedInspections: 12,
      redecidedInspections: 0,
      lastLogMessage: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
    };
    global.fetch = jest.fn(async () => jsonResponse(200, { runs: [{ ...active, state: "completed", redecidedInspections: 12, finishedAt: new Date().toISOString() }] })) as typeof fetch;
    render(<P2RunControls date={DATE} dates={[DATE]} activeRun={active} absences={[]} inspectors={[]} recovery={null} inScopeCount={100} />);
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    // Opens on the current proposal (the one just finished), not a proposal pinned earlier.
    expect(router.push).toHaveBeenCalledWith(`/p2/schedule?date=${DATE}`);
  });

  it("6. leaves Approve / Reject to the pending-recovery panel below when one is shown", () => {
    const existing = { runId: "run-rec", createdAt: "t", approved: false, assigned: 91, unassigned: 0, needsClarification: 9 };
    const { unmount } = render(
      <P2RunControls date={DATE} dates={[DATE]} activeRun={null} absences={[]} inspectors={[]} recovery={ready} inScopeCount={100} existingProposal={existing} approvalShownBelow />,
    );
    expect(screen.queryByLabelText("Supervisor approval")).not.toBeInTheDocument();
    unmount();
    render(<P2RunControls date={DATE} dates={[DATE]} activeRun={null} absences={[]} inspectors={[]} recovery={ready} inScopeCount={100} existingProposal={existing} />);
    expect(screen.getByLabelText("Supervisor approval")).toBeInTheDocument();
  });
});
