/** @jest-environment node */
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  approvalBlockSummary,
  buildInterventionQueue,
  inheritedApprovedNos,
  INTERVENTION_GROUPS,
  INTERVENTION_STATUS,
  openInterventionCount,
} from "@/features/p2/interventions";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2Repository } from "@/server/p2/repository-core";
import { INTERVENTION_PAGE_ENABLED } from "@/features/p2/interventions";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import type { P2CollectionName } from "@/server/p2/store/collections";
import type { P2Inspection, P2ProposedAssignment, P2ScheduleRun, P2SupervisorIntervention } from "@/types/p2";

/**
 * Absence recovery over an approved schedule: unchanged, valid carried-forward
 * decisions are "Inherited approved" and need no new approval; the recovery's
 * own changes, inherited validation alerts and inherited unresolved items
 * without a supervisor disposition stay active. Local only — no model call.
 */

const DAY = "2026-09-30";
const THU = "2026-10-01";
const TOWN = "Res New Townhome - Electrical";

const inspection = (no: string, o: Partial<P2Inspection> = {}): P2Inspection => ({
  id: no, sourceRef: { sheet: "Inspections Due", row: 2 }, servProvCode: "MECKLENBURG", recordId: `RES-${no}`, recordType: "Building/Residential/Electrical/NA",
  recordTypeAlias: "Res", inspectionTeam: "SFR- New - Townhome Inspection Team", inspectionNo: no, inspectionType: "RF - Rough Inspection", scheduleDate: DAY,
  scheduleDateRaw: null, scheduledStartTime: null, scheduledStartTimeRaw: null, currentInspectorName: null, siteAddress: null, siteCity: null, siteState: null,
  siteZip: null, parcelNumber: `P${no}`, inspectionDistrict: "29", normalisationNotes: [], ...o,
});
const decision = (no: string, o: Partial<P2ProposedAssignment>): P2ProposedAssignment => ({
  inspectionNo: no, result: "assigned", originalDate: DAY, proposedDate: DAY, proposedInspectorId: null, startTime: null, endTime: null, travelMinutesBefore: 0,
  requiredDiscipline: TOWN, reasonCode: "IN_DISTRICT_ASSIGNMENT", sourceRefs: [`INSP:${no}`], comparisonWithCurrentAssignment: "not_comparable",
  changeFromPreviousProposal: null, changeNote: null, unassignedEvidence: null, ...o,
});
const booked = (no: string, id: string, start: string, end: string, o: Partial<P2ProposedAssignment> = {}) =>
  decision(no, { proposedInspectorId: id, startTime: start, endTime: end, travelMinutesBefore: 12, travelType: "simulated", ...o });
const evidence = { qualifiedInspectorsConsidered: ["SKOTWAL", "THORNDM"], availableWindowsChecked: ["Both full on 2026-09-30."] };

const BASE: P2ProposedAssignment[] = [
  booked("700300", "SKOTWAL", "11:00", "11:15"),
  booked("700100", "SKOTWAL", "10:00", "10:15", { result: "rescheduled_next_available", proposedDate: THU, reasonCode: "NEXT_AVAILABLE_BUSINESS_DAY", changeNote: "Thu 10:00.", unassignedEvidence: evidence }),
  booked("716149", "THORNDM", "08:25", "08:40"),
  booked("568205", "BURROVL", "09:09", "09:24"),
  decision("624255", { result: "needs_clarification", proposedDate: null, requiredDiscipline: "unresolved", reasonCode: "NEEDS_SOURCE_CLARIFICATION" }),
  decision("716888", { result: "unassigned", proposedDate: null, reasonCode: "UNASSIGNED_NO_SAFE_WINDOW", unassignedEvidence: evidence }),
];
// The recovery (THORNDM absent Wed) re-decided only 716149: moved to Thursday at the same time. Everything else carried forward unchanged.
const RECOVERY = BASE.map((a) =>
  a.inspectionNo === "716149"
    ? { ...a, result: "rescheduled_next_available" as const, proposedDate: THU, reasonCode: "NEXT_AVAILABLE_BUSINESS_DAY" as const, changeNote: "Moved to Thu 01 Oct at the same time (Step 3).", changeFromPreviousProposal: "THORNDM absent Wed only.", unassignedEvidence: evidence }
    : a,
);

