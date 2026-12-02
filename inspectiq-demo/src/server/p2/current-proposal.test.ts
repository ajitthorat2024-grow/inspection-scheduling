/** @jest-environment node */
import { buildInterventionQueue, INTERVENTION_STATUS } from "@/features/p2/interventions";
import { buildDayCalendar } from "@/features/p2/calendar";
import { getExistingProposal } from "@/server/p2/absence-recovery";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2Repository } from "@/server/p2/repository-core";
import { loadProposalStatusContext } from "@/server/p2/schedule-export";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import { loadP2ViewContext } from "@/server/p2/view-context";
import type { P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

/**
 * The "current proposal" the screens open on: the newest finalised proposal
 * the supervisor has not rejected. A pending absence recovery is current (and
 * shown as proposed) until decided; rejecting it falls back to the approved
 * schedule; approving it makes it the approved schedule.
 */

const WED = "2026-09-23";

const booking = (no: string, inspectorId: string, start: string, end: string, date = WED): P2ProposedAssignment => ({
  inspectionNo: no,
  result: date === WED ? "assigned" : "rescheduled_next_available",
  originalDate: WED,
  proposedDate: date,
  proposedInspectorId: inspectorId,
  startTime: start,
  endTime: end,
  travelMinutesBefore: 20,
  requiredDiscipline: "D",
  reasonCode: date === WED ? "IN_DISTRICT_ASSIGNMENT" : "NEXT_AVAILABLE_BUSINESS_DAY",
  sourceRefs: [`INSP:${no}`],
  comparisonWithCurrentAssignment: "same",
  changeFromPreviousProposal: null,
  changeNote: date === WED ? null : "moved",
  unassignedEvidence: null,
});

function run(runId: string, createdAt: string, assignments: P2ProposedAssignment[], mode: P2ScheduleRun["mode"] = "initial"): P2ScheduleRun {
  return {
    runId,
    scheduleDate: WED,
    createdAt,
    updatedAt: createdAt,
    state: "completed",
    errorMessage: null,
    mode,
    revisionScope: mode === "absence_revision" ? { kind: "absence", baselineRunId: "run-base", baselineApprovedAt: "t", absentInspectorIds: ["THORNDM"], affectedInspectionNos: ["705060"] } : null,
    previousRunId: mode === "absence_revision" ? "run-base" : null,
    assumptions: P2_POC_ASSUMPTIONS,
    absenceEntries: [],
    totalInspections: 2,
    batches: [],
    draftAssignments: assignments,
    draftUnresolvedItems: [],
    proposal: {
      runId,
      scheduleDate: WED,
      status: "proposed",
      assumptionsUsed: [],
      absenceInputs: [],
      assignments,
      inspectorSummary: [],
      unresolvedItems: [],
      comparisonSummary: { sameInspector: 2, changedInspector: 0, newlyAssigned: 0, unassigned: 0, notComparable: 0 },
    },
    agent: { name: null, version: null, model: null, conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
    log: [],
  };
}

const base = run("run-base", "2026-09-28T10:00:00.000Z", [booking("705060", "THORNDM", "08:16", "08:31"), booking("700001", "OTHERAB", "09:00", "09:15")]);
// Doug is absent: the recovery moves 705060 to Thursday at the same time.
const recovery = run("run-rec", "2026-09-28T11:00:00.000Z", [booking("705060", "THORNDM", "08:16", "08:31", "2026-09-24"), booking("700001", "OTHERAB", "09:00", "09:15")], "absence_revision");

function repo() {
  return new P2Repository(
    createMemoryCollectionStore({
      p2_source_manifest: { workbookFileName: "w", workbookSha256: "x", importedAt: "t", sheets: [], scheduleDates: [{ date: WED, inspectionCount: 2 }], dataChecks: [] },
      p2_inspections: [],
      p2_inspector_disciplines: [],
      p2_inspector_districts: [],
      p2_schedule_proposals: [base, recovery],
      p2_supervisor_decisions: [{ id: "d0", runId: "run-base", decision: "approved", note: null, decidedAt: "2026-09-28T10:30:00.000Z", kind: "supervisor" }],
    }),
  );
}


/**
 * Approval now requires every Intervention Required item to have a supervisor
 * action. These fixtures test approval itself, so each open item is resolved
 * first with "Correct source information", which leaves the agent's decisions
 * (and so every calendar block and export row) exactly as saved.
 */
async function resolveInterventions(repository: P2Repository, runId: string) {
  const run = (await repository.getRun(runId))!;
  for (const item of buildInterventionQueue(await repository.interventionFacts(run)).filter((i) => i.status === INTERVENTION_STATUS.open)) {
    await repository.saveSupervisorIntervention({ runId, inspectionNo: item.inspectionNo, action: "correct_source", reason: "Test fixture: reviewed before approval.", actedAt: "2026-09-28T10:00:00.000Z", supervisor: "POC supervisor (test)" });
  }
}

async function calendarKinds(repository: P2Repository) {
  const ctx = await loadP2ViewContext(repository, { date: WED });
  const approval = await loadProposalStatusContext(repository, ctx.run!);
  const thu = buildDayCalendar({ run: ctx.run!, day: "2026-09-24", selectedInspectionNo: null, lookup: ctx.lookup, ...approval });
  return { runId: ctx.run!.runId, decision: ctx.decisions[0]?.decision, thursday: thu.rows.flatMap((r) => r.blocks.filter((b) => b.kind !== "travel").map((b) => `${b.inspectionNo}:${b.kind}`)) };
}

describe("current proposal", () => {
  it("7. a finished, undecided absence recovery is current: the calendar opens on it and shows its changes as proposed slots", async () => {
    const repository = repo();
    expect((await repository.getCurrentProposalRun(WED))?.runId).toBe("run-rec");
    expect(await calendarKinds(repository)).toEqual({ runId: "run-rec", decision: undefined, thursday: ["705060:proposed"] });
    expect(await getExistingProposal(repository, WED)).toMatchObject({ runId: "run-rec", approved: false });
  });

  it("8. after Reject, the rejected proposal is no longer current: screens fall back to the approved schedule and nothing awaits approval", async () => {
    const repository = repo();
    await repository.saveSupervisorDecision({ runId: "run-rec", decision: "rejected", note: null });
    expect((await repository.getCurrentProposalRun(WED))?.runId).toBe("run-base");
    expect(await calendarKinds(repository)).toEqual({ runId: "run-base", decision: "approved", thursday: [] });
    expect(await getExistingProposal(repository, WED)).toMatchObject({ runId: "run-base", approved: true });
    // History still lists it, with its rejection.
    expect((await repository.listDecisions("run-rec"))[0].decision).toBe("rejected");
  });

  it("8. after Approve, the recovery is the approved schedule and its slots are scheduled, not pending", async () => {
    const repository = repo();
    await resolveInterventions(repository, "run-rec");
    await repository.saveSupervisorDecision({ runId: "run-rec", decision: "approved", note: null });
    expect(await calendarKinds(repository)).toEqual({ runId: "run-rec", decision: "approved", thursday: ["705060:scheduled"] });
    expect(await getExistingProposal(repository, WED)).toMatchObject({ runId: "run-rec", approved: true });
  });
});
