import { render, screen, within } from "@testing-library/react";
import { buildDayCalendar } from "@/features/p2/calendar";
import { APPROVED_SLOT_LABEL, DayCalendar, NO_SAFE_SLOT_TODAY, PENDING_SLOT_LABEL, REJECTED_SLOT_LABEL } from "@/features/p2/DayCalendar";
import { PROPOSAL_STATUS, SCHEDULE_STATUS } from "@/features/p2/schedule-status";
import { INTERVENTION_PAGE_ENABLED } from "@/features/p2/interventions";
import { EXPORT_HEADERS, scheduleExportRows } from "@/server/p2/schedule-export";
import { describeDecision, type P2DisplayLookup } from "@/features/p2/decision-text";
import { describeAssumptions } from "@/features/p2/AssumptionsPanel";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import type { P2Inspection, P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

const FRI = "2026-09-25";
const MON = "2026-09-28";

function d(overrides: Partial<P2ProposedAssignment>): P2ProposedAssignment {
  return {
    inspectionNo: "1",
    result: "assigned",
    originalDate: FRI,
    proposedDate: FRI,
    proposedInspectorId: "AAA",
    startTime: "09:00",
    endTime: "09:15",
    travelMinutesBefore: 30,
    requiredDiscipline: "Res - Building",
    reasonCode: "IN_DISTRICT_ASSIGNMENT",
    sourceRefs: ["INSP:1"],
    comparisonWithCurrentAssignment: "same",
    changeFromPreviousProposal: null,
    changeNote: null,
    unassignedEvidence: null,
    ...overrides,
  };
}

const assignments = [
  d({ inspectionNo: "10" }),
  d({ inspectionNo: "11", proposedInspectorId: "BBB", startTime: "08:00", endTime: "08:15", travelMinutesBefore: 0, reasonCode: "QUALIFIED_FREE_WINDOW" }),
  d({
    inspectionNo: "20",
    result: "rescheduled_next_available",
    proposedDate: MON,
    proposedInspectorId: "BBB",
    startTime: "08:30",
    endTime: "08:45",
    reasonCode: "NEXT_AVAILABLE_BUSINESS_DAY",
    changeNote: "No safe slot on Fri 25 Sep; earliest safe slot Mon 28 Sep 08:30 with BBB.",
    unassignedEvidence: { qualifiedInspectorsConsidered: ["AAA", "BBB"], availableWindowsChecked: ["AAA Fri: full", "BBB Fri: full"] },
  }),
  d({
    inspectionNo: "30",
    result: "unassigned",
    proposedDate: null,
    proposedInspectorId: null,
    startTime: null,
    endTime: null,
    travelMinutesBefore: 0,
    reasonCode: "UNASSIGNED_NO_SAFE_WINDOW",
    unassignedEvidence: { qualifiedInspectorsConsidered: ["AAA"], availableWindowsChecked: ["AAA Fri–Fri 2 Oct: full"] },
  }),
];

const run: P2ScheduleRun = {
  runId: "run-1",
  scheduleDate: FRI,
  createdAt: "2026-09-25T06:00:00.000Z",
  updatedAt: "2026-09-25T06:10:00.000Z",
  state: "completed",
  errorMessage: null,
  previousRunId: null,
  assumptions: P2_POC_ASSUMPTIONS,
  absenceEntries: [{ id: "a", inspectorId: "CCC", inspectorName: "Cy Absent", date: FRI, note: null, createdAt: "t" }],
  totalInspections: assignments.length,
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
    comparisonSummary: { sameInspector: 4, changedInspector: 0, newlyAssigned: 0, unassigned: 0, notComparable: 0 },
  },
  agent: { name: null, version: null, model: null, conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
  log: [],
};

const lookup: P2DisplayLookup = { inspectors: { AAA: "Al Adams", BBB: "Bea Brown", CCC: "Cy Absent" }, inspections: {} };
const base = { date: FRI, run: "run-1" };

describe("day calendar model (layout of saved decisions only)", () => {
  it("places today's bookings with travel blocks and free time, and marks recorded absences", () => {
    const m = buildDayCalendar({ run, day: null, selectedInspectionNo: null, lookup, approved: true });
    expect(m).toMatchObject({ day: FRI, isOriginalDay: true, isBusinessDay: true, shiftStart: 480, shiftEnd: 1020 });
    const aaa = m.rows.find((r) => r.inspectorId === "AAA")!;
    expect(aaa.blocks.map((b) => [b.kind, b.from, b.to])).toEqual([
      ["travel", 510, 540],
      ["scheduled", 540, 555],
    ]);
    expect(aaa.free).toEqual([
      { from: 480, to: 510 },
      { from: 555, to: 1020 },
    ]);
    expect(m.rows.find((r) => r.inspectorId === "CCC")).toMatchObject({ absent: true, blocks: [], free: [] });
    // Monday's slot is not on Friday's calendar.
    expect(m.rows.flatMap((r) => r.blocks).some((b) => b.inspectionNo === "20")).toBe(false);
    expect(m.window.map((w) => [w.date, w.bookings])).toEqual([
      [FRI, 2],
      [MON, 1],
      ["2026-09-29", 0],
      ["2026-09-30", 0],
      ["2026-10-01", 0],
      ["2026-10-02", 0],
    ]);
  });

  it("shows the proposed future slot on its own day", () => {
    const m = buildDayCalendar({ run, day: MON, selectedInspectionNo: null, lookup });
    expect(m.isOriginalDay).toBe(false);
    expect(m.rows.map((r) => [r.inspectorId, r.blocks.map((b) => b.kind)])).toEqual([["BBB", ["travel", "proposed"]]]);
  });

  it("selecting a rescheduled inspection highlights exactly the inspectors the agent checked, and exposes the proposal", () => {
    const m = buildDayCalendar({ run, day: FRI, selectedInspectionNo: "20", lookup });
    expect(m.rows.filter((r) => r.highlighted).map((r) => r.inspectorId)).toEqual(["AAA", "BBB"]);
    expect(m.selection).toMatchObject({ noSafeSlotToday: true, proposed: { date: MON, startTime: "08:30", inspectorId: "BBB", inspectorName: "Bea Brown" } });
    expect(m.pickList.map((p) => p.inspectionNo)).toEqual(["20", "30"]);
  });

  it("once the proposal is approved, later-day slots are scheduled, not pending", () => {
    const pending = buildDayCalendar({ run, day: MON, selectedInspectionNo: null, lookup });
    expect(pending.rows[0].blocks.map((b) => b.kind)).toEqual(["travel", "proposed"]);
    const approved = buildDayCalendar({ run, day: MON, selectedInspectionNo: null, lookup, approved: true });
    expect(approved.rows[0].blocks.map((b) => b.kind)).toEqual(["travel", "scheduled"]);
    expect(approved.approved).toBe(true);
  });

  it("an unapproved recovery proposes only the bookings it changed; bookings carried over from the approved proposal stay scheduled", () => {
    // Approved proposal: 10 with AAA at 09:00, 20 on Monday with BBB. The recovery moves 10 to BBB at 10:00 and leaves 20 alone.
    const moved = assignments.map((a) => (a.inspectionNo === "10" ? { ...a, proposedInspectorId: "BBB", startTime: "10:00", endTime: "10:15" } : a));
    const recovery: P2ScheduleRun = {
      ...run,
      runId: "run-2",
      mode: "absence_revision",
      revisionScope: { kind: "absence", baselineRunId: "run-1", baselineApprovedAt: "t", absentInspectorIds: ["AAA"], affectedInspectionNos: ["10"] },
      proposal: { ...run.proposal!, runId: "run-2", assignments: moved },
    };
    const fri = buildDayCalendar({ run: recovery, day: FRI, selectedInspectionNo: null, lookup, approvedAssignments: assignments });
    const bbb = fri.rows.find((r) => r.inspectorId === "BBB")!;
    expect(bbb.blocks.filter((b) => b.kind !== "travel").map((b) => [b.inspectionNo, b.kind])).toEqual([
      ["11", "scheduled"],
      ["10", "proposed"],
    ]);
    const mon = buildDayCalendar({ run: recovery, day: MON, selectedInspectionNo: null, lookup, approvedAssignments: assignments });
    expect(mon.rows[0].blocks.map((b) => b.kind)).toEqual(["travel", "scheduled"]);
  });

  it("treats weekends as non-working days", () => {
    const m = buildDayCalendar({ run, day: "2026-09-26", selectedInspectionNo: null, lookup });
    expect(m).toMatchObject({ isBusinessDay: false, rows: [] });
  });
});

describe("DayCalendar display states", () => {
  it("shows navigation, the five-business-day window, and the legend", () => {
    render(<DayCalendar model={buildDayCalendar({ run, day: null, selectedInspectionNo: null, lookup })} base={base} />);
    expect(screen.getByRole("link", { name: /Previous day/ })).toHaveAttribute("href", expect.stringContaining("day=2026-09-24"));
    expect(screen.getByRole("link", { name: "Today" })).toHaveAttribute("href", expect.stringContaining(`day=${FRI}`));
    expect(screen.getByRole("link", { name: /Next day/ })).toHaveAttribute("href", expect.stringContaining("day=2026-09-26"));
    expect(screen.getByLabelText("Go to date")).toHaveValue(FRI);
    const window = screen.getByRole("navigation", { name: "Five-business-day search window" });
    expect(within(window).getAllByRole("link")).toHaveLength(6);
    const legend = within(screen.getByRole("list", { name: "Legend" })).getAllByRole("listitem").map((li) => li.textContent);
    // The legend, then this day's status: the unapproved proposal's Friday slots await approval.
    expect(legend).toEqual([
      "Scheduled", "Travel time", "Available time", "Proposed – awaiting supervisor approval", "Absent or unavailable",
      // Markers drawn on top of a block (Proposed / Scheduled / Rejected styles unchanged).
      "⏱Fixed time (source ScheduledStartTime)", ...(INTERVENTION_PAGE_ENABLED ? ["!Intervention required"] : []), "SESupervisor exception", "SOSupervisor override",
      "Proposed – awaiting supervisor approval",
    ]);
    expect(screen.getByTestId("absent-row")).toHaveTextContent("Absent");
  });

  it("for a selected rescheduled inspection, says no safe slot today and links to the proposed date", () => {
    render(<DayCalendar model={buildDayCalendar({ run, day: FRI, selectedInspectionNo: "20", lookup })} base={base} />);
    expect(screen.getByText(NO_SAFE_SLOT_TODAY)).toBeInTheDocument();
    expect(screen.getAllByText(PENDING_SLOT_LABEL).length).toBeGreaterThan(0);
    expect(screen.getByText("Mon, Sep 28, 2026", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to proposed date" })).toHaveAttribute("href", expect.stringContaining(`day=${MON}`));
    expect(screen.getByRole("link", { name: "Go to proposed date" })).toHaveAttribute("href", expect.stringContaining("sel=20"));
  });

  it("labels an approved proposal's future day as scheduled", () => {
    render(<DayCalendar model={buildDayCalendar({ run, day: MON, selectedInspectionNo: null, lookup, approved: true })} base={base} />);
    expect(screen.getByText(APPROVED_SLOT_LABEL)).toBeInTheDocument();
    expect(document.querySelector('[data-kind="proposed"]')).toBeNull();
  });

  it("labels a future day's pending slot as awaiting supervisor approval", () => {
    render(<DayCalendar model={buildDayCalendar({ run, day: MON, selectedInspectionNo: null, lookup })} base={base} />);
    expect(screen.getAllByText(PENDING_SLOT_LABEL).length).toBeGreaterThan(0);
    expect(document.querySelector('[data-kind="proposed"]')).toHaveAttribute("title", expect.stringContaining(PENDING_SLOT_LABEL));
  });

  it("explains a weekend instead of drawing a schedule", () => {
    render(<DayCalendar model={buildDayCalendar({ run, day: "2026-09-27", selectedInspectionNo: null, lookup })} base={base} />);
    expect(screen.getByText(/is not a working day in this POC/)).toBeInTheDocument();
  });
});

describe("display text and assumptions", () => {
  it("describes a rescheduled decision from its saved fields", () => {
    expect(describeDecision(assignments[2], lookup)).toBe(
      "Proposed for Mon, Sep 28, 2026 at 8:30 AM with Bea Brown — POC proposed availability, pending supervisor approval. No safe eligible slot on Fri, Sep 25, 2026. Required discipline: Res - Building.",
    );
    expect(describeDecision(assignments[3], lookup)).toMatch(/no qualified inspector has a safe in-shift window today or in the next five business days/);
  });

  it("shows the working-day, holiday, future-availability, and no-Accela assumptions", () => {
    const rows = Object.fromEntries(describeAssumptions(P2_POC_ASSUMPTIONS).map((r) => [r.label, r.value]));
    expect(rows["Shift"]).toBe("08:00–17:00");
    expect(rows["Working days"]).toBe("Monday–Friday; Saturday and Sunday excluded");
    expect(rows["Holidays"]).toBe("No holiday calendar in this POC");
    expect(rows["Future availability"]).toBe("POC proposed availability, pending supervisor approval");
    expect(rows["External systems"]).toBe("No Accela update and no automatic applicant message");
  });
});

describe("POC simulated travel on the calendar (saved values, shown as saved)", () => {
  const travelLookup: P2DisplayLookup = { inspectors: { BURKEMJ: "Michael Burke" }, inspections: {} };
  // Saved values on purpose: the calendar shows what was saved and never recalculates travel.
  const saved = [
    d({ inspectionNo: "703595", proposedInspectorId: "BURKEMJ", startTime: "08:23", endTime: "08:38", travelMinutesBefore: 23, travelType: "simulated", travelConfigVersion: "poc-travel-sim-v1" }),
    d({ inspectionNo: "703741", proposedInspectorId: "BURKEMJ", startTime: "08:38", endTime: "08:53", travelMinutesBefore: 0, travelType: "same_parcel" }),
    d({ inspectionNo: "L1", proposedInspectorId: "BURKEMJ", startTime: "09:00", endTime: "09:15", travelMinutesBefore: 0, travelType: "remote_lri" }),
  ];
  const travelRun: P2ScheduleRun = { ...run, absenceEntries: [], proposal: { ...run.proposal!, assignments: saved } };
  const model = () => buildDayCalendar({ run: travelRun, day: FRI, selectedInspectionNo: null, lookup: travelLookup });

  it("labels a simulated trip 'Estimated travel — POC simulation' with its saved minutes", () => {
    const burke = model().rows.find((r) => r.inspectorId === "BURKEMJ")!;
    const travel = burke.blocks.filter((b) => b.kind === "travel");
    expect(travel.map((b) => [b.label, b.from, b.to])).toEqual([["Estimated travel — POC simulation · 23 min", 480, 503]]);
    render(<DayCalendar model={model()} base={base} />);
    const block = screen.getByTitle("Estimated travel — POC simulation · 23 min");
    expect(block).toHaveTextContent("Est.");
    expect(block).toHaveTextContent("23m");
  });

  it("marks inspections reached without travel with their reason (same parcel, remote / LRI)", () => {
    render(<DayCalendar model={model()} base={base} />);
    // Each block's tooltip ends with its status in the export's words.
    expect(screen.getByTitle(/^703741 · 08:38–08:53 · Same parcel — no travel required — /)).toHaveTextContent("0m");
    expect(screen.getByTitle(/^L1 · 09:00–09:15 · Remote\/LRI — no travel — /)).toHaveTextContent("0m");
  });

  it("keeps older decisions (no travel type) as plain travel blocks", () => {
    const m = buildDayCalendar({ run, day: FRI, selectedInspectionNo: null, lookup });
    expect(m.rows.flatMap((r) => r.blocks).filter((b) => b.kind === "travel").map((b) => b.label)).toEqual(["Travel 30 min"]);
  });
});

// ── Pending proposal status: the same rule and words as the export ───────────

describe("calendar status of a proposal before and after the supervisor's decision", () => {
  const kinds = (m: ReturnType<typeof buildDayCalendar>) => m.rows.flatMap((r) => r.blocks.filter((b) => b.kind !== "travel").map((b) => `${b.inspectionNo}:${b.kind}`));
  const recoveryOf = (assigns: P2ProposedAssignment[]): P2ScheduleRun => ({
    ...run,
    runId: "run-2",
    mode: "absence_revision",
    revisionScope: { kind: "absence", baselineRunId: "run-1", baselineApprovedAt: "t", absentInspectorIds: ["AAA"], affectedInspectionNos: ["10"] },
    proposal: { ...run.proposal!, runId: "run-2", assignments: assigns },
  });

  it("1. an unapproved initial proposal shows its same-day appointments as pending, never scheduled", () => {
    const fri = buildDayCalendar({ run, day: FRI, selectedInspectionNo: null, lookup });
    expect(kinds(fri)).toEqual(["10:proposed", "11:proposed"]);
    // Even when an older approved schedule exists for the date, an initial proposal is not compared with it.
    expect(kinds(buildDayCalendar({ run, day: FRI, selectedInspectionNo: null, lookup, approvedAssignments: assignments }))).toEqual(["10:proposed", "11:proposed"]);
    expect(fri.proposalStatus).toBe(PROPOSAL_STATUS.pending);
    render(<DayCalendar model={fri} base={base} />);
    const blocks = [...document.querySelectorAll('[data-kind="proposed"]')];
    expect(blocks).toHaveLength(2);
    for (const b of blocks) {
      expect(b).toHaveAttribute("title", expect.stringContaining("Proposed – awaiting supervisor approval"));
      expect(b.className).toContain("border-dashed");
      expect(b.className).toContain("bg-warning-bg");
      expect(b.className).not.toContain("bg-primary");
    }
    expect(document.querySelector('[data-kind="scheduled"]')).toBeNull();
    // Legend entry and the day's status chip.
    expect(screen.getAllByText(PENDING_SLOT_LABEL, { selector: "li" })).toHaveLength(2);
  });

  it("2. an unapproved initial proposal shows its later-day appointments as pending", () => {
    expect(kinds(buildDayCalendar({ run, day: MON, selectedInspectionNo: null, lookup }))).toEqual(["20:proposed"]);
  });

  it("3. an unapproved absence recovery keeps unchanged approved work scheduled and shows only changed work as pending", () => {
    // Recovery: 10 moves from AAA 09:00 to BBB 10:00; 11 (BBB 08:00) and 20 (Mon) are unchanged; 40 is newly added.
    const added = d({ inspectionNo: "40", proposedInspectorId: "BBB", startTime: "11:00", endTime: "11:15", travelMinutesBefore: 20 });
    const recovery = recoveryOf([...assignments.map((a) => (a.inspectionNo === "10" ? { ...a, proposedInspectorId: "BBB", startTime: "10:00", endTime: "10:15" } : a)), added]);
    const fri = buildDayCalendar({ run: recovery, day: FRI, selectedInspectionNo: null, lookup, approvedAssignments: assignments });
    expect(kinds(fri)).toEqual(["11:scheduled", "10:proposed", "40:proposed"]);
    expect(kinds(buildDayCalendar({ run: recovery, day: MON, selectedInspectionNo: null, lookup, approvedAssignments: assignments }))).toEqual(["20:scheduled"]);
    render(<DayCalendar model={fri} base={base} />);
    expect(document.querySelector('[data-kind="scheduled"]')).toHaveAttribute("title", expect.stringContaining("— Scheduled"));
    expect(document.querySelectorAll('[data-kind="proposed"]')).toHaveLength(2);
    // Without an approved baseline, nothing in it is scheduled.
    expect(kinds(buildDayCalendar({ run: recovery, day: FRI, selectedInspectionNo: null, lookup, approvedAssignments: null }))).toEqual(["11:proposed", "10:proposed", "40:proposed"]);
  });

  it("4. an approved proposal shows all its work in the scheduled style", () => {
    const fri = buildDayCalendar({ run, day: FRI, selectedInspectionNo: null, lookup, approved: true });
    expect(kinds(fri)).toEqual(["10:scheduled", "11:scheduled"]);
    expect(kinds(buildDayCalendar({ run, day: MON, selectedInspectionNo: null, lookup, approved: true }))).toEqual(["20:scheduled"]);
    expect(fri.proposalStatus).toBe(PROPOSAL_STATUS.approved);
    render(<DayCalendar model={fri} base={base} />);
    expect(document.querySelector('[data-kind="proposed"]')).toBeNull();
    expect(document.querySelector('[data-kind="scheduled"]')?.className).toContain("bg-primary");
  });

  it("5. a rejected proposal is never drawn as scheduled or pending (the screens fall back to the approved schedule)", () => {
    const fri = buildDayCalendar({ run, day: FRI, selectedInspectionNo: null, lookup, rejected: true });
    expect(kinds(fri)).toEqual(["10:rejected", "11:rejected"]);
    expect(fri.proposalStatus).toBe(PROPOSAL_STATUS.rejected);
    render(<DayCalendar model={fri} base={base} />);
    expect(document.querySelector('[data-kind="scheduled"]')).toBeNull();
    expect(document.querySelector('[data-kind="proposed"]')).toBeNull();
    expect(document.querySelector('[data-kind="rejected"]')).toHaveAttribute("title", expect.stringContaining(REJECTED_SLOT_LABEL));
    expect(screen.getAllByText(REJECTED_SLOT_LABEL).length).toBeGreaterThan(0);
    // (Which run the calendar opens on after a rejection — the last approved one — is covered in current-proposal.test.ts.)
  });

  it("6. the calendar's words are the export's ScheduleStatus and ProposalStatus for the same bookings", () => {
    const inspections = ["10", "11", "20", "30"].map((no) => ({ inspectionNo: no, scheduleDate: FRI, scheduledStartTime: null, currentInspectorName: null }) as P2Inspection);
    const recovery = recoveryOf(assignments.map((a) => (a.inspectionNo === "10" ? { ...a, proposedInspectorId: "BBB", startTime: "10:00", endTime: "10:15" } : a)));
    for (const [r, ctx] of [
      [run, { approved: false, rejected: false, approvedAssignments: null }],
      [run, { approved: true, rejected: false, approvedAssignments: null }],
      [run, { approved: false, rejected: true, approvedAssignments: null }],
      [recovery, { approved: false, rejected: false, approvedAssignments: assignments }],
    ] as const) {
      const rows = scheduleExportRows({ run: r, inspections, inspectorNames: {}, ...ctx });
      const exported = new Map(rows.map((row) => [String(row[EXPORT_HEADERS.indexOf("InspectionNo")]), row]));
      for (const day of [FRI, MON]) {
        const model = buildDayCalendar({ run: r, day, selectedInspectionNo: null, lookup, ...ctx });
        for (const b of model.rows.flatMap((x) => x.blocks.filter((y) => y.kind !== "travel"))) {
          const row = exported.get(b.inspectionNo)!;
          expect(SCHEDULE_STATUS[b.kind as "scheduled" | "proposed" | "rejected"]).toBe(row[EXPORT_HEADERS.indexOf("ScheduleStatus")]);
          expect(model.proposalStatus).toBe(row[EXPORT_HEADERS.indexOf("ProposalStatus")]);
        }
      }
    }
    expect([PENDING_SLOT_LABEL, REJECTED_SLOT_LABEL]).toEqual([SCHEDULE_STATUS.proposed, SCHEDULE_STATUS.rejected]);
    expect(APPROVED_SLOT_LABEL.startsWith(SCHEDULE_STATUS.scheduled)).toBe(true);
  });
});
