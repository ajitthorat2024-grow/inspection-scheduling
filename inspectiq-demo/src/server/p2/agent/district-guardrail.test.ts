/** @jest-environment node */
import { buildP2AgentInstructions } from "@/server/p2/agent/instructions";
import { createP2ScheduleRun } from "@/server/p2/agent/scheduling-agent";
import { executeP2Tool } from "@/server/p2/agent/tools";
import { findOutOfDistrictAssignments } from "@/server/p2/agent/validate-proposal";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2Repository } from "@/server/p2/repository-core";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import type { P2Inspection } from "@/types/p2";

/**
 * Regression for run-20260929181530-61d3e65d (30 Sep, roster of 70): the agent
 * booked five district-29 inspections to BURROVL, who does not cover district 29.
 * The same-district guardrail rejects such a save with the facts; it never
 * picks, names or ranks another inspector — the agent corrects its own decision.
 */

const DAY = "2026-09-30";
const NEXT = "2026-10-01";
const DISC = "Res New Townhome - Electrical";
const TEAM = "SFR- New - Townhome Inspection Team";

function inspection(no: string, o: Partial<P2Inspection> = {}): P2Inspection {
  return {
    id: no, sourceRef: { sheet: "Inspections Due", row: 5 }, servProvCode: "MECKLENBURG", recordId: `RES-${no}`, recordType: "Building/Residential/Electrical/NA",
    recordTypeAlias: "Res", inspectionTeam: TEAM, inspectionNo: no, inspectionType: "RF - Rough Inspection", scheduleDate: DAY,
    scheduleDateRaw: null, scheduledStartTime: null, scheduledStartTimeRaw: null, currentInspectorName: null, siteAddress: null, siteCity: null,
    siteState: null, siteZip: null, parcelNumber: `P${no}`, inspectionDistrict: "29", normalisationNotes: [], ...o,
  };
}

const districtRows = (id: string, districts: string[]) => districts.map((district, i) => ({ inspectorId: id, inspectorName: id, district, sourceRef: { sheet: "Inspector-District" as const, row: 10 + i } }));

async function setup(inspections: P2Inspection[]) {
  const repository = new P2Repository(
    createMemoryCollectionStore({
      p2_source_manifest: { workbookFileName: "w", workbookSha256: "x", importedAt: "t", sheets: [], scheduleDates: [{ date: DAY, inspectionCount: inspections.length }], dataChecks: [] },
      p2_assignment_logic_reference: { available: true, fileName: "l.js", content: "//", sha256: "y", importedAt: "t" },
      p2_poc_assumptions: P2_POC_ASSUMPTIONS,
      p2_inspections: inspections,
      p2_inspector_disciplines: ["BURROVL", "SKOTWAL", "THORNDM"].map((id, i) => ({ inspectorId: id, inspectorName: id, discipline: DISC, sourceRef: { sheet: "Inspector-Discipline" as const, row: 5 + i } })),
      // BURROVL's real district list from the 30 Sep roster (no 29); SKOTWAL and THORNDM cover 29.
      p2_inspector_districts: [...districtRows("BURROVL", ["79", "81", "83", "187", "227", "231"]), ...districtRows("SKOTWAL", ["29"]), ...districtRows("THORNDM", ["29", "31"])],
      p2_schedule_proposals: [],
      p2_supervisor_decisions: [],
      p2_inspector_availability: [],
    }),
  );
  const run = await createP2ScheduleRun(repository, DAY, { mode: "initial" });
  const ctx = { repository, runId: run.runId, scheduleDate: DAY };
  const call = async (name: string, args: unknown) => JSON.parse((await executeP2Tool(name, JSON.stringify(args), ctx)).output);
  const travel = async (inspectorId: string, toInspectionNo: string, scheduleDate = DAY) =>
    (await call("get_poc_travel_times", { trips: [{ inspectorId, toInspectionNo, scheduleDate, fromInspectionNo: null }] })).trips[0].travelMinutes as number;
  return { repository, run, call, travel };
}

const booking = (no: string, inspectorId: string, start: string, end: string, travel: number, o: Record<string, unknown> = {}) => ({
  inspectionNo: no, result: "assigned", originalDate: DAY, proposedDate: DAY, proposedInspectorId: inspectorId, startTime: start, endTime: end,
  travelMinutesBefore: travel, requiredDiscipline: DISC, reasonCode: "IN_DISTRICT_ASSIGNMENT", sourceRefs: [`INSP:${no}`, `DISC:${inspectorId}`, "DISTRICT:29"],
  comparisonWithCurrentAssignment: "not_comparable", changeFromPreviousProposal: null, changeNote: null, unassignedEvidence: null, ...o,
});

