/** @jest-environment node */
import { createP2ScheduleRun } from "@/server/p2/agent/scheduling-agent";
import { shortDataIssue } from "@/features/p2/source-corrections";
import { buildDayCalendar } from "@/features/p2/calendar";
import {
  applyInterventions,
  buildInterventionQueue,
  dashboardCounts,
  INTERVENTION_STATUS,
  openInterventionCount,
} from "@/features/p2/interventions";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2Repository } from "@/server/p2/repository-core";
import { EXPORT_HEADERS, loadProposalStatusContext, scheduleExportRows } from "@/server/p2/schedule-export";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import { loadP2ViewContext } from "@/server/p2/view-context";
import type { P2Inspection, P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

/**
 * Supervisor Intervention workflow. The fixture follows the 30 Sep proposal
 * (run-20260929181530-61d3e65d): a district-29 inspection booked to BURROVL,
 * who does not cover district 29, beside needs-clarification, unassigned and
 * later-day items. Local only — no model call.
 */

const DAY = "2026-09-30";
const THU = "2026-10-01";
const TOWN = "Res New Townhome - Electrical";
const RUN_ID = "run-20260929181530-61d3e65d";

function inspection(no: string, o: Partial<P2Inspection> = {}): P2Inspection {
  return {
    id: no, sourceRef: { sheet: "Inspections Due", row: 2 }, servProvCode: "MECKLENBURG", recordId: `RES-${no}`, recordType: "Building/Residential/Electrical/NA",
    recordTypeAlias: "Residential Electrical Permit", inspectionTeam: "SFR- New - Townhome Inspection Team", inspectionNo: no, inspectionType: "RF - Rough Inspection",
    scheduleDate: DAY, scheduleDateRaw: null, scheduledStartTime: null, scheduledStartTimeRaw: null, currentInspectorName: null, siteAddress: `${no} Main St`,
    siteCity: "CHARLOTTE", siteState: "NC", siteZip: "28211", parcelNumber: `P${no}`, inspectionDistrict: "29", normalisationNotes: [], ...o,
  };
}

const decision = (no: string, o: Partial<P2ProposedAssignment>): P2ProposedAssignment => ({
  inspectionNo: no, result: "assigned", originalDate: DAY, proposedDate: DAY, proposedInspectorId: null, startTime: null, endTime: null, travelMinutesBefore: 0,
  requiredDiscipline: TOWN, reasonCode: "IN_DISTRICT_ASSIGNMENT", sourceRefs: [`INSP:${no}`], comparisonWithCurrentAssignment: "not_comparable",
  changeFromPreviousProposal: null, changeNote: null, unassignedEvidence: null, ...o,
});
const booked = (no: string, inspectorId: string, start: string, end: string, travel: number, o: Partial<P2ProposedAssignment> = {}) =>
  decision(no, { proposedInspectorId: inspectorId, startTime: start, endTime: end, travelMinutesBefore: travel, sourceRefs: [`INSP:${no}`, `DISC:${inspectorId}`, "DISTRICT:29"], ...o });
const open = (no: string, result: "unassigned" | "needs_clarification", o: Partial<P2ProposedAssignment> = {}) =>
  decision(no, { result, proposedDate: null, reasonCode: result === "unassigned" ? "UNASSIGNED_NO_SAFE_WINDOW" : "NEEDS_SOURCE_CLARIFICATION", ...o });

const INSPECTIONS = [
  inspection("568205"),
  inspection("624255", { inspectionTeam: null, inspectionDistrict: null }),
  inspection("716888", { inspectionDistrict: "187" }),
  inspection("711882", { recordType: "Building/Residential/Fire/NA", inspectionDistrict: "159" }),
  inspection("715085", { scheduledStartTime: "08:00", scheduledStartTimeRaw: "08:00" }),
  inspection("700100"),
  inspection("700200", { scheduledStartTime: "09:30", scheduledStartTimeRaw: "09:30", inspectionType: "LRI - FI - Final Inspection" }),
  inspection("700300"),
];

const ASSIGNMENTS: P2ProposedAssignment[] = [
  booked("568205", "BURROVL", "09:09", "09:24", 21),
  open("624255", "needs_clarification", { requiredDiscipline: "unresolved" }),
  open("716888", "unassigned", { unassignedEvidence: { qualifiedInspectorsConsidered: ["BURROVL"], availableWindowsChecked: ["No in-district inspector covers district 187."] } }),
  open("711882", "needs_clarification", { requiredDiscipline: "County Fire Inspection Team" }),
  open("715085", "needs_clarification"),
  booked("700100", "SKOTWAL", "10:00", "10:15", 15, {
    result: "rescheduled_next_available", proposedDate: THU, reasonCode: "NEXT_AVAILABLE_BUSINESS_DAY", changeNote: "No safe slot on Wed; earliest Thu 10:00 with SKOTWAL.",
    unassignedEvidence: { qualifiedInspectorsConsidered: ["SKOTWAL", "THORNDM"], availableWindowsChecked: ["SKOTWAL and THORNDM full on 2026-09-30."] },
  }),
  booked("700200", "SKOTWAL", "09:30", "09:45", 0, { reasonCode: "FIXED_TIME_QUALIFIED_ASSIGNMENT", travelType: "remote_lri" }),
  booked("700300", "SKOTWAL", "11:00", "11:15", 12),
];

function proposalRun(): P2ScheduleRun {
  return {
    runId: RUN_ID, scheduleDate: DAY, createdAt: "2026-09-29T18:15:30.000Z", updatedAt: "2026-09-29T21:06:00.000Z", state: "completed", errorMessage: null, mode: "initial",
    revisionScope: null, previousRunId: null, assumptions: P2_POC_ASSUMPTIONS, absenceEntries: [], totalInspections: INSPECTIONS.length, batches: [],
    draftAssignments: ASSIGNMENTS, draftUnresolvedItems: [],
    dataQuality: { invalid: [{ inspectionNo: "624255", issues: ["Inspection Team: received missing — required value is missing"] }] },
    proposal: {
      runId: RUN_ID, scheduleDate: DAY, status: "needs_clarification", assumptionsUsed: [], absenceInputs: [], assignments: ASSIGNMENTS, inspectorSummary: [],
      unresolvedItems: [
        { inspectionNo: "624255", issue: "Data quality: Inspection Team: received missing — required value is missing. Not sent to the scheduling agent.", requiredClientInput: "Supervisor action: Correct the source record before scheduling." },
        { inspectionNo: "716888", issue: "No in-district inspector covers district 187 for Res New Townhome - Electrical.", requiredClientInput: "Decide any cover." },
        { inspectionNo: "711882", issue: "No qualified inspector is available for the required discipline.", requiredClientInput: "Arrange a County Fire inspector." },
        { inspectionNo: "715085", issue: "Fixed start time 08:00 for a physical inspection requires travel before shift start, which is not allowed.", requiredClientInput: "Confirm the time." },
      ],
      comparisonSummary: { sameInspector: 0, changedInspector: 0, newlyAssigned: 4, unassigned: 4, notComparable: 0 },
    },
    agent: { name: "p2-inspection-scheduling-agent", version: "26", model: "gpt-5", conversationIds: [], responseCount: 141, inputTokens: 0, outputTokens: 0 },
    log: [],
  };
}

const districtRows = (id: string, districts: string[]) => districts.map((district, i) => ({ inspectorId: id, inspectorName: `${id} Name`, district, sourceRef: { sheet: "Inspector-District" as const, row: 10 + i } }));

function repo() {
  // The approval block is exercised explicitly (it is off by default while the Intervention Required page is hidden).
  return new P2Repository(
    createMemoryCollectionStore({
      p2_source_manifest: { workbookFileName: "w", workbookSha256: "x", importedAt: "t", sheets: [], scheduleDates: [{ date: DAY, inspectionCount: INSPECTIONS.length }], dataChecks: [] },
      p2_assignment_logic_reference: { available: true, fileName: "l.js", content: "//", sha256: "y", importedAt: "t" },
      p2_poc_assumptions: P2_POC_ASSUMPTIONS,
      p2_inspections: INSPECTIONS,
      p2_inspector_disciplines: ["BURROVL", "SKOTWAL", "THORNDM"].map((id, i) => ({ inspectorId: id, inspectorName: `${id} Name`, discipline: TOWN, sourceRef: { sheet: "Inspector-Discipline" as const, row: 5 + i } })),
      p2_inspector_districts: [...districtRows("BURROVL", ["79", "81", "187"]), ...districtRows("SKOTWAL", ["29"]), ...districtRows("THORNDM", ["29", "31"])],
      p2_schedule_proposals: [proposalRun()],
      p2_supervisor_decisions: [],
      p2_inspector_availability: [],
    }),
    { interventionApprovalGate: true },
  );
}

const base = { runId: RUN_ID, actedAt: "2026-09-30T08:05:00.000Z", supervisor: "POC supervisor (test)" };
const queue = async (repository: P2Repository) => buildInterventionQueue(await repository.interventionFacts((await repository.getRun(RUN_ID))!));
const itemOf = async (repository: P2Repository, no: string) => (await queue(repository)).find((i) => i.inspectionNo === no);

describe("Intervention Required queue", () => {
  it("1. lists needs-clarification items, each with its category and exact issue", async () => {
    const items = await queue(repo());
    // A data-quality item gets a short description of what is missing; the full text stays in the evidence.
    expect(items.find((i) => i.inspectionNo === "624255")).toMatchObject({
      agentResult: "needs_clarification", category: "Missing source information", status: INTERVENTION_STATUS.open,
      issue: "Missing: Inspection Team, InspectionDistrict",
      dataIssues: [expect.objectContaining({ field: "Inspection Team", received: "missing" }), expect.objectContaining({ field: "InspectionDistrict", received: "missing" })],
      evidence: [expect.stringMatching(/^Data quality: Inspection Team: received missing/)],
    });
    expect(items.find((i) => i.inspectionNo === "711882")).toMatchObject({ category: "No qualified inspector", issue: expect.stringMatching(/^No qualified inspector is available for the required discipline\./) });
    expect(items.find((i) => i.inspectionNo === "715085")).toMatchObject({ category: "Fixed-time conflict", fixedSourceTime: "08:00" });
  });

  it("2. lists unassigned items with the agent's evidence and source references", async () => {
    expect(await itemOf(repo(), "716888")).toMatchObject({
      agentResult: "unassigned",
      category: "No safe in-district slot",
      evidence: ["Qualified inspectors checked: BURROVL", "No in-district inspector covers district 187."],
      sourceRefs: ["INSP:716888"],
      inspectionDistrict: "187",
      recordId: "RES-716888",
      siteAddress: "716888 Main St",
      parcelNumber: "P716888",
    });
  });

  it("3. shows the saved BURROVL district-29 booking as an invalid proposal assignment, without hiding or changing it", async () => {
    const repository = repo();
    const item = await itemOf(repository, "568205");
    expect(item).toMatchObject({
      category: "Invalid proposal assignment",
      validationAlert: true,
      issue: "Invalid assignment — inspector does not cover District 29",
      proposedInspectorId: "BURROVL",
      proposedStart: "09:09",
      status: INTERVENTION_STATUS.open,
    });
    // The stored proposal is unchanged.
    expect((await repository.getRun(RUN_ID))!.proposal!.assignments.find((a) => a.inspectionNo === "568205")).toEqual(ASSIGNMENTS[0]);
    // Later-day moves need confirmation too; valid same-day bookings are not items.
    const items = await queue(repository);
    expect(items.find((i) => i.inspectionNo === "700100")).toMatchObject({ category: "Capacity / future-day review" });
    expect(items.map((i) => i.inspectionNo)).not.toContain("700300");
    expect(openInterventionCount(items)).toBe(6);
  });
});

describe("supervisor actions", () => {
  it("4. a manual assignment requires a supervisor reason", async () => {
    await expect(
      repo().saveSupervisorIntervention({ ...base, inspectionNo: "568205", action: "assign_manually", reason: "  ", inspectorId: "THORNDM", proposedDate: DAY, startTime: "10:00", endTime: "10:15" }),
    ).rejects.toThrow(/A supervisor reason is required/);
  });

  it("5. a manual reschedule requires a supervisor reason", async () => {
    await expect(
      repo().saveSupervisorIntervention({ ...base, inspectionNo: "700100", action: "reschedule_manually", reason: "", inspectorId: "THORNDM", proposedDate: THU, startTime: "11:00", endTime: "11:15" }),
    ).rejects.toThrow(/A supervisor reason is required/);
  });

  it("also requires the supervisor name and action time, and rejects invalid IDs, formats and overlaps (code never picks an inspector)", async () => {
    const r = repo();
    const assign = { ...base, inspectionNo: "568205", action: "assign_manually", reason: "Reassign in district." };
    await expect(r.saveSupervisorIntervention({ ...assign, supervisor: "", inspectorId: "THORNDM", proposedDate: DAY, startTime: "10:00", endTime: "10:15" })).rejects.toThrow(/supervisor name is required/);
    await expect(r.saveSupervisorIntervention({ ...assign, actedAt: "", inspectorId: "THORNDM", proposedDate: DAY, startTime: "10:00", endTime: "10:15" })).rejects.toThrow(/action date and time are required/);
    await expect(r.saveSupervisorIntervention({ ...assign, inspectorId: "NOBODY", proposedDate: DAY, startTime: "10:00", endTime: "10:15" })).rejects.toThrow(/"NOBODY" is not an INSPECTOR_ID/);
    await expect(r.saveSupervisorIntervention({ ...assign, inspectorId: "THORNDM", proposedDate: DAY, startTime: "10am", endTime: "10:15" })).rejects.toThrow(/HH:MM/);
    await expect(r.saveSupervisorIntervention({ ...assign, inspectorId: "SKOTWAL", proposedDate: DAY, startTime: "11:05", endTime: "11:20" })).rejects.toThrow(/SKOTWAL is already booked 11:00–11:15 on 2026-09-30 \(inspection 700300/);
    // A failed check never records anything and never names another inspector.
    await expect(r.saveSupervisorIntervention({ ...assign, inspectorId: "", proposedDate: DAY, startTime: "10:00", endTime: "10:15" })).rejects.toThrow(/^Choose an inspector\.$/);
    expect(await r.listInterventions(RUN_ID)).toEqual([]);
  });

  it("6. a normal manual action is recorded as pending and takes effect only when the proposal is approved", async () => {
    const r = repo();
    const { intervention, warnings } = await r.saveSupervisorIntervention({ ...base, inspectionNo: "568205", action: "assign_manually", reason: "BURROVL does not cover 29; THORNDM does.", inspectorId: "THORNDM", proposedDate: DAY, startTime: "10:00", endTime: "10:15" });
    expect(warnings).toEqual([]);
    expect(intervention).toMatchObject({ exception: false, exceptionReason: null, supervisor: "POC supervisor (test)", actedAt: "2026-09-30T08:05:00.000Z" });
    expect(await itemOf(r, "568205")).toMatchObject({ status: INTERVENTION_STATUS.pending });

    const calendarBlock = async () => {
      const ctx = await loadP2ViewContext(r, { date: DAY });
      const facts = await r.interventionFacts(ctx.run!);
      const overlay = applyInterventions(ctx.run!, facts.interventions);
      const model = buildDayCalendar({ run: overlay.run, day: DAY, selectedInspectionNo: null, lookup: ctx.lookup, ...(await loadProposalStatusContext(r, ctx.run!)), supervisorOverrides: { "568205": { exception: false, text: "x" } } });
      return model.rows.flatMap((row) => row.blocks).find((b) => b.inspectionNo === "568205" && b.kind !== "travel");
    };
    // Shown with THORNDM, still proposed (awaiting approval), marked as a supervisor override.
    expect(await calendarBlock()).toMatchObject({ kind: "proposed", from: 600, to: 615, supervisorOverride: { exception: false } });

    // Every other item resolved, then approval: the manual action is approved with the proposal.
    for (const no of ["624255", "716888", "711882", "715085", "700100"]) {
      await r.saveSupervisorIntervention({ ...base, inspectionNo: no, action: no === "716888" ? "keep_unassigned" : "correct_source", reason: "Reviewed." });
    }
    await r.saveSupervisorDecision({ runId: RUN_ID, decision: "approved", note: null });
    expect(await itemOf(r, "568205")).toMatchObject({ status: INTERVENTION_STATUS.approved });
    expect(await calendarBlock()).toMatchObject({ kind: "scheduled" });
    await expect(r.saveSupervisorIntervention({ ...base, inspectionNo: "716888", action: "keep_unassigned", reason: "Again." })).rejects.toThrow(/already approved/);
  });

  it("7. an out-of-district override needs an explicit exception reason and is marked a supervisor exception on calendar and export", async () => {
    const r = repo();
    const override = { ...base, inspectionNo: "716888", action: "assign_manually", reason: "Urgent: cover district 187 today.", inspectorId: "SKOTWAL", proposedDate: DAY, startTime: "13:00", endTime: "13:15" };
    await expect(r.saveSupervisorIntervention(override)).rejects.toThrow(/Out of district: SKOTWAL does not cover District 187\..*explicit exception reason/);
    // The review step shows the safety conditions first (nothing is saved); saving then needs the exception reason.
    expect(await r.saveSupervisorIntervention(override, { dryRun: true })).toEqual({ intervention: null, warnings: ["Out of district: SKOTWAL does not cover District 187."] });
    expect(await r.listInterventions(RUN_ID)).toEqual([]);
    const { intervention } = await r.saveSupervisorIntervention({ ...override, exceptionReason: "Supervisor approves out-of-district cover for this one inspection." });
    expect(intervention).toMatchObject({ exception: true, exceptionReason: "Supervisor approves out-of-district cover for this one inspection.", exceptionWarnings: ["Out of district: SKOTWAL does not cover District 187."] });

    const run = (await r.getRun(RUN_ID))!;
    const facts = await r.interventionFacts(run);
    const overlay = applyInterventions(run, facts.interventions);
    const ctx = await loadP2ViewContext(r, { date: DAY });
    const model = buildDayCalendar({ run: overlay.run, day: DAY, selectedInspectionNo: null, lookup: ctx.lookup, approved: false, supervisorOverrides: { "716888": { exception: true, text: "Assign manually" } } });
    expect(model.rows.flatMap((row) => row.blocks).find((b) => b.inspectionNo === "716888")).toMatchObject({ kind: "proposed", supervisorOverride: { exception: true }, label: expect.stringMatching(/Supervisor exception/) });
    const rows = scheduleExportRows({ run: overlay.run, inspections: INSPECTIONS, inspectorNames: {}, approved: false, approvedAssignments: null, interventionItems: buildInterventionQueue(facts) });
    const row = rows.find((x) => x[EXPORT_HEADERS.indexOf("InspectionNo")] === 716888)!;
    expect(row[EXPORT_HEADERS.indexOf("SupervisorAction")]).toMatch(/^Supervisor exception: Assign manually: SKOTWAL 2026-09-30 13:00–13:15/);
    expect(row[EXPORT_HEADERS.indexOf("AgentOriginalResult")]).toBe("unassigned (UNASSIGNED_NO_SAFE_WINDOW)");
    expect(row[EXPORT_HEADERS.indexOf("InspectorID")]).toBe("SKOTWAL");
  });

  it("8. an override never erases the agent's original decision or evidence", async () => {
    const r = repo();
    await r.saveSupervisorIntervention({ ...base, inspectionNo: "568205", action: "assign_manually", reason: "In-district cover.", inspectorId: "THORNDM", proposedDate: DAY, startTime: "10:00", endTime: "10:15" });
    const [record] = await r.listInterventions(RUN_ID);
    expect(record.originalDecision).toEqual(ASSIGNMENTS[0]);
    expect((await r.getRun(RUN_ID))!.proposal!.assignments).toEqual(ASSIGNMENTS);
    expect(await itemOf(r, "568205")).toMatchObject({ proposedInspectorId: "BURROVL", issue: "Invalid assignment — inspector does not cover District 29", sourceRefs: ASSIGNMENTS[0].sourceRefs });
  });

  it("9. approval is blocked while any intervention item is unresolved; rejection stays available", async () => {
    const r = repo();
    await expect(r.saveSupervisorDecision({ runId: RUN_ID, decision: "approved", note: null })).rejects.toThrow("Approval blocked: 1 validation issue and 5 unresolved items require supervisor action.");
    for (const no of ["568205", "624255", "716888", "711882", "715085"]) await r.saveSupervisorIntervention({ ...base, inspectionNo: no, action: "correct_source", reason: "Reviewed." });
    await expect(r.saveSupervisorDecision({ runId: RUN_ID, decision: "approved", note: null })).rejects.toThrow("Approval blocked: 1 unresolved item requires supervisor action.");
    expect(await r.listDecisions(RUN_ID)).toEqual([]);
    const other = repo();
    await expect(other.saveSupervisorDecision({ runId: RUN_ID, decision: "rejected", note: "Out-of-district bookings." })).resolves.toMatchObject({ decision: "rejected" });
  });
});

describe("fixed-time marker (calendar model)", () => {
  const model = async () => {
    const r = repo();
    const ctx = await loadP2ViewContext(r, { date: DAY });
    return buildDayCalendar({ run: ctx.run!, day: DAY, selectedInspectionNo: null, lookup: ctx.lookup, approved: false, interventionOpen: ["568205"] });
  };
  it("10. a fixed-time appointment carries its exact source time", async () => {
    expect((await model()).rows.flatMap((r) => r.blocks).find((b) => b.inspectionNo === "700200" && b.kind !== "travel")).toMatchObject({ fixedTime: "09:30", label: expect.stringMatching(/Fixed time 09:30/) });
  });
  it("11. a flexible appointment has no fixed-time marker; an open item is marked Intervention required", async () => {
    const blocks = (await model()).rows.flatMap((r) => r.blocks).filter((b) => b.kind !== "travel");
    const flexible = blocks.find((b) => b.inspectionNo === "700300")!;
    expect(flexible.fixedTime).toBeUndefined();
    expect(flexible.label).not.toMatch(/Fixed time/);
    expect(blocks.find((b) => b.inspectionNo === "568205")).toMatchObject({ interventionRequired: true, label: expect.stringMatching(/Intervention required/) });
  });
});

describe("source-data correction by the supervisor", () => {
  beforeAll(() => {
    process.env.AZURE_AI_PROJECT_ENDPOINT = "https://res.services.ai.azure.com/api/projects/p";
    process.env.AZURE_AI_MODEL_DEPLOYMENT_NAME = "test-deployment";
    delete process.env.P2_AGENT_RUNTIME;
  });
  const fix = { runId: RUN_ID, inspectionNo: "624255", reason: "Team and district confirmed with the permit office.", supervisor: "POC supervisor (test)", actedAt: "2026-09-30T08:10:00.000Z" };

  it("describes a data problem in short: what is missing or invalid", () => {
    expect(shortDataIssue([{ field: "RecordType", received: '"ServiceRequest/Request/NA/NA"', problem: "not configured" }])).toBe('Invalid: RecordType ("ServiceRequest/Request/NA/NA")');
    expect(shortDataIssue([{ field: "Inspection Team", received: "missing", problem: "x" }, { field: "InspectionDistrict", received: "spaces only", problem: "x" }])).toBe("Missing: Inspection Team, InspectionDistrict");
  });

  it("requires a reason, every failing field, and a record that then passes the data-quality check", async () => {
    const r = repo();
    await expect(r.saveSourceCorrection({ ...fix, reason: "", values: { "Inspection Team": "SFR- New - Townhome Inspection Team", InspectionDistrict: "29" } })).rejects.toThrow(/A supervisor reason is required/);
    await expect(r.saveSourceCorrection({ ...fix, values: { "Inspection Team": "SFR- New - Townhome Inspection Team" } })).rejects.toThrow(/Correct every failing field: InspectionDistrict/);
    await expect(r.saveSourceCorrection({ ...fix, values: { "Inspection Team": "No Such Team", InspectionDistrict: "29" } })).rejects.toThrow(/still fails the data-quality check: Inspection Team: received "No Such Team"/);
    await expect(r.saveSourceCorrection({ ...fix, inspectionNo: "716888", values: { InspectionDistrict: "29" } })).rejects.toThrow(/has no source data that fails the data-quality check/);
    expect(await r.listSourceCorrections()).toEqual([]);
  });

  it("applies the correction on read (imported rows unchanged), resolves the item, and the agent's re-run reopens only that inspection", async () => {
    const r = repo();
    const saved = await r.saveSourceCorrection({ ...fix, values: { "Inspection Team": "SFR- New - Townhome Inspection Team", InspectionDistrict: "29" } });
    expect(saved).toMatchObject({ previous: { "Inspection Team": null, InspectionDistrict: null }, baselineRunId: RUN_ID, reviewRunId: null });
    // Read with the correction applied; the imported row itself is unchanged.
    const corrected = (await r.getInspections()).find((i) => i.inspectionNo === "624255")!;
    expect(corrected).toMatchObject({ inspectionTeam: "SFR- New - Townhome Inspection Team", inspectionDistrict: "29" });
    expect(corrected.normalisationNotes.at(-1)).toMatch(/^Supervisor source correction .* Inspection Team = SFR- New - Townhome Inspection Team; InspectionDistrict = 29\.$/);
    expect(INSPECTIONS.find((i) => i.inspectionNo === "624255")).toMatchObject({ inspectionTeam: null, inspectionDistrict: null });
    // The item is resolved on the proposal it came from.
    expect(await itemOf(r, "624255")).toMatchObject({ status: INTERVENTION_STATUS.corrected, issue: "Source data corrected by POC supervisor (test): Inspection Team = SFR- New - Townhome Inspection Team; InspectionDistrict = 29" });
    // The re-run the portal starts: a targeted review reopening only 624255; everything else is carried forward.
    const review = await createP2ScheduleRun(r, DAY, { mode: "targeted_review", baselineRunId: RUN_ID, inspectionNos: ["624255"] });
    expect(review.revisionScope).toMatchObject({ kind: "targeted_review", baselineRunId: RUN_ID, affectedInspectionNos: ["624255"] });
    expect(review.draftAssignments.map((a) => a.inspectionNo).sort()).toEqual(ASSIGNMENTS.map((a) => a.inspectionNo).filter((no) => no !== "624255").sort());
    // While that run is in progress, no second correction can start.
    await r.updateRun(review.runId, (x) => ({ ...x, state: "agent_reviewing" }));
    await expect(r.saveSourceCorrection({ ...fix, inspectionNo: "624255", values: {} })).rejects.toThrow(/still in progress/);
  });

  it("a supervisor action on a decision still applies when a later proposal carries that decision forward unchanged", async () => {
    const r = repo();
    await r.saveSupervisorIntervention({ ...base, inspectionNo: "716888", action: "keep_unassigned", reason: "No district-187 inspector; supervisor keeps it unassigned." });
    const review = await createP2ScheduleRun(r, DAY, { mode: "targeted_review", baselineRunId: RUN_ID, inspectionNos: ["568205"] });
    const carried = { ...review, state: "completed" as const, proposal: { ...proposalRun().proposal!, runId: review.runId, assignments: review.draftAssignments } };
    const items = buildInterventionQueue(await r.interventionFacts(carried));
    expect(items.find((i) => i.inspectionNo === "716888")).toMatchObject({ status: INTERVENTION_STATUS.pending, lastAction: expect.objectContaining({ action: "keep_unassigned", runId: RUN_ID }) });
  });
});

describe("later-day moves and dashboard counts", () => {
  it("a supervisor confirms the agent's later-day move with one action; the booking stays exactly as proposed", async () => {
    const r = repo();
    await expect(r.saveSupervisorIntervention({ ...base, inspectionNo: "716888", action: "confirm_future_day", reason: "x" })).rejects.toThrow(/Only a valid move to a later business day can be confirmed/);
    const { intervention } = await r.saveSupervisorIntervention({ ...base, inspectionNo: "700100", action: "confirm_future_day", reason: "Thursday 10:00 with SKOTWAL is fine." });
    expect(intervention).toMatchObject({ action: "confirm_future_day", exception: false, inspectorId: null });
    expect(await itemOf(r, "700100")).toMatchObject({ status: INTERVENTION_STATUS.pending, lastAction: expect.objectContaining({ action: "confirm_future_day" }) });
    const run = (await r.getRun(RUN_ID))!;
    expect(applyInterventions(run, await r.listInterventions()).run.proposal!.assignments.find((a) => a.inspectionNo === "700100")).toEqual(ASSIGNMENTS[5]);
  });

  it("approving the proposal confirms its valid later-day moves", async () => {
    const r = repo();
    await r.saveSupervisorDecision({ runId: RUN_ID, decision: "approved", note: null, kind: "technical_test" });
    const items = await queue(r);
    expect(items.find((i) => i.inspectionNo === "700100")).toMatchObject({ status: INTERVENTION_STATUS.approved, lastAction: null });
    // Needs-clarification, unassigned and invalid bookings are not resolved by approval.
    expect(items.find((i) => i.inspectionNo === "568205")!.status).toBe(INTERVENTION_STATUS.open);
  });

  it("dashboard cards count each inspection once and add up to the proposal", async () => {
    const r = repo();
    const counts = dashboardCounts(ASSIGNMENTS, await queue(r), false);
    // 700200 and 700300 valid today; 568205 invalid (intervention); 700100 later day; 4 needs clarification / unassigned.
    expect(counts).toEqual({ scheduledToday: 2, futureDays: 1, futureCaption: "1 awaiting supervisor confirmation", interventionOpen: 5, interventionTotal: 5 });
    expect(counts.scheduledToday + counts.futureDays + counts.interventionTotal).toBe(ASSIGNMENTS.length);
    await r.saveSupervisorIntervention({ ...base, inspectionNo: "700100", action: "confirm_future_day", reason: "OK." });
    expect(dashboardCounts(ASSIGNMENTS, await queue(r), false).futureCaption).toBe("Confirmed — pending proposal approval");
  });
});
