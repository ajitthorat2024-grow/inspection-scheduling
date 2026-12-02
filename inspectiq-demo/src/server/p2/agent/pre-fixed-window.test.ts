/** @jest-environment node */
import { buildP2AgentInstructions, scopedRevisionTurnMessage } from "@/server/p2/agent/instructions";
import { createP2ScheduleRun } from "@/server/p2/agent/scheduling-agent";
import { executeP2Tool, type P2ToolContext } from "@/server/p2/agent/tools";
import { findMissingPreFixedWindowEvidence, MIN_PRE_FIXED_WINDOW_MINUTES } from "@/server/p2/agent/validate-proposal";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2Repository } from "@/server/p2/repository-core";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import { simulateTravel } from "@/server/p2/travel-simulation";
import type { P2Inspection, P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

/**
 * Time before a fixed-time inspection (rule 15) and the targeted review used
 * for Dustin Howie's case. The agent decides; code only exposes the reopened
 * inspections and reports a later-day move that lacks pre-fixed-window evidence.
 */

const WED = "2026-09-23";
const THU = "2026-09-24";
const DISC = "Res New Townhome - Building";
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

function decision(no: string, o: Partial<P2ProposedAssignment>): P2ProposedAssignment {
  return {
    inspectionNo: no,
    result: "assigned",
    originalDate: WED,
    proposedDate: WED,
    proposedInspectorId: "HOWIEDT",
    startTime: "10:00",
    endTime: "10:15",
    travelMinutesBefore: 25,
    requiredDiscipline: DISC,
    reasonCode: "FIXED_TIME_QUALIFIED_ASSIGNMENT",
    sourceRefs: [`INSP:${no}`],
    comparisonWithCurrentAssignment: "not_comparable",
    changeFromPreviousProposal: null,
    changeNote: null,
    unassignedEvidence: null,
    ...o,
  };
}

const moved = (no: string, evidence: string[]) =>
  decision(no, {
    result: "rescheduled_next_available",
    proposedDate: THU,
    startTime: "08:30",
    endTime: "08:45",
    reasonCode: "NEXT_AVAILABLE_BUSINESS_DAY",
    changeNote: "No safe slot on Wed; earliest Thu 08:30.",
    unassignedEvidence: { qualifiedInspectorsConsidered: ["HOWIEDT"], availableWindowsChecked: evidence },
  });

describe("pre-fixed-time window evidence guardrail (reports only)", () => {
  // Dustin: fixed 10:00 inspection F reached after 25 min travel, so travel begins at 09:35.
  const fixed = decision("F", {});
  const fixedStartOf = (no: string) => (no === "F" ? "10:00" : null);

  it("1–2, 5. a fixed 10:00 inspection leaves 08:00 until travel to it begins (09:35): a move to a later day without that evidence is rejected", () => {
    const errors = findMissingPreFixedWindowEvidence([fixed, moved("M1", ["HOWIEDT 10:15-10:48: travel fills gap"])], new Set(["M1"]), WED, fixedStartOf);
    expect(errors).toEqual([
      'M1 (moved to 2026-09-24 with HOWIEDT): on 2026-09-23 HOWIEDT is free from 08:00 until travel to the fixed-time inspection F begins at 09:35. Check that window first (rule 15); if nothing more fits, add to availableWindowsChecked "PRE-FIXED WINDOW HOWIEDT 08:00-09:35: <why nothing more fits>".',
    ]);
  });

  it("accepts the move once the evidence shows the window was checked", () => {
    const evidence = ["PRE-FIXED WINDOW HOWIEDT 08:00-09:35: 705492 and 705261 placed there; no room for a third plus travel to F"];
    expect(findMissingPreFixedWindowEvidence([fixed, moved("M1", evidence)], new Set(["M1"]), WED, fixedStartOf)).toEqual([]);
  });

  it("6. never changes a schedule: its input is left exactly as it was", () => {
    const input = [fixed, moved("M1", [])];
    const before = JSON.parse(JSON.stringify(input));
    findMissingPreFixedWindowEvidence(input, new Set(["M1"]), WED, fixedStartOf);
    expect(input).toEqual(before);
  });

  it("does not apply when there is no usable pre-fixed window, when the first stop is not fixed-time, or to decisions other than later-day moves", () => {
    // Travel to the fixed stop begins at 08:15: only 15 minutes (< 20) before it.
    const early = decision("F", { startTime: "08:40", endTime: "08:55", travelMinutesBefore: 25 });
    expect(MIN_PRE_FIXED_WINDOW_MINUTES).toBe(20);
    expect(findMissingPreFixedWindowEvidence([early, moved("M1", [])], new Set(["M1"]), WED, fixedStartOf)).toEqual([]);
    // The inspector's first stop has no fixed start time.
    expect(findMissingPreFixedWindowEvidence([fixed, moved("M1", [])], new Set(["M1"]), WED, () => null)).toEqual([]);
    // Not a later-day move.
    const assigned = decision("M1", { startTime: "11:00", endTime: "11:15", reasonCode: "QUALIFIED_FREE_WINDOW" });
    expect(findMissingPreFixedWindowEvidence([fixed, assigned], new Set(["M1"]), WED, fixedStartOf)).toEqual([]);
  });
});

describe("rule 15 in the agent instructions", () => {
  it("1–4. says a fixed-time inspection does not start the day, and to check 08:00 until travel to it, with travel, same-parcel and no overlap, keeping the appointment", () => {
    const text = buildP2AgentInstructions();
    expect(text).toMatch(/15\. Time before and after a fixed-time inspection\. A fixed-time inspection does not start an inspector's day, and time after it is available too\./);
    // Rule 17: safe same-day time, before and after fixed appointments, before any move to another day.
    expect(text).toMatch(/17\. Use all safe same-day capacity before moving work to another day\. Before moving any inspection to another day, review each eligible inspector's full timeline for the original day and try every position: before the first stop \(from 08:00, including before the first fixed appointment\), immediately before and immediately after each fixed appointment, between every pair of stops, and after the final stop up to 17:00 \(the 08:00 AM-05:00 PM shift\)\./);
    expect(text).toMatch(/a fixed appointment never moves to make room/);
    // Rule 6 / TC-24: the exact supervisor message.
    expect(text).toMatch(/an unresolved item whose issue is exactly "No qualified inspector is available for the required discipline\."/);
    // Rule 19 / TC-29: the tie must be recorded with the tied IDs, equal travel and impact, and the tie-breaker.
    expect(text).toMatch(/When candidates were equal you must record the tie explicitly in changeFromPreviousProposal: every tied INSPECTOR_ID, that their travel and schedule impact were equal, and the tie-breaker used/);
    expect(text).toMatch(/You must not move work to another day while any safe same-day position exists for it;/);
    expect(text).toMatch(/get both with get_poc_travel_times/);
    // Rule 6 / TC-24: no qualified inspector is Unassigned, not a clarification.
    expect(text).toMatch(/return "unassigned" with reasonCode UNASSIGNED_NO_QUALIFIED_INSPECTOR/);
    expect(text).toMatch(/Return needs_clarification only when source data is missing, invalid, or ambiguous/);
    // Rule 19: equal travel — no-impact placement first, documented tie-breaker, never move an existing booking to go earlier.
    expect(text).toMatch(/Never move an existing safe appointment only to place a new inspection earlier\./);
    expect(text).toMatch(/choose a stable, documented tie-breaker \(the lowest INSPECTOR_ID, then the earliest safe start\)/);
    expect(text).toMatch(/the same-parcel zero-travel rule/);
    expect(text).toMatch(/fixed appointments \(they keep their date and time\)/);
    expect(text).toMatch(/18\. Equal priority\./);
    // Rule 19: minimal impact to the current schedule, ties recorded, never an unqualified inspector.
    expect(text).toMatch(/19\. Minimal impact to the current schedule\. When a schedule already exists \(a review or a recovery\), keep every existing inspector, date and time wherever safe/);

    expect(text).toMatch(/Never assign an inspector who does not hold the required discipline, whatever the circumstances\./);
    expect(text).toMatch(/the window from 08:00 until the travel to that fixed-time inspection must begin is available time/);
    expect(text).toMatch(/the simulated travel from the last one on to the fixed-time inspection/);
    expect(text).toMatch(/the same-parcel zero-travel rule, and no overlap\. The fixed-time appointment itself never moves\./);
    expect(text).toMatch(/"PRE-FIXED WINDOW <INSPECTOR_ID> 08:00-<HH:MM>: <what you checked and why nothing more fits>"/);
  });

  it("tells a targeted review to try the original date and the pre-fixed window first", () => {
    const text = scopedRevisionTurnMessage({ runId: "r", scheduleDate: WED, kind: "targeted_review", absentInspectorIds: [], affectedCount: 8, remainingCount: 8 });
    expect(text).toMatch(/Targeted review: a supervisor reopened 8 inspection\(s\)/);
    expect(text).toMatch(/including each qualified inspector's window before their first fixed-time inspection \(rule 15\)/);
    expect(text).toMatch(/on a later day, use the earliest safe slot of that day \(from 08:00, including gaps\), not a time an earlier proposal gave it/);
  });

  it("rule 14: a later-day slot is the earliest safe slot of that day, and an earlier proposal's later-day time is not binding", () => {
    const text = buildP2AgentInstructions();
    expect(text).toMatch(/"Earliest" means earliest on that day: check from 08:00, including any gap between the inspector's existing stops, and do not leave usable time before it idle\./);
    expect(text).toMatch(/A later-day time from an earlier proposal is not binding — only an original-date appointment is kept \(rule 16\)\./);
  });
});

// ── Targeted review (end to end through the tools, no model) ──────────────────

function inspection(no: string, row: number, o: Partial<P2Inspection> = {}): P2Inspection {
  return {
    id: no,
    sourceRef: { sheet: "Inspections Due", row },
    servProvCode: "MECKLENBURG",
    recordId: `REC-${no}`,
    recordType: "Building/Residential/New/Townhome",
    recordTypeAlias: "Townhome",
    inspectionTeam: "SFR- New - Townhome Inspection Team",
    inspectionNo: no,
    inspectionType: "Framing",
    scheduleDate: WED,
    scheduleDateRaw: null,
    scheduledStartTime: null,
    scheduledStartTimeRaw: null,
    currentInspectorName: "Dustin Howie",
    siteAddress: null,
    siteCity: null,
    siteState: null,
    siteZip: null,
    parcelNumber: `P-${no}`,
    inspectionDistrict: "113",
    normalisationNotes: [],
    ...o,
  };
}

const sim = (day: string, from: string | null, to: string, fromParcel: string | null, toParcel: string | null) =>
  simulateTravel({ inspectorId: "HOWIEDT", scheduleDate: day, fromInspectionNo: from, toInspectionNo: to, fromParcelNumber: fromParcel, toParcelNumber: toParcel, toIsRemote: false }).travelMinutes;

const tF = sim(WED, null, "F", null, "P-F");
const baselineAssignments: P2ProposedAssignment[] = [
  decision("F", { startTime: "10:00", endTime: "10:15", travelMinutesBefore: tF, travelType: "simulated", travelFromInspectionNo: null }),
  moved("M1", ["x"]),
  { ...moved("M2", ["x"]), startTime: "09:00", endTime: "09:15" },
  { ...moved("M3", ["x"]), startTime: "09:30", endTime: "09:45" },
  { ...decision("U", { proposedInspectorId: "OTHERAB", startTime: "09:00", endTime: "09:15", travelMinutesBefore: 20, requiredDiscipline: "Commercial - Building", reasonCode: "QUALIFIED_FREE_WINDOW" }) },
];

function baselineRun(): P2ScheduleRun {
  return {
    runId: "run-base",
    scheduleDate: WED,
    createdAt: "2026-09-28T08:00:00.000Z",
    updatedAt: "2026-09-28T08:20:00.000Z",
    state: "completed",
    errorMessage: null,
    mode: "initial",
    previousRunId: null,
    assumptions: P2_POC_ASSUMPTIONS,
    absenceEntries: [],
    totalInspections: 5,
    batches: [],
    draftAssignments: baselineAssignments,
    draftUnresolvedItems: [],
    proposal: {
      runId: "run-base",
      scheduleDate: WED,
      status: "proposed",
      assumptionsUsed: ["POC"],
      absenceInputs: [],
      assignments: baselineAssignments,
      inspectorSummary: [],
      unresolvedItems: [],
      comparisonSummary: { sameInspector: 0, changedInspector: 0, newlyAssigned: 0, unassigned: 0, notComparable: 5 },
    },
    agent: { name: null, version: null, model: "gpt-5", conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
    log: [],
  };
}

function repo() {
  return new P2Repository(
    createMemoryCollectionStore({
      p2_source_manifest: { workbookFileName: "w.xlsx", workbookSha256: "x", importedAt: "t", sheets: [], scheduleDates: [{ date: WED, inspectionCount: 5 }], dataChecks: [] },
      p2_assignment_logic_reference: { available: true, fileName: "logic.js", content: "// ref", sha256: "y", importedAt: "t" },
      p2_poc_assumptions: P2_POC_ASSUMPTIONS,
      p2_inspections: [
        inspection("F", 2, { scheduledStartTime: "10:00", scheduledStartTimeRaw: "10:00:00" }),
        inspection("M1", 3),
        // M2 and M3 are at the same parcel.
        inspection("M2", 4, { parcelNumber: "P-SAME" }),
        inspection("M3", 5, { parcelNumber: "P-SAME" }),
        inspection("U", 6, { inspectionTeam: "Commercial Inspection Team" }),
      ],
      p2_inspector_disciplines: [
        { inspectorId: "HOWIEDT", inspectorName: "Dustin Howie", discipline: DISC, sourceRef: { sheet: "Inspector-Discipline", row: 2 } },
        { inspectorId: "OTHERAB", inspectorName: "Other Person", discipline: "Commercial - Building", sourceRef: { sheet: "Inspector-Discipline", row: 3 } },
      ],
      p2_inspector_districts: [
        { inspectorId: "HOWIEDT", inspectorName: "Dustin Howie", district: "113", sourceRef: { sheet: "Inspector-District", row: 2 } },
        { inspectorId: "OTHERAB", inspectorName: "Other Person", district: "113", sourceRef: { sheet: "Inspector-District", row: 3 } },
      ],
      p2_inspector_availability: [],
      p2_schedule_proposals: [baselineRun()],
      p2_supervisor_decisions: [],
    }),
  );
}

beforeAll(() => {
  process.env.AZURE_AI_PROJECT_ENDPOINT = "https://res.services.ai.azure.com/api/projects/p";
  process.env.AZURE_AI_MODEL_DEPLOYMENT_NAME = "test-deployment";
  delete process.env.P2_AGENT_RUNTIME;
});

async function targeted() {
  const repository = repo();
  const run = await createP2ScheduleRun(repository, WED, { mode: "targeted_review", baselineRunId: "run-base", inspectionNos: ["M1", "M2", "M3"] });
  const ctx: P2ToolContext = { repository, runId: run.runId, scheduleDate: WED };
  const call = async (name: string, args: unknown) => JSON.parse((await executeP2Tool(name, JSON.stringify(args), ctx)).output);
  const save = (...assignments: unknown[]) => call("save_schedule_proposal_batch", { runId: run.runId, assignments, unresolvedItems: [] });
  const saved = async (no: string) => (await repository.getRun(run.runId))!.draftAssignments.find((a) => a.inspectionNo === no)!;
  return { repository, run, call, save, saved };
}

describe("targeted review of listed inspections", () => {
  it("7. reopens only the listed inspections and carries every other decision forward unchanged", async () => {
    const { run } = await targeted();
    expect(run.mode).toBe("targeted_review");
    expect(run.revisionScope).toMatchObject({ kind: "targeted_review", baselineRunId: "run-base", affectedInspectionNos: ["M1", "M2", "M3"] });
    expect(run.draftAssignments).toEqual(baselineAssignments.filter((a) => ["F", "U"].includes(a.inspectionNo)));
    await expect(createP2ScheduleRun(repo(), WED, { mode: "targeted_review", baselineRunId: "run-base", inspectionNos: ["NOPE"] })).rejects.toThrow(/Not in proposal run-base: NOPE/);
  });

  it("7. gives the agent only the reopened inspections (with parcels and fixed times) and the inspectors holding their discipline, with Dustin's bookings", async () => {
    const { call, run } = await targeted();
    const context = await call("get_absence_recovery_context", { runId: run.runId });
    expect(context.scopeKind).toBe("targeted_review");
    expect(context.affectedInspections.map((a: { inspectionNo: string; parcelNumber: string }) => [a.inspectionNo, a.parcelNumber])).toEqual([
      ["M1", "P-M1"],
      ["M2", "P-SAME"],
      ["M3", "P-SAME"],
    ]);
    const candidates = context.candidatesByDiscipline.flatMap((c: { inspectors: { inspectorId: string }[] }) => c.inspectors);
    expect(candidates.map((i: { inspectorId: string }) => i.inspectorId)).toEqual(["HOWIEDT"]);
    expect(candidates[0].bookings.map((b: { inspectionNo: string; startTime: string }) => [b.inspectionNo, b.startTime])).toEqual([["F", "10:00"]]);
    // The unrelated inspection is not readable in this run.
    expect((await call("get_inspections_by_id", { inspectionNos: ["U", "M1"] })).notInThisRun).toEqual(["U"]);
    expect((await call("get_inspections_by_id", { inspectionNos: ["F"] })).inspections).toEqual([]);
  });

  it("3, 5. rejects moving Dustin's work to Thursday without the pre-fixed-window evidence; the fixed 10:00 appointment is untouched", async () => {
    const { save, saved } = await targeted();
    const t = sim(THU, null, "M1", null, "P-M1");
    const move = { ...moved("M1", ["HOWIEDT 10:15-10:48: travel fills gap"]), startTime: clock(480 + t), endTime: clock(495 + t), travelMinutesBefore: t, changeFromPreviousProposal: "Re-checked; still no Wednesday slot." };
    const rejected = await save(move);
    expect(rejected.saved).toBe(false);
    expect(rejected.errors[0]).toMatch(/free from 08:00 until travel to the fixed-time inspection F begins at \d{2}:\d{2}/);
    expect(await saved("F")).toEqual(baselineAssignments[0]);
    const until = clock(600 - tF);
    const accepted = await save({ ...move, unassignedEvidence: { qualifiedInspectorsConsidered: ["HOWIEDT"], availableWindowsChecked: [`PRE-FIXED WINDOW HOWIEDT 08:00-${until}: checked; M2 and M3 need it`] } });
    expect(accepted.saved).toBe(true);
    expect(await saved("F")).toEqual(baselineAssignments[0]);
  });

  it("4. work placed before the fixed-time inspection can use same-parcel zero travel, and the fixed appointment keeps its 10:00 start", async () => {
    const { save, saved } = await targeted();
    const t2 = sim(WED, null, "M2", null, "P-SAME");
    const m2 = { ...decision("M2", { startTime: clock(480 + t2), endTime: clock(495 + t2), travelMinutesBefore: t2, reasonCode: "QUALIFIED_FREE_WINDOW" }), changeFromPreviousProposal: "Placed in Dustin's Wednesday morning before the fixed 10:00 inspection." };
    // M3 is at the same parcel as M2, straight after it: 0 travel.
    const m3 = { ...decision("M3", { startTime: clock(495 + t2), endTime: clock(510 + t2), travelMinutesBefore: 0, reasonCode: "QUALIFIED_FREE_WINDOW" }), changeFromPreviousProposal: "Same parcel as M2, straight after it." };
    // F's incoming trip is now from M3: F keeps its fixed 10:00 start with that trip's travel.
    const tFromM3 = sim(WED, "M3", "F", "P-SAME", "P-F");
    const f = { ...baselineAssignments[0], travelMinutesBefore: tFromM3, changeFromPreviousProposal: "Travel now from M3 (work added before it); fixed 10:00 unchanged." };
    expect(toMin(m3.endTime!) + tFromM3).toBeLessThanOrEqual(600);
    const result = await save(m2, m3, f);
    expect(result.saved).toBe(true);
    expect(await saved("M3")).toMatchObject({ travelMinutesBefore: 0, travelType: "same_parcel" });
    expect(await saved("F")).toMatchObject({ startTime: "10:00", endTime: "10:15", travelMinutesBefore: tFromM3, travelFromInspectionNo: "M3" });
  });
});
