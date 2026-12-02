/** @jest-environment node */
import {
  buildExplanationPrompt,
  decisionVersion,
  findSavedExplanation,
  getOrCreateExplanation,
  type ExplanationModel,
} from "@/server/p2/explanations/explanation-service";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2Repository } from "@/server/p2/repository-core";
import type { P2CollectionName, P2Collections } from "@/server/p2/store/collections";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import type { P2Inspection, P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

const DATE = "2026-09-25";

const decision: P2ProposedAssignment = {
  inspectionNo: "705110",
  result: "assigned",
  proposedInspectorId: "MCCANPJ",
  startTime: "14:00",
  endTime: "14:15",
  travelMinutesBefore: 0,
  requiredDiscipline: "Res Reno <40K - Mechanical",
  reasonCode: "QUALIFIED_FREE_WINDOW",
  sourceRefs: ["INSP:705110", "DISC:MCCANPJ", "DISTRICT:219"],
  comparisonWithCurrentAssignment: "changed",
  changeFromPreviousProposal: null,
};

function inspection(no: string): P2Inspection {
  return {
    id: no,
    sourceRef: { sheet: "Inspections Due", row: 7 },
    servProvCode: null,
    recordId: `REC-${no}`,
    recordType: null,
    recordTypeAlias: null,
    inspectionTeam: "Ren/Add/Garages 0 -40K Inspection Team",
    inspectionNo: no,
    inspectionType: "FN - Final (LRI)",
    scheduleDate: DATE,
    scheduleDateRaw: null,
    scheduledStartTime: null,
    scheduledStartTimeRaw: null,
    currentInspectorName: null,
    siteAddress: null,
    siteCity: null,
    siteState: null,
    siteZip: null,
    parcelNumber: null,
    inspectionDistrict: "219",
    normalisationNotes: [],
  };
}

function run(assignments: P2ProposedAssignment[]): P2ScheduleRun {
  return {
    runId: "run-1",
    scheduleDate: DATE,
    createdAt: "2026-09-25T08:00:00.000Z",
    updatedAt: "2026-09-25T08:10:00.000Z",
    state: "completed",
    errorMessage: null,
    previousRunId: null,
    assumptions: P2_POC_ASSUMPTIONS,
    absenceEntries: [],
    totalInspections: assignments.length,
    batches: [],
    draftAssignments: assignments,
    draftUnresolvedItems: [],
    proposal: {
      runId: "run-1",
      scheduleDate: DATE,
      status: "proposed",
      assumptionsUsed: ["Shift"],
      absenceInputs: [],
      assignments,
      inspectorSummary: [],
      unresolvedItems: [],
      comparisonSummary: { sameInspector: 0, changedInspector: assignments.length, newlyAssigned: 0, unassigned: 0, notComparable: 0 },
    },
    agent: { name: null, version: null, model: null, conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
    log: [],
  };
}

function setup(assignments: P2ProposedAssignment[] = [decision]) {
  const store = createMemoryCollectionStore({
    p2_inspections: [inspection("705110"), inspection("705111")],
    p2_inspector_disciplines: [
      { inspectorId: "MCCANPJ", inspectorName: "Pete McCann", discipline: "Res Reno <40K - Mechanical", sourceRef: { sheet: "Inspector-Discipline", row: 2 } },
      { inspectorId: "OTHER", inspectorName: "Unrelated Inspector", discipline: "Commercial - Building", sourceRef: { sheet: "Inspector-Discipline", row: 3 } },
    ],
    p2_inspector_districts: [{ inspectorId: "MCCANPJ", inspectorName: "Pete McCann", district: "219", sourceRef: { sheet: "Inspector-District", row: 2 } }],
    p2_schedule_proposals: [run(assignments)],
    p2_supervisor_decisions: [],
    p2_inspector_availability: [],
    p2_poc_scope: [],
  });
  const repository = new P2Repository(store);
  const snapshot = async (names: P2CollectionName[]) =>
    JSON.stringify(await Promise.all(names.map((n) => store.read(n as keyof P2Collections))));
  return { repository, snapshot };
}

function fakeModel(text = "McCann holds the discipline and was free 14:00-14:30.") {
  const calls: { instructions: string; prompt: string }[] = [];
  const model: ExplanationModel = {
    label: "p2-explanation-agent on test",
    async explain(input) {
      calls.push(input);
      await new Promise((r) => setTimeout(r, 5));
      return { text, inputTokens: 100, outputTokens: 40 };
    },
  };
  return { model, calls };
}

describe("Explanation Agent", () => {
  it("explains on request and returns the saved explanation afterwards without another model call", async () => {
    const { repository } = setup();
    const { model, calls } = fakeModel();
    const first = await getOrCreateExplanation(repository, model, { runId: "run-1", inspectionNo: "705110" });
    expect(first.cached).toBe(false);
    expect(first.explanation).toMatchObject({ runId: "run-1", inspectionNo: "705110", decisionVersion: decisionVersion(decision), model: model.label });
    const second = await getOrCreateExplanation(repository, model, { runId: "run-1", inspectionNo: "705110" });
    expect(second).toEqual({ explanation: first.explanation, cached: true });
    expect(await findSavedExplanation(repository, { runId: "run-1", inspectionNo: "705110" })).toEqual(first.explanation);
    expect(calls).toHaveLength(1);
  });

  it("makes one model call for concurrent requests about the same decision", async () => {
    const { repository } = setup();
    const { model, calls } = fakeModel();
    const results = await Promise.all([1, 2, 3].map(() => getOrCreateExplanation(repository, model, { runId: "run-1", inspectionNo: "705110" })));
    expect(calls).toHaveLength(1);
    expect(new Set(results.map((r) => r.explanation.id)).size).toBe(1);
  });

  it("gives a changed decision a new version, so a stale explanation is never shown for it", async () => {
    const { repository } = setup();
    const { model, calls } = fakeModel();
    await getOrCreateExplanation(repository, model, { runId: "run-1", inspectionNo: "705110" });
    await repository.updateRun("run-1", (r) => {
      const changed = [{ ...decision, startTime: "14:15", endTime: "14:30" }];
      return { ...r, draftAssignments: changed, proposal: { ...r.proposal!, assignments: changed } };
    });
    expect(await findSavedExplanation(repository, { runId: "run-1", inspectionNo: "705110" })).toBeNull();
    await getOrCreateExplanation(repository, model, { runId: "run-1", inspectionNo: "705110" });
    expect(calls).toHaveLength(2);
  });

  it("cannot change schedules, approvals, absences, or scope — it writes only its explanation", async () => {
    const { repository, snapshot } = setup();
    const guarded: P2CollectionName[] = ["p2_schedule_proposals", "p2_supervisor_decisions", "p2_inspector_availability", "p2_poc_scope", "p2_inspections"];
    const before = await snapshot(guarded);
    await getOrCreateExplanation(repository, fakeModel().model, { runId: "run-1", inspectionNo: "705110" });
    expect(await snapshot(guarded)).toBe(before);
  });

  it("gives the model the saved decision and only the source rows its own IDs name", async () => {
    const { repository } = setup();
    const prompt = JSON.parse(await buildExplanationPrompt(repository, (await repository.getRun("run-1"))!, decision));
    expect(prompt.savedDecision).toEqual(decision);
    expect(prompt.inspectionSourceRow.inspectionNo).toBe("705110");
    expect(prompt.inspectors.map((i: { inspectorId: string }) => i.inspectorId)).toEqual(["MCCANPJ"]);
    expect(prompt.inspectors[0]).toMatchObject({ coversInspectionDistrict: true, savedSchedule: [{ inspectionNo: "705110", startTime: "14:00" }] });
    expect(JSON.stringify(prompt)).not.toMatch(/Unrelated Inspector|705111/);
  });

  it("refuses an inspection the run has no decision for", async () => {
    const { repository } = setup();
    await expect(getOrCreateExplanation(repository, fakeModel().model, { runId: "run-1", inspectionNo: "999" })).rejects.toThrow(/no saved decision/);
  });
});