describe("same-district guardrail (factual check of the agent's stated assignment)", () => {
  beforeAll(() => {
    process.env.AZURE_AI_PROJECT_ENDPOINT = "https://res.services.ai.azure.com/api/projects/p";
    process.env.AZURE_AI_MODEL_DEPLOYMENT_NAME = "test-deployment";
    delete process.env.P2_AGENT_RUNTIME;
  });

  it("rejects the 30 Sep failure: district-29 inspection 568205 proposed to BURROVL, who does not cover district 29", async () => {
    const { repository, run, call, travel } = await setup([inspection("568205")]);
    const t = await travel("BURROVL", "568205");
    const save = await call("save_schedule_proposal_batch", { runId: run.runId, assignments: [booking("568205", "BURROVL", "09:09", "09:24", t)], unresolvedItems: [] });
    expect(save.saved).toBe(false);
    const message = save.errors.join("\n");
    expect(message).toMatch(/568205: requires district 29, but proposed inspector BURROVL does not cover district 29 in Inspector-District/);
    // Code does not select a replacement: no candidate is named, and nothing is saved or reassigned.
    expect(message).not.toMatch(/SKOTWAL|THORNDM/);
    expect((await repository.getRun(run.runId))?.draftAssignments).toEqual([]);

    // The agent corrects its own decision; a qualified inspector who covers district 29 is accepted.
    const fixed = await call("save_schedule_proposal_batch", { runId: run.runId, assignments: [booking("568205", "SKOTWAL", "09:09", "09:24", await travel("SKOTWAL", "568205"))], unresolvedItems: [] });
    expect(fixed.saved).toBe(true);
    expect((await repository.getRun(run.runId))?.draftAssignments.map((a) => a.proposedInspectorId)).toEqual(["SKOTWAL"]);
  });

  it("applies to later-day moves too, and leaves unassigned results alone", () => {
    const covers = (id: string, d: string) => (id === "SKOTWAL" && d === "29");
    const all = new Set(["1", "2", "3"]);
    const errors = findOutOfDistrictAssignments(
      [
        { inspectionNo: "1", result: "rescheduled_next_available", proposedInspectorId: "BURROVL" },
        { inspectionNo: "2", result: "unassigned", proposedInspectorId: null },
        { inspectionNo: "3", result: "assigned", proposedInspectorId: "SKOTWAL" },
      ],
      all,
      () => "29",
      covers,
    );
    expect(errors).toEqual([expect.stringMatching(/^1: requires district 29, but proposed inspector BURROVL does not cover district 29/)]);
  });

  it("keeps missing-district inspections outside the check: they stay needs_clarification and never reach the agent", async () => {
    expect(findOutOfDistrictAssignments([{ inspectionNo: "x", result: "assigned", proposedInspectorId: "BURROVL" }], new Set(["x"]), () => "  ", () => false)).toEqual([]);
    const { run } = await setup([inspection("NODIST", { inspectionDistrict: null }), inspection("568205")]);
    expect(run.draftAssignments).toEqual([expect.objectContaining({ inspectionNo: "NODIST", result: "needs_clarification", proposedInspectorId: null })]);
  });
});

