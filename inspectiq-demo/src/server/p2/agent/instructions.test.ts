import {
  batchTurnMessage,
  scopedRevisionTurnMessage,
  buildP2AgentInstructions,
  P2_AGENT_CORE_INSTRUCTION,
} from "@/server/p2/agent/instructions";
import { P2_AGENT_TOOLS } from "@/server/p2/agent/tools";

describe("P2 agent instructions", () => {
  it("starts with the client-specified core instruction, verbatim", () => {
    expect(P2_AGENT_CORE_INSTRUCTION).toBe(
      "You are the P2 Inspection Scheduling Agent. Use only the data returned by your tools, the supplied assignment-logic reference, and the POC assumptions. For each inspection, identify the required discipline, assess possible inspectors, and propose a time-ordered schedule. Discipline match and shift capacity including travel are mandatory. District match and lower travel are preferences in that order. Current assignments are for comparison only. Never infer a missing district from a parcel-number prefix. If the data does not prove a safe assignment, return `needs_clarification` or `unassigned` and state exactly what information is required. Cite the source IDs or row references used for every decision. Do not claim that Accela was updated.",
    );
    expect(buildP2AgentInstructions().startsWith(P2_AGENT_CORE_INSTRUCTION)).toBe(true);
  });

  it("contains no hard-coded team-to-discipline mapping", () => {
    const text = buildP2AgentInstructions();
    for (const discipline of ["Res Reno <40K", "Res SFH New", "Commercial - Building", "High Rise -"]) {
      expect(text).not.toContain(discipline);
    }
  });

  it("states the candidate, district-preference, LRI, and unresolved-result rules explicitly", () => {
    const text = buildP2AgentInstructions();
    expect(text).toMatch(/assess every available inspector/);
    // Confirmed client rule: never another district automatically; the supervisor decides.
    expect(text).toMatch(/3\. No automatic out-of-district cover\. Do not assign an inspector whose Inspector-District rows do not include the inspection's district\./);
    expect(text).toMatch(/return "unassigned" with reasonCode UNASSIGNED_NO_SAFE_WINDOW, unassignedEvidence, and an unresolved item for the supervisor/);
    expect(text).toMatch(/OUT_OF_DISTRICT_FALLBACK: not for your own use/);
    expect(text).not.toMatch(/propose a qualified, available out-of-district inspector/);
    expect(text).not.toMatch(/Consider qualified out-of-district inspectors only if/);
    expect(text).toMatch(/LRI \/ remote inspections.*zero travel/);
    expect(text).toMatch(/do not return needs_clarification only because an in-district inspector is unavailable/i);
    expect(text).toMatch(/Return needs_clarification only when/);
    expect(text).toMatch(/Return unassigned only when no safe candidate can be supported by the data/);
  });

  it("states the shift/first-travel, no-overlap, missing-source, and summary-count rules", () => {
    const text = buildP2AgentInstructions();
    expect(text).toMatch(/its earliest start is 08:00 plus that travel/);
    expect(text).toMatch(/fixed start time of 08:00 is needs_clarification/);
    expect(text).toMatch(/The working day is 08:00–17:00 and all travel happens inside it: no travel before 08:00 or after 17:00/);
    expect(text).toMatch(/must finish by 17:00\. An inspection may not end after 17:00, so the latest start is 16:45/);
    expect(text).toMatch(/fixed 17:00 start\) is needs_clarification — never assign it past the end of the day/);
    expect(text).toMatch(/The first physical trip starts from the inspector's office \(startLocation in get_poc_assumptions/);
    expect(text).not.toMatch(/15:00/);
    expect(text).toMatch(/13\. Ambiguous fixed times\. .*scheduledStartTime null but scheduledStartTimeRaw has a value/);
    expect(text).toMatch(/Never schedule it at a different or guessed time/);
    expect(text).toMatch(/Never create overlapping travel or inspection time/);
    expect(text).toMatch(/account for every inspection you are assigning earlier in that same batch/);
    expect(text).toMatch(/no usable Inspection Team or no usable InspectionDistrict, return needs_clarification/);
    expect(text).toMatch(/unassigned = "currently_unassigned"/);
  });

  it("requires a full candidate and window check before unassigned, and lets remote LRI use any free 15-minute window", () => {
    const text = buildP2AgentInstructions();
    expect(text).toMatch(/Mark an inspection unassigned only after you have checked every source-supported qualified inspector/);
    expect(text).toMatch(/qualifiedInspectorsConsidered/);
    expect(text).toMatch(/availableWindowsChecked/);
    expect(text).toMatch(/remote LRI inspection has zero travel and can use any free 15-minute window within the working day \(08:00–17:00\)/);
  });

  it("asks for compact structured decisions with a controlled reason code — no per-item narrative", () => {
    const text = buildP2AgentInstructions();
    expect(text).toMatch(/Do not write a narrative for each inspection/);
    for (const code of ["QUALIFIED_FREE_WINDOW", "FIXED_TIME_QUALIFIED_ASSIGNMENT", "IN_DISTRICT_ASSIGNMENT", "OUT_OF_DISTRICT_FALLBACK", "ABSENCE_RECOVERY_REASSIGNMENT", "UNASSIGNED_NO_SAFE_WINDOW", "NEEDS_SOURCE_CLARIFICATION"]) {
      expect(text).toContain(code);
    }
    expect(text).toMatch(/sourceRefs: .*INSP:<InspectionNo>/);
    expect(text).not.toMatch(/reason: one or two plain-English sentences/);
    expect(text).toMatch(/excluded from this POC as capacity exceptions/);
  });

  it("states the next-available-business-day rule: original day first, then the five-day window in order, else unassigned", () => {
    const text = buildP2AgentInstructions();
    expect(text).toMatch(/14\. Next available business day\. Always try the original day first\./);
    expect(text).toMatch(/search the days from get_scheduling_window \(the next five business days, Monday–Friday, no holidays\) in date order/);
    expect(text).toMatch(/earliest safe slot that meets discipline, absence on that day, travel, shift, and no-overlap requirements/);
    expect(text).toMatch(/If no day in the window has a safe slot, return "unassigned" with unassignedEvidence/);
    expect(text).toMatch(/A later-day slot is a proposal pending supervisor approval/);
  });

  it("tells a scoped revision to use one context call, one save, and to finalise in the same turn", () => {
    const text = scopedRevisionTurnMessage({ runId: "r", scheduleDate: "2026-09-25", kind: "absence", absentInspectorIds: ["SALASAR"], affectedCount: 9, remainingCount: 9 });
    expect(text).toMatch(/call get_absence_recovery_context\("r"\) once/);
    expect(text).toMatch(/one save_schedule_proposal_batch call/);
    expect(text).toMatch(/in this same turn, call save_schedule_proposal/);
  });

  it("tells a revision turn to use the previous proposal and absences as context only", () => {
    const text = batchTurnMessage({ runId: "r", scheduleDate: "2026-09-23", mode: "revision", absenceCount: 1, savedCount: 0, totalInspections: 487 });
    expect(text).toMatch(/revision run/);
    expect(text).toMatch(/1 supervisor absence entry is recorded/);
    expect(text).toMatch(/context only/);
  });

  it("states the POC travel simulation rules: use the simulator's value, 0 for remote / LRI and back-to-back same parcel, and check both trips when inserting", () => {
    const text = buildP2AgentInstructions();
    expect(text).toMatch(/Travel time is a POC simulation .* not map, GPS, road or traffic data/);
    expect(text).toMatch(/travelMinutesBefore is the travelMinutes that get_poc_travel_times returns for that movement/);
    expect(text).toMatch(/For the first physical inspection of the day, fromInspectionNo and fromParcelNumber are null/);
    expect(text).toMatch(/Remote \/ LRI: 0\. Consecutive physical inspections of the same inspector on the same day at the same non-empty ParcelNumber: 0/);
    expect(text).toMatch(/Every other physical trip: the simulator's stable value, 5–45 minutes/);
    expect(text).toMatch(/Use the value as given; never pick your own/);
    expect(text).toMatch(/get the travel for both the incoming movement .* and the outgoing one/);
    expect(text).not.toMatch(/START_DISTRICT|MAX_TRAVEL_MINUTES|Travel Time Matrix|\bget_travel_times?\b|travelFromDistrict/);
  });

  it("4. tells the agent to batch a scheduling batch's travel checks into get_poc_travel_times, never one trip at a time", () => {
    const text = buildP2AgentInstructions();
    expect(text).toMatch(/first work out every trip you need — candidate checks, and the incoming and outgoing trips of any insertion — then request them all through get_poc_travel_times in one call/);
    expect(text).toMatch(/Do not look up trips one at a time/);
    // The single-trip tool is not offered to the agent at all.
    expect(text).not.toMatch(/get_poc_travel_time\b/);
    const tools = P2_AGENT_TOOLS.map((t) => t.name);
    expect(tools).toContain("get_poc_travel_times");
    expect(tools).not.toContain("get_poc_travel_time");
  });
});
