import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { buildDayCalendar } from "@/features/p2/calendar";
import { DayCalendar } from "@/features/p2/DayCalendar";
import { InterventionLink } from "@/features/p2/InterventionLink";
import { InterventionQueue } from "@/features/p2/InterventionQueue";
import { APPROVAL_BLOCKED_MESSAGE, INTERVENTION_PAGE_ENABLED, INTERVENTION_STATUS, type InterventionItem } from "@/features/p2/interventions";
import { P2DecisionForm } from "@/features/p2/P2DecisionForm";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import type { P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

/** Rendered screens of the Supervisor Intervention workflow (no model call). */

const router = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn() };
jest.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/p2/schedule",
  useSearchParams: () => new URLSearchParams("date=2026-09-30"),
}));

const DAY = "2026-09-30";
const booking = (no: string, start: string, end: string): P2ProposedAssignment => ({
  inspectionNo: no, result: "assigned", originalDate: DAY, proposedDate: DAY, proposedInspectorId: "SKOTWAL", startTime: start, endTime: end, travelMinutesBefore: 0,
  requiredDiscipline: "D", reasonCode: "IN_DISTRICT_ASSIGNMENT", sourceRefs: [`INSP:${no}`], comparisonWithCurrentAssignment: "not_comparable",
  changeFromPreviousProposal: null, changeNote: null, unassignedEvidence: null,
});
const run = {
  runId: "r", scheduleDate: DAY, state: "completed", mode: "initial", revisionScope: null, assumptions: P2_POC_ASSUMPTIONS, absenceEntries: [],
  draftAssignments: [], proposal: { assignments: [booking("FIXED1", "09:30", "09:45"), booking("FLEX1", "11:00", "11:15"), booking("SUP1", "13:00", "13:15")], unresolvedItems: [] },
} as unknown as P2ScheduleRun;
const display = (fixed: string | null) => ({ recordId: null, inspectionType: null, inspectionTeam: null, inspectionDistrict: "29", sourceRow: "row", currentInspectorName: null, scheduledStartTime: fixed });

describe("calendar markers", () => {
  const model = buildDayCalendar({
    run,
    day: DAY,
    selectedInspectionNo: null,
    lookup: { inspectors: { SKOTWAL: "S Kotwal" }, inspections: { FIXED1: display("09:30"), FLEX1: display(null), SUP1: display(null) } },
    approved: false,
    interventionOpen: ["FLEX1"],
    supervisorOverrides: { SUP1: { exception: true, text: "Assign manually: SKOTWAL 2026-09-30 13:00–13:15 (Supervisor exception)" } },
  });

  it("10. a fixed-time appointment shows 'Fixed time' and its exact source time", () => {
    const { container } = render(<DayCalendar model={model} base={{ date: DAY, run: "r" }} />);
    const fixed = container.querySelector('[data-fixed-time="09:30"]')!;
    expect(fixed).not.toBeNull();
    expect(within(fixed as HTMLElement).getByText("Fixed time 09:30")).toBeInTheDocument();
    expect(fixed.getAttribute("title")).toMatch(/Fixed time 09:30/);
  });

  it("11. a flexible appointment has no fixed-time marker; Intervention required and Supervisor exception are marked; Proposed style unchanged", () => {
    const { container } = render(<DayCalendar model={model} base={{ date: DAY, run: "r" }} />);
    const blocks = [...container.querySelectorAll('[data-kind="proposed"]')];
    const flex = blocks.find((b) => b.textContent?.includes("FLEX1"))!;
    expect(flex.getAttribute("data-fixed-time")).toBeNull();
    expect(flex.textContent).not.toMatch(/Fixed time/);
    expect(flex.getAttribute("data-intervention")).toBe("true");
    expect(flex.querySelector('[data-marker="intervention"]')).not.toBeNull();
    const sup = blocks.find((b) => b.textContent?.includes("SUP1"))!;
    expect(sup.getAttribute("data-supervisor")).toBe("exception");
    expect(sup.getAttribute("title")).toMatch(/Supervisor exception/);
    // The Proposed style itself is unchanged for every marked block.
    for (const b of blocks) expect(b.className).toMatch(/border-dashed border-warning bg-warning-bg/);
    const legend = screen.getByRole("list", { name: "Legend" });
    for (const label of ["Fixed time (source ScheduledStartTime)", ...(INTERVENTION_PAGE_ENABLED ? ["Intervention required"] : []), "Supervisor exception", "Supervisor override"]) {
      expect(within(legend).getByText(label)).toBeInTheDocument();
    }
  });
});

