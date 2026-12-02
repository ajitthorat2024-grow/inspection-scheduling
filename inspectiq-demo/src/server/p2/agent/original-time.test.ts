/** @jest-environment node */
import { buildP2AgentInstructions, scopedRevisionTurnMessage } from "@/server/p2/agent/instructions";
import { createP2ScheduleRun } from "@/server/p2/agent/scheduling-agent";
import { PRE_SIMULATION_ASSUMPTIONS } from "@/server/p2/agent/test-assumptions";
import { executeP2Tool, type P2ToolContext } from "@/server/p2/agent/tools";
import { findChangedOriginalTimes, TIME_EXCEPTION_PREFIX } from "@/server/p2/agent/validate-proposal";
import { P2Repository } from "@/server/p2/repository-core";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import type { P2Inspection, P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

/**
 * Rule 16: a revision's move to the next business day keeps the inspection's
 * original appointment time (e.g. Doug Thornhill's 705060, 08:16–08:31).
 * Code only reports a changed time; the agent decides.
 */

const WED = "2026-09-23";
const THU = "2026-09-24";
const DISC = "Res New Townhome - Building";

const move = (start: string, end: string, changeNote = "Doug absent Wed; same time Thu.") => ({
  inspectionNo: "705060",
  result: "rescheduled_next_available" as const,
  proposedDate: THU,
  startTime: start,
  endTime: end,
  changeNote,
});
const original = (no: string) => (no === "705060" ? { start: "08:16", end: "08:31" } : null);
const notAmbiguous = () => false;

describe("original appointment time guardrail (reports only)", () => {
  it("1–2. 705060 at 08:16–08:31 on Wed may move to Thu at 08:16–08:31 (same time and duration)", () => {
    expect(findChangedOriginalTimes([move("08:16", "08:31")], new Set(["705060"]), original, notAmbiguous)).toEqual([]);
  });

  it("rejects a move to a different time on the new day, naming the original time", () => {
    const errors = findChangedOriginalTimes([move("12:16", "12:31")], new Set(["705060"]), original, notAmbiguous);
    expect(errors).toEqual([
      `705060: moved to ${THU} at 12:16-12:31, but its original appointment is 08:16-08:31. Keep 08:16-08:31 on the new business day (rule 14). If that time is genuinely unsafe there, return needs_clarification, or explain the exception in changeNote as "TIME EXCEPTION: original 08:16-08:31 conflicts with <InspectionNo or reason>".`,
    ]);
    // A changed duration is a changed appointment too.
    expect(findChangedOriginalTimes([move("08:16", "08:46")], new Set(["705060"]), original, notAmbiguous)).toHaveLength(1);
  });

  it("3. a conflicting preserved time needs an explained exception (or needs_clarification), never a silent new time", () => {
    const explained = move("09:30", "09:45", `${TIME_EXCEPTION_PREFIX} original 08:16-08:31 conflicts with 705077 fixed at 08:15 on Thu`);
    expect(findChangedOriginalTimes([explained], new Set(["705060"]), original, notAmbiguous)).toEqual([]);
    // "Exception" without the original time is not an explanation.
    expect(findChangedOriginalTimes([move("09:30", "09:45", `${TIME_EXCEPTION_PREFIX} busy`)], new Set(["705060"]), original, notAmbiguous)).toHaveLength(1);
    // needs_clarification is always acceptable.
    const clarify = { inspectionNo: "705060", result: "needs_clarification" as const, proposedDate: null, startTime: null, endTime: null, changeNote: null };
    expect(findChangedOriginalTimes([clarify], new Set(["705060"]), original, notAmbiguous)).toEqual([]);
  });

  it("4. never lets an inspection with an ambiguous source time be given a time on a later day", () => {
    const errors = findChangedOriginalTimes([{ ...move("08:30", "08:45"), inspectionNo: "AMB" }], new Set(["AMB"]), () => null, (no) => no === "AMB");
    expect(errors[0]).toMatch(/AMB: its source start time is ambiguous, so it must stay needs_clarification \(rule 13\)\. Never give it an invented time\./);
  });

  it("does not constrain a move with no original appointment (e.g. first scheduled in this run)", () => {
    expect(findChangedOriginalTimes([move("12:16", "12:31")], new Set(["705060"]), () => null, notAmbiguous)).toEqual([]);
  });

  it("is written into the agent's instructions (rule 16)", () => {
    const text = buildP2AgentInstructions();
    expect(text).toMatch(/16\. Keep the original appointment time when moving to a later day\./);
    expect(text).toMatch(/e\.g\. 705060 at 08:16–08:31 on Wed moves to Thu at 08:16–08:31, not to a later open slot/);
    expect(text).toMatch(/keep their original order and times/);
    expect(text).toMatch(/never pick another time silently: return needs_clarification/);
    expect(text).toMatch(/never invent a time for it/);
  });
});

// ── Through a real save in a review of the approved proposal (no model) ──────

function inspection(no: string, o: Partial<P2Inspection> = {}): P2Inspection {
  return {
    id: no,
    sourceRef: { sheet: "Inspections Due", row: 2 },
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
    currentInspectorName: "Doug Thornhill",
    siteAddress: null,
    siteCity: null,
    siteState: null,
    siteZip: null,
    parcelNumber: "2769429",
    inspectionDistrict: "113",
    normalisationNotes: [],
    ...o,
  };
}

const baselineDecision: P2ProposedAssignment = {
  inspectionNo: "705060",
  result: "assigned",
  originalDate: WED,
  proposedDate: WED,
  proposedInspectorId: "THORNDM",
  startTime: "08:16",
  endTime: "08:31",
  travelMinutesBefore: 16,
  requiredDiscipline: DISC,
  reasonCode: "IN_DISTRICT_ASSIGNMENT",
  sourceRefs: ["INSP:705060"],
  comparisonWithCurrentAssignment: "same",
  changeFromPreviousProposal: null,
  changeNote: null,
  unassignedEvidence: null,
};

function repo() {
  const base: P2ScheduleRun = {
    runId: "run-base",
    scheduleDate: WED,
    createdAt: "2026-09-28T08:00:00.000Z",
    updatedAt: "t",
    state: "completed",
    errorMessage: null,
    mode: "initial",
    previousRunId: null,
    assumptions: PRE_SIMULATION_ASSUMPTIONS,
    absenceEntries: [],
    totalInspections: 1,
    batches: [],
    draftAssignments: [baselineDecision],
    draftUnresolvedItems: [],
    proposal: {
      runId: "run-base",
      scheduleDate: WED,
      status: "proposed",
      assumptionsUsed: ["POC"],
      absenceInputs: [],
      assignments: [baselineDecision],
      inspectorSummary: [],
      unresolvedItems: [],
      comparisonSummary: { sameInspector: 1, changedInspector: 0, newlyAssigned: 0, unassigned: 0, notComparable: 0 },
    },
    agent: { name: null, version: null, model: "gpt-5", conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
    log: [],
  };
  return new P2Repository(
    createMemoryCollectionStore({
      p2_source_manifest: { workbookFileName: "w.xlsx", workbookSha256: "x", importedAt: "t", sheets: [], scheduleDates: [{ date: WED, inspectionCount: 1 }], dataChecks: [] },
      p2_assignment_logic_reference: { available: true, fileName: "logic.js", content: "// ref", sha256: "y", importedAt: "t" },
      p2_poc_assumptions: PRE_SIMULATION_ASSUMPTIONS,
      p2_inspections: [inspection("705060")],
      p2_inspector_disciplines: [{ inspectorId: "THORNDM", inspectorName: "Doug Thornhill", discipline: DISC, sourceRef: { sheet: "Inspector-Discipline", row: 2 } }],
      p2_inspector_districts: [{ inspectorId: "THORNDM", inspectorName: "Doug Thornhill", district: "113", sourceRef: { sheet: "Inspector-District", row: 2 } }],
      p2_inspector_availability: [],
      p2_schedule_proposals: [base],
      p2_supervisor_decisions: [],
    }),
  );
}

beforeAll(() => {
  process.env.AZURE_AI_PROJECT_ENDPOINT = "https://res.services.ai.azure.com/api/projects/p";
  process.env.AZURE_AI_MODEL_DEPLOYMENT_NAME = "test-deployment";
  delete process.env.P2_AGENT_RUNTIME;
});

describe("saving a review's next-business-day move", () => {
  it("keeps 705060 at 08:16–08:31 on the next business day, and rejects the 12:16 slot the agent picked before", async () => {
    const repository = repo();
    const run = await createP2ScheduleRun(repository, WED, { mode: "targeted_review", baselineRunId: "run-base", inspectionNos: ["705060"] });
    const ctx: P2ToolContext = { repository, runId: run.runId, scheduleDate: WED };
    const save = async (start: string, end: string) =>
      JSON.parse(
        (
          await executeP2Tool(
            "save_schedule_proposal_batch",
            JSON.stringify({
              runId: run.runId,
              unresolvedItems: [],
              assignments: [
                {
                  ...baselineDecision,
                  result: "rescheduled_next_available",
                  proposedDate: THU,
                  startTime: start,
                  endTime: end,
                  reasonCode: "NEXT_AVAILABLE_BUSINESS_DAY",
                  changeNote: "Doug has no alternate inspector; same time on Thu.",
                  changeFromPreviousProposal: "Moved to Thu, same time.",
                  unassignedEvidence: { qualifiedInspectorsConsidered: ["THORNDM"], availableWindowsChecked: ["THORNDM Wed: absent"] },
                },
              ],
            }),
            ctx,
          )
        ).output,
      );
    const wrong = await save("12:16", "12:31");
    expect(wrong.saved).toBe(false);
    expect(wrong.errors[0]).toMatch(/original appointment is 08:16-08:31/);
    const right = await save("08:16", "08:31");
    expect(right.saved).toBe(true);
    const saved = (await repository.getRun(run.runId))!.draftAssignments.find((a) => a.inspectionNo === "705060")!;
    expect([saved.proposedDate, saved.startTime, saved.endTime]).toEqual([THU, "08:16", "08:31"]);
  });
});

describe("absence recovery with no replacement inspector (e.g. Doug Thornhill's only-discipline work)", () => {
  it("moves the work to the next business day at its original time instead of stopping at needs_clarification", () => {
    const text = buildP2AgentInstructions();
    expect(text).toMatch(/7\. No replacement on the original day is not a reason to stop\./);
    expect(text).toMatch(/follow the absence recovery order \(rule 20\): when no qualified same-district inspector can take an inspection safely on the original date, move it \(result "rescheduled_next_available"\) to the earliest business day in the scheduling window with a safe option — the original inspector first if they are not absent that day — at its original appointment time and duration where safe/);
    expect(text).toMatch(/Return needs_clarification only when the source data genuinely cannot support a decision/);
    // The old instruction that sent every no-replacement case to needs_clarification is gone.
    expect(text).not.toMatch(/If no safe replacement exists, return needs_clarification \(absence revision\)/);
  });

  it("describes what was actually done, never 'Reassigned' when nothing was reassigned", () => {
    expect(buildP2AgentInstructions()).toMatch(/never write "Reassigned" unless you gave it to another inspector/);
  });

  it("spells out the order in the absence-recovery task message", () => {
    const text = scopedRevisionTurnMessage({ runId: "r", scheduleDate: WED, kind: "absence", absentInspectorIds: ["THORNDM"], affectedCount: 12, remainingCount: 12 });
    expect(text).toMatch(/follow the absence recovery order \(rule 20\) and take the first safe option: another qualified same-district inspector on the original date \(original time, then another safe time\); then, day by day through the window, the original inspector if not absent that day, then another qualified same-district inspector/);
    expect(text).toMatch(/check absences for each exact date; if no safe option exists in the window, leave it unassigned with evidence and no speculative suggestion/);
  });

  it("rule 20 gives the client's absence-recovery order (TC-31 / TC-32)", () => {
    const text = buildP2AgentInstructions();
    expect(text).toMatch(/\(1\) another qualified same-district inspector \(B\) on the same day at the original requested time;\s+\(2\) B on the same day at another safe time;\s+\(3\) the original inspector A on the next business day at the original time — only if A is not absent that day;\s+\(4\) A on that next business day at another safe time — only if A is not absent that day;\s+\(5\) B on that next business day at the original time;\s+\(6\) B on that next business day at another safe time;\s+\(7\) repeat \(3\)-\(6\) for each following business day of the scheduling window \(five business days\);\s+\(8\) if no safe option exists in the window, return "unassigned"/);
    expect(text).toMatch(/Do not make a speculative suggestion: no tentative inspector, date or time\./);
    expect(text).toMatch(/never on a date they are absent — check every candidate against the absence list for that exact date/);
  });
});