function run(runId: string, assignments: P2ProposedAssignment[], recovery: boolean): P2ScheduleRun {
  return {
    runId, scheduleDate: DAY, createdAt: recovery ? "2026-09-30T08:13:20.000Z" : "2026-09-29T18:15:30.000Z", updatedAt: "t", state: "completed", errorMessage: null,
    mode: recovery ? "absence_revision" : "initial",
    revisionScope: recovery ? { kind: "absence", baselineRunId: "run-base", baselineApprovedAt: "2026-09-29T21:22:35.872Z", absentInspectorIds: ["THORNDM"], affectedInspectionNos: ["716149"] } : null,
    previousRunId: recovery ? "run-base" : null, assumptions: P2_POC_ASSUMPTIONS, absenceEntries: [], totalInspections: assignments.length, batches: [],
    draftAssignments: assignments, draftUnresolvedItems: [],
    proposal: {
      runId, scheduleDate: DAY, status: "needs_clarification", assumptionsUsed: [], absenceInputs: [], assignments, inspectorSummary: [],
      unresolvedItems: [{ inspectionNo: "624255", issue: "Missing team.", requiredClientInput: "Correct the record." }, { inspectionNo: "716888", issue: "No safe slot.", requiredClientInput: "Decide." }],
      comparisonSummary: { sameInspector: 0, changedInspector: 0, newlyAssigned: 4, unassigned: 2, notComparable: 0 },
    },
    agent: { name: null, version: null, model: null, conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
    log: [],
  };
}

// A supervisor disposition recorded on the baseline before it was approved: keep 716888 unassigned.
const KEEP_716888: P2SupervisorIntervention = {
  id: "keep-716888", runId: "run-base", inspectionNo: "716888", action: "keep_unassigned", reason: "No district cover; keep unassigned.", actedAt: "2026-09-29T21:00:00.000Z",
  recordedAt: "2026-09-29T21:00:00.000Z", supervisor: "POC supervisor (test)", inspectorId: null, proposedDate: null, startTime: null, endTime: null,
  exception: false, exceptionReason: null, exceptionWarnings: [], originalDecision: BASE[5],
};

function repo(options: { keep716888?: boolean } = {}) {
  // The approval block is exercised explicitly (it is off by default while the Intervention Required page is hidden).
  return new P2Repository(
    createMemoryCollectionStore({
      p2_source_manifest: { workbookFileName: "w", workbookSha256: "x", importedAt: "t", sheets: [], scheduleDates: [{ date: DAY, inspectionCount: BASE.length }], dataChecks: [] },
      p2_inspections: [inspection("700300"), inspection("700100"), inspection("716149"), inspection("568205"), inspection("624255", { inspectionTeam: null }), inspection("716888", { inspectionDistrict: "187" })],
      p2_inspector_disciplines: ["BURROVL", "SKOTWAL", "THORNDM"].map((id, i) => ({ inspectorId: id, inspectorName: id, discipline: TOWN, sourceRef: { sheet: "Inspector-Discipline" as const, row: 5 + i } })),
      p2_inspector_districts: [
        { inspectorId: "BURROVL", inspectorName: "BURROVL", district: "79", sourceRef: { sheet: "Inspector-District", row: 5 } },
        { inspectorId: "SKOTWAL", inspectorName: "SKOTWAL", district: "29", sourceRef: { sheet: "Inspector-District", row: 6 } },
        { inspectorId: "THORNDM", inspectorName: "THORNDM", district: "29", sourceRef: { sheet: "Inspector-District", row: 7 } },
      ],
      p2_schedule_proposals: [run("run-base", BASE, false), run("run-rec", RECOVERY, true)],
      // The baseline was approved by the supervisor; the recovery is pending.
      p2_supervisor_decisions: [{ id: "d-base", runId: "run-base", decision: "approved", note: null, decidedAt: "2026-09-29T21:22:35.872Z", kind: "supervisor" }],
      p2_supervisor_interventions: options.keep716888 ? [KEEP_716888] : [],
      p2_inspector_availability: [],
    }),
    { interventionApprovalGate: true },
  );
}

const queueOf = async (r: P2Repository) => buildInterventionQueue(await r.interventionFacts((await r.getRun("run-rec"))!));
const item = async (r: P2Repository, no: string) => (await queueOf(r)).find((i) => i.inspectionNo === no);
const base = { runId: "run-rec", actedAt: "2026-09-30T09:00:00.000Z", supervisor: "POC supervisor (test)" };

describe("absence recovery over an approved schedule", () => {
  it("1. an unchanged valid decision from the approved baseline is inherited approved and does not block approval", async () => {
    const r = repo();
    const facts = await r.interventionFacts((await r.getRun("run-rec"))!);
    expect([...inheritedApprovedNos(facts)].sort()).toEqual(["700100", "700300"]);
    // 700300 is not an intervention item at all.
    expect((await queueOf(r)).map((i) => i.inspectionNo)).not.toContain("700300");
    // A changed travel value would no longer be inherited.
    const changedTravel = { ...facts, run: { ...facts.run, proposal: { ...facts.run.proposal!, assignments: RECOVERY.map((a) => (a.inspectionNo === "700300" ? { ...a, travelMinutesBefore: 20 } : a)) } } };
    expect(inheritedApprovedNos(changedTravel).has("700300")).toBe(false);
  });

  it("2. an unchanged approved future-day move does not block recovery approval", async () => {
    expect(await item(repo(), "700100")).toMatchObject({ group: INTERVENTION_GROUPS.inheritedApproved, status: INTERVENTION_STATUS.inherited });
  });

  it("3. the changed recovery decision (716149) is active and requires action", async () => {
    expect(await item(repo(), "716149")).toMatchObject({ group: INTERVENTION_GROUPS.changed, status: INTERVENTION_STATUS.open, category: "Capacity / future-day review" });
  });

  it("4. an inherited invalid district assignment (BURROVL, district 29) stays active and blocks approval", async () => {
    expect(await item(repo(), "568205")).toMatchObject({ group: INTERVENTION_GROUPS.inheritedIssue, status: INTERVENTION_STATUS.open, validationAlert: true, issue: "Invalid assignment — inspector does not cover District 29" });
  });

  it("5. an inherited needs_clarification item with no supervisor disposition stays active", async () => {
    const r = repo();
    expect(await item(r, "624255")).toMatchObject({ group: INTERVENTION_GROUPS.inheritedIssue, status: INTERVENTION_STATUS.open });
    expect(approvalBlockSummary(await queueOf(r))).toEqual({
      count: 4,
      message: "Approval blocked: 1 recovery change, 1 inherited validation issue and 2 inherited unresolved items require supervisor action.",
    });
    await expect(r.saveSupervisorDecision({ runId: "run-rec", decision: "approved", note: null })).rejects.toThrow("Approval blocked: 1 recovery change, 1 inherited validation issue and 2 inherited unresolved items require supervisor action.");
  });

  it("6. an inherited unassigned item with an explicit 'Keep unassigned' disposition does not block approval", async () => {
    const r = repo({ keep716888: true });
    expect(await item(r, "716888")).toMatchObject({ group: INTERVENTION_GROUPS.inheritedIssue, status: INTERVENTION_STATUS.pending, lastAction: expect.objectContaining({ action: "keep_unassigned", runId: "run-base" }) });
    expect(approvalBlockSummary(await queueOf(r))?.message).toBe("Approval blocked: 1 recovery change, 1 inherited validation issue and 1 inherited unresolved item require supervisor action.");
    // Resolving the three active items then allows approval; the inherited approved decisions never needed an action.
    await r.saveSupervisorIntervention({ ...base, inspectionNo: "716149", action: "confirm_future_day", reason: "Thursday same time is fine." });
    await r.saveSupervisorIntervention({ ...base, inspectionNo: "568205", action: "assign_manually", reason: "SKOTWAL covers district 29.", inspectorId: "SKOTWAL", proposedDate: DAY, startTime: "13:00", endTime: "13:15" });
    await r.saveSupervisorIntervention({ ...base, inspectionNo: "624255", action: "correct_source", reason: "Team to be corrected at source." });
    expect(openInterventionCount(await queueOf(r))).toBe(0);
    await expect(r.saveSupervisorDecision({ runId: "run-rec", decision: "approved", note: null })).resolves.toMatchObject({ decision: "approved" });
  });

  it("8. viewing the queue changes no approval, proposal, schedule or other data", async () => {
    const store = createMemoryCollectionStore({});
    const r = repo({ keep716888: true });
    const names: P2CollectionName[] = ["p2_schedule_proposals", "p2_supervisor_decisions", "p2_supervisor_interventions", "p2_inspections", "p2_source_corrections", "p2_inspector_availability"];
    const snapshot = async () => JSON.stringify(await Promise.all(names.map(async (n) => (n === "p2_schedule_proposals" ? await r.listRuns() : n === "p2_supervisor_decisions" ? await r.listDecisions() : n === "p2_supervisor_interventions" ? await r.listInterventions() : n === "p2_inspections" ? await r.getInspections() : n === "p2_source_corrections" ? await r.listSourceCorrections() : await r.listAbsences()))));
    const before = await snapshot();
    const facts = await r.interventionFacts((await r.getRun("run-rec"))!);
    buildInterventionQueue(facts);
    inheritedApprovedNos(facts);
    approvalBlockSummary(buildInterventionQueue(facts));
    expect(await snapshot()).toBe(before);
    expect(await store.read("p2_supervisor_decisions")).toBeNull();
  });
});

describe("7. Intervention Required is reachable from the four P2 pages", () => {
  it("each of Workspace, Proposed Schedule, Calendar and History & approval renders the link with the active count", () => {
    for (const page of ["src/app/p2/page.tsx", "src/app/p2/schedule/page.tsx", "src/app/p2/calendar/page.tsx", "src/app/p2/history/page.tsx"]) {
      const source = readFileSync(path.join(process.cwd(), page), "utf8");
      expect(source).toMatch(/<InterventionLink active=\{openInterventionCount\(/);
    }
    const nav = readFileSync(path.join(process.cwd(), "src/features/p2/P2Navigation.tsx"), "utf8");
    expect(nav).toMatch(/label: "Intervention Required", href: "\/p2\/interventions"/);
  });
});

describe("while the Intervention Required page is hidden", () => {
  it("the supervisor can approve an absence recovery; open items do not block it", async () => {
    expect(INTERVENTION_PAGE_ENABLED).toBe(false);
    const stored = repo();
    // Same data, default repository (the approval block follows the page switch).
    const runs = await stored.listRuns();
    const r = new P2Repository(
      createMemoryCollectionStore({
        p2_schedule_proposals: runs,
        p2_supervisor_decisions: await stored.listDecisions(),
        p2_inspections: await stored.getInspections(),
        p2_inspector_disciplines: await stored.getInspectorDisciplines(),
        p2_inspector_districts: await stored.getInspectorDistricts(),
      }),
    );
    expect(openInterventionCount(await queueOf(r))).toBe(4);
    await expect(r.saveSupervisorDecision({ runId: "run-rec", decision: "approved", note: null })).resolves.toMatchObject({ decision: "approved", kind: "supervisor" });
  });
});