describe("fixed start time on a later business day (rule 21)", () => {
  const WINDOW = ["2026-09-30", "2026-10-01", "2026-10-02", "2026-10-05", "2026-10-06", "2026-10-07"];
  const later = (no: string, inspectorId: string, start: string, end: string, travel: number, date = NEXT) =>
    booking(no, inspectorId, start, end, travel, {
      result: "rescheduled_next_available", proposedDate: date, reasonCode: "NEXT_AVAILABLE_BUSINESS_DAY",
      changeNote: `No safe in-district inspector at ${start} on Wed 30 Sep; same fixed time on ${date}.`,
      unassignedEvidence: { qualifiedInspectorsConsidered: ["SKOTWAL", "THORNDM"], availableWindowsChecked: [`2026-09-30 ${start}: SKOTWAL and THORNDM busy (test fixture).`] },
    });

  it("(physical) cannot fit on day one: accepted on the next business day at the same exact time", async () => {
    const { run, call, travel } = await setup([inspection("FIX1", { scheduledStartTime: "10:00", scheduledStartTimeRaw: "10:00" })]);
    const t = await travel("SKOTWAL", "FIX1", NEXT);
    const moved = booking("FIX1", "SKOTWAL", "10:00", "10:15", t, {
      result: "rescheduled_next_available", proposedDate: NEXT, reasonCode: "NEXT_AVAILABLE_BUSINESS_DAY",
      changeNote: "No safe in-district inspector at 10:00 on Wed 30 Sep; same fixed time Thu 1 Oct with SKOTWAL.",
      unassignedEvidence: { qualifiedInspectorsConsidered: ["SKOTWAL", "THORNDM"], availableWindowsChecked: ["2026-09-30 10:00: SKOTWAL and THORNDM busy (test fixture)."] },
    });
    expect((await call("save_schedule_proposal_batch", { runId: run.runId, assignments: [moved], unresolvedItems: [] })).saved).toBe(true);
  });

  it("(remote/LRI) cannot fit on day one: accepted on the next business day at the same exact time, with zero travel", async () => {
    const { run, call, travel } = await setup([inspection("LRI1", { scheduledStartTime: "08:10", scheduledStartTimeRaw: "08:10", inspectionType: "LRI - FI - Final Inspection" })]);
    const t = await travel("THORNDM", "LRI1", NEXT);
    expect(t).toBe(0);
    const save = await call("save_schedule_proposal_batch", { runId: run.runId, assignments: [later("LRI1", "THORNDM", "08:10", "08:25", t)], unresolvedItems: [] });
    expect(save.saved).toBe(true);
  });

  it("a fixed-time inspection cannot be booked at a different time, on the original date or a later day", async () => {
    const { repository, run, call, travel } = await setup([inspection("FIX2", { scheduledStartTime: "10:00", scheduledStartTimeRaw: "10:00" })]);
    const sameDay = await call("save_schedule_proposal_batch", { runId: run.runId, assignments: [booking("FIX2", "SKOTWAL", "10:30", "10:45", await travel("SKOTWAL", "FIX2"))], unresolvedItems: [] });
    expect(sameDay.saved).toBe(false);
    expect(sameDay.errors.join("\n")).toMatch(/FIX2: its source ScheduledStartTime is 10:00, a fixed appointment time, but it is booked at 10:30/);
    const nextDay = await call("save_schedule_proposal_batch", { runId: run.runId, assignments: [later("FIX2", "SKOTWAL", "11:00", "11:15", await travel("SKOTWAL", "FIX2", NEXT))], unresolvedItems: [] });
    expect(nextDay.saved).toBe(false);
    expect(nextDay.errors.join("\n")).toMatch(/booked at 11:00 on 2026-10-01\. A fixed time never changes \(rule 21\)/);
    expect((await repository.getRun(run.runId))?.draftAssignments).toEqual([]);
  });

  it("no safe same-time option across five business days: unassigned or needs_clarification with evidence of every date", async () => {
    const { run, call } = await setup([
      inspection("FIX3", { scheduledStartTime: "14:00", scheduledStartTimeRaw: "14:00" }),
      inspection("FIX4", { scheduledStartTime: "14:30", scheduledStartTimeRaw: "14:30" }),
    ]);
    const evidence = { qualifiedInspectorsConsidered: ["SKOTWAL", "THORNDM"], availableWindowsChecked: WINDOW.map((d) => `${d} 14:00: SKOTWAL and THORNDM booked (test fixture).`) };
    const unassigned = { ...booking("FIX3", "SKOTWAL", "14:00", "14:15", 0), result: "unassigned", proposedDate: null, proposedInspectorId: null, startTime: null, endTime: null, travelMinutesBefore: 0, reasonCode: "UNASSIGNED_NO_SAFE_WINDOW", unassignedEvidence: evidence };
    // Without evidence the save is refused.
    const bare = await call("save_schedule_proposal_batch", { runId: run.runId, assignments: [{ ...unassigned, unassignedEvidence: null }], unresolvedItems: [] });
    expect(bare.saved).toBe(false);
    expect(bare.errors.join("\n")).toMatch(/must include unassignedEvidence/);
    const clarification = { ...unassigned, inspectionNo: "FIX4", result: "needs_clarification", reasonCode: "NEEDS_SOURCE_CLARIFICATION", unassignedEvidence: null, sourceRefs: ["INSP:FIX4"] };
    const saved = await call("save_schedule_proposal_batch", {
      runId: run.runId,
      assignments: [unassigned, clarification],
      unresolvedItems: [
        { inspectionNo: "FIX3", issue: "No safe same-time option at 14:00 on any of the six dates checked.", requiredClientInput: "Decide the appointment." },
        { inspectionNo: "FIX4", issue: "Fixed 14:30 cannot be met on any date checked.", requiredClientInput: "Confirm the time." },
      ],
    });
    expect(saved.saved).toBe(true);
    expect(evidence.availableWindowsChecked).toHaveLength(6);
  });

  it("instructs the agent: exact source time on every date, five business days, rechecks, remote/LRI included", () => {
    const text = buildP2AgentInstructions();
    expect(text).toMatch(/21\. A valid, non-blank ScheduledStartTime is a fixed appointment time and never changes\./);
    expect(text).toMatch(/try the business days of the scheduling window \(get_scheduling_window: the next five business days\) in date order, always at the same exact source start time/);
    expect(text).toMatch(/On each future date, recheck the discipline, the district \(rule 3\), absence on that date, the existing bookings and saved schedule for that date, the simulated travel into and out of it, the working day \(rule 8\), and no overlap/);
    expect(text).toMatch(/This includes remote \/ LRI fixed-time inspections: they need no travel, so before leaving one unassigned you must try its exact time on each future business day\./);
    expect(text).toMatch(/Never give a fixed-time inspection a different time on any date\./);
    expect(text).toMatch(/An inspection with a valid fixed start time may move to a later day only at its exact source start time \(rule 21\)/);
    expect(text).not.toMatch(/Do not move an inspection with a fixed start time/);
  });
});