describe("approval control", () => {
  it("shows 'Approval blocked' and no Approve button while items are open; Reject stays available", () => {
    render(<P2DecisionForm runId="r" openInterventions={5} date={DAY} />);
    expect(screen.getByRole("alert")).toHaveTextContent(`${APPROVAL_BLOCKED_MESSAGE} (5 open).`);
    expect(screen.queryByRole("button", { name: /Approve proposal/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Reject proposal/ })).toBeEnabled();
    // The link to the queue is shown only while the Intervention Required page is enabled.
    if (INTERVENTION_PAGE_ENABLED) expect(screen.getByRole("link", { name: "Open Intervention Required" })).toHaveAttribute("href", "/p2/interventions?date=2026-09-30&run=r");
    else expect(screen.queryByRole("link", { name: "Open Intervention Required" })).toBeNull();
  });

  it("offers Approve once every item is resolved", () => {
    render(<P2DecisionForm runId="r" openInterventions={0} />);
    expect(screen.getByRole("button", { name: /Approve proposal/ })).toBeEnabled();
    expect(screen.queryByText(new RegExp(APPROVAL_BLOCKED_MESSAGE))).toBeNull();
  });
});

describe("Intervention Required queue screen", () => {
  const item: InterventionItem = {
    inspectionNo: "568205", recordId: "RES-MEC-26-1", recordType: "Building/Residential/Electrical/NA", recordTypeAlias: "Residential Electrical Permit",
    inspectionType: "RF - Rough Inspection", inspectionTeam: "SFR- New - Townhome Inspection Team", requiredDiscipline: "Res New Townhome - Electrical",
    scheduleDate: DAY, fixedSourceTime: null, proposedDate: DAY, proposedStart: "09:09", proposedEnd: "09:24", proposedInspectorId: "BURROVL",
    proposedInspectorName: "V Burro", siteAddress: "1 Main St", parcelNumber: "123", inspectionDistrict: "29", category: "Invalid proposal assignment",
    validationAlert: true, issue: "Invalid assignment — inspector does not cover District 29", agentResult: "assigned", agentReasonCode: "IN_DISTRICT_ASSIGNMENT",
    evidence: [], sourceRefs: ["INSP:568205", "DISC:BURROVL", "DISTRICT:29"], status: INTERVENTION_STATUS.open, dataIssues: [], correction: null, lastAction: null, actions: [], group: null,
  };

  it("shows the BURROVL district-29 booking with every required field, and requires a reason and a review step before saving", async () => {
    const fetchMock = jest.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      const reply = (status: number, json: unknown) => ({ ok: status < 400, status, json: async () => json });
      if (!body.reason) return reply(400, { error: "A supervisor reason is required." });
      return reply(body.dryRun ? 200 : 201, body.dryRun ? { intervention: null, warnings: [] } : { intervention: { id: "x" }, warnings: [] });
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    render(<InterventionQueue runId="r" scheduleDate={DAY} items={[item]} inspectors={[{ inspectorId: "THORNDM", inspectorName: "D Thornhill" }]} actionsAllowed />);
    const card = screen.getByTestId("intervention-568205");
    expect(within(card).getByText("Invalid assignment — inspector does not cover District 29")).toBeInTheDocument();
    for (const label of ["Record ID", "Record type / alias", "Inspection type", "Inspection Team", "Required discipline", "Schedule date", "Fixed source time", "Proposed date and time", "Proposed inspector", "Site address", "Parcel number", "Inspection district"]) {
      expect(within(card).getByText(label)).toBeInTheDocument();
    }
    expect(within(card).getByText("2026-09-30 09:09–09:24")).toBeInTheDocument();
    expect(within(card).getByText("None (flexible)")).toBeInTheDocument();
    expect(within(card).getByText(INTERVENTION_STATUS.open)).toBeInTheDocument();

    fireEvent.click(within(card).getByRole("button", { name: "Take action" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Action"), { target: { value: "assign_manually" } });
    fireEvent.change(within(dialog).getByLabelText("Inspector"), { target: { value: "THORNDM" } });
    fireEvent.change(within(dialog).getByLabelText("Start time"), { target: { value: "10:00" } });
    fireEvent.change(within(dialog).getByLabelText("End time"), { target: { value: "10:15" } });
    fireEvent.change(within(dialog).getByLabelText(/POC supervisor name/), { target: { value: "Pat Supervisor" } });
    // No reason: the review is refused.
    fireEvent.click(within(dialog).getByRole("button", { name: "Review action" }));
    await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent("A supervisor reason is required."));
    // With a reason: review, then an explicit confirmation saves it.
    fireEvent.change(within(dialog).getByLabelText(/Supervisor reason/), { target: { value: "THORNDM covers district 29." } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Review action" }));
    await waitFor(() => expect(within(dialog).getByRole("status")).toHaveTextContent(/Confirm: Assign manually — THORNDM on 2026-09-30, 10:00–10:15/));
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm and save" }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    const saved = JSON.parse(String(fetchMock.mock.calls.at(-1)![1]!.body));
    expect(saved).toMatchObject({ dryRun: false, inspectionNo: "568205", action: "assign_manually", inspectorId: "THORNDM", proposedDate: DAY, startTime: "10:00", endTime: "10:15", supervisor: "Pat Supervisor", reason: "THORNDM covers district 29." });
  });

  it("on an approved proposal offers only 'Correct data': the missing fields are edited and submitted for a single-inspection re-run", async () => {
    const fetchMock = jest.fn(async (_url: string, init?: RequestInit) => ({ ok: true, status: 202, json: async () => ({ correction: {}, run: {} }), body: init?.body }));
    global.fetch = fetchMock as unknown as typeof fetch;
    const gated: InterventionItem = {
      ...item, inspectionNo: "624255", category: "Missing source information", validationAlert: false, issue: "Missing: Inspection Team, InspectionDistrict",
      agentResult: "needs_clarification", agentReasonCode: "NEEDS_SOURCE_CLARIFICATION", proposedDate: null, proposedStart: null, proposedEnd: null, proposedInspectorId: null,
      dataIssues: [{ field: "Inspection Team", received: "missing", problem: "required value is missing" }, { field: "InspectionDistrict", received: "missing", problem: "required value is missing" }],
    };
    render(<InterventionQueue runId="r" scheduleDate={DAY} items={[gated, item]} inspectors={[]} actionsAllowed={false} />);
    // Only the data-quality item can be acted on, and only by correcting its data.
    expect(within(screen.getByTestId("intervention-568205")).queryByRole("button")).toBeNull();
    const card = screen.getByTestId("intervention-624255");
    expect(within(card).getByText("Missing: Inspection Team, InspectionDistrict")).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Correct data" }));
    const dialog = screen.getByRole("dialog");
    expect([...(within(dialog).getByLabelText("Action") as HTMLSelectElement).options].map((o) => o.value)).toEqual(["correct_source"]);
    fireEvent.change(within(dialog).getByLabelText("Inspection Team"), { target: { value: "SFR- New - Townhome Inspection Team" } });
    fireEvent.change(within(dialog).getByLabelText("InspectionDistrict"), { target: { value: "29" } });
    fireEvent.change(within(dialog).getByLabelText(/POC supervisor name/), { target: { value: "Pat Supervisor" } });
    fireEvent.change(within(dialog).getByLabelText(/Supervisor reason/), { target: { value: "Confirmed with the permit office." } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Review action" }));
    expect(within(dialog).getByRole("status")).toHaveTextContent(/re-schedule only inspection 624255/);
    fireEvent.click(within(dialog).getByRole("button", { name: "Submit and re-schedule" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/p2/runs/r/corrections", expect.anything()));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]!.body))).toMatchObject({
      inspectionNo: "624255", values: { "Inspection Team": "SFR- New - Townhome Inspection Team", InspectionDistrict: "29" }, supervisor: "Pat Supervisor", reason: "Confirmed with the permit office.",
    });
  });
});

describe("Intervention Required link", () => {
  it("7. shows the active count and opens the queue for the proposal (hidden while the page is disabled)", () => {
    const { container } = render(<InterventionLink active={49} date={DAY} runId="run-20260930081320-474cbfa6" />);
    if (!INTERVENTION_PAGE_ENABLED) {
      expect(container).toBeEmptyDOMElement();
      return;
    }
    const link = screen.getByTestId("intervention-link");
    expect(link).toHaveTextContent("Intervention Required49");
    expect(link).toHaveAttribute("href", "/p2/interventions?date=2026-09-30&run=run-20260930081320-474cbfa6");
  });
});

