/** @jest-environment node */
import { buildInterventionQueue, INTERVENTION_STATUS } from "@/features/p2/interventions";
import { buildDayCalendar } from "@/features/p2/calendar";
import { scheduleViewLabel } from "@/features/p2/proposal-view";
import { getAbsenceRecoveryStatus, NO_APPROVED_PROPOSAL } from "@/server/p2/absence-recovery";
import { createP2ScheduleRun } from "@/server/p2/agent/scheduling-agent";
import { executeP2Tool, MAX_DISCIPLINE_ROWS, P2_AGENT_TOOLS } from "@/server/p2/agent/tools";
import { checkSimulatedTravel } from "@/server/p2/agent/validate-proposal";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2Repository } from "@/server/p2/repository-core";
import { EXPORT_HEADERS, loadProposalStatusContext, PROPOSAL_STATUS, SCHEDULE_STATUS, scheduleExportRows } from "@/server/p2/schedule-export";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import { P2_TRAVEL_SIMULATION, simulateTravel } from "@/server/p2/travel-simulation";
import { loadP2ViewContext } from "@/server/p2/view-context";
import type { P2Inspection, P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

/**
 * Test-pack local checks (no model). Each test title starts with its check ID
 * ("[A08] ..."); `npm run p2:test-pack:validate` runs this file and records
 * every ID's actual outcome in the evidence results. They exercise the real
 * repository, recovery preconditions, export and travel simulator unchanged.
 */

const WED = "2026-09-23";
const THU = "2026-09-24";

function inspection(no: string, o: Partial<P2Inspection> = {}): P2Inspection {
  return {
    id: no,
    sourceRef: { sheet: "Inspections Due", row: 5 },
    servProvCode: "MECKLENBURG",
    recordId: `REC-${no}`,
    recordType: "Building/Residential/New",
    recordTypeAlias: "Residential",
    inspectionTeam: "Team A",
    inspectionNo: no,
    inspectionType: "Framing",
    scheduleDate: WED,
    scheduleDateRaw: null,
    scheduledStartTime: null,
    scheduledStartTimeRaw: null,
    currentInspectorName: null,
    siteAddress: "1 Main St",
    siteCity: "Charlotte",
    siteState: "NC",
    siteZip: "28202",
    parcelNumber: `P-${no}`,
    inspectionDistrict: "113",
    normalisationNotes: [],
    ...o,
  };
}

const booking = (no: string, inspectorId: string, start: string, end: string, date = WED, travel = 20): P2ProposedAssignment => ({
  inspectionNo: no,
  result: date === WED ? "assigned" : "rescheduled_next_available",
  originalDate: WED,
  proposedDate: date,
  proposedInspectorId: inspectorId,
  startTime: start,
  endTime: end,
  travelMinutesBefore: travel,
  requiredDiscipline: "D",
  reasonCode: date === WED ? "IN_DISTRICT_ASSIGNMENT" : "NEXT_AVAILABLE_BUSINESS_DAY",
  sourceRefs: [`INSP:${no}`],
  comparisonWithCurrentAssignment: "not_comparable",
  changeFromPreviousProposal: null,
  changeNote: date === WED ? null : "moved",
  unassignedEvidence: date === WED ? null : { qualifiedInspectorsConsidered: [inspectorId], availableWindowsChecked: ["x"] },
});

function run(runId: string, createdAt: string, assignments: P2ProposedAssignment[]): P2ScheduleRun {
  return {
    runId,
    scheduleDate: WED,
    createdAt,
    updatedAt: createdAt,
    state: "completed",
    errorMessage: null,
    mode: "initial",
    revisionScope: null,
    previousRunId: null,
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
      comparisonSummary: { sameInspector: 0, changedInspector: 0, newlyAssigned: 0, unassigned: 0, notComparable: 2 },
    },
    agent: { name: null, version: null, model: null, conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
    log: [],
  };
}

const first = run("run-1", "2026-09-28T09:00:00.000Z", [booking("690499", "HUZARWC", "09:00", "09:15"), booking("700001", "OTHERAB", "09:00", "09:15")]);
const second = run("run-2", "2026-09-28T10:00:00.000Z", [booking("690499", "OTHERAB", "10:00", "10:15"), booking("700001", "OTHERAB", "09:00", "09:15")]);

function repo(runs: P2ScheduleRun[] = [first, second]) {
  return new P2Repository(
    createMemoryCollectionStore({
      p2_source_manifest: { workbookFileName: "w.xlsx", workbookSha256: "x", importedAt: "t", sheets: [], scheduleDates: [{ date: WED, inspectionCount: 2 }], dataChecks: [] },
      p2_assignment_logic_reference: { available: true, fileName: "logic.js", content: "// ref", sha256: "y", importedAt: "t" },
      p2_poc_assumptions: P2_POC_ASSUMPTIONS,
      p2_inspections: [inspection("690499"), inspection("700001")],
      p2_inspector_disciplines: [
        { inspectorId: "HUZARWC", inspectorName: "Chris Huzar", discipline: "D", sourceRef: { sheet: "Inspector-Discipline", row: 5 } },
        { inspectorId: "OTHERAB", inspectorName: "Other Inspector", discipline: "D", sourceRef: { sheet: "Inspector-Discipline", row: 6 } },
        { inspectorId: "FREEXY", inspectorName: "Free Inspector", discipline: "D", sourceRef: { sheet: "Inspector-Discipline", row: 7 } },
      ],
      p2_inspector_districts: [],
      p2_inspector_availability: [],
      p2_schedule_proposals: runs.map((r) => structuredClone(r)),
      p2_supervisor_decisions: [],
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

beforeAll(() => {
  process.env.AZURE_AI_PROJECT_ENDPOINT = "https://res.services.ai.azure.com/api/projects/p";
  process.env.AZURE_AI_MODEL_DEPLOYMENT_NAME = "test-deployment";
  delete process.env.P2_AGENT_RUNTIME;
});

const absenceRun = (repository: P2Repository) => createP2ScheduleRun(repository, WED, { mode: "absence_revision" });

describe("test pack — local checks", () => {
  it("[A07] the export keeps the supervisor's 21 columns in order, then TravelType, ReasonCode, ProposalStatus and the intervention columns", () => {
    expect(EXPORT_HEADERS).toEqual([
      "SERV_PROV_CODE", "RecordID", "RecordType", "InspectionNo", "Inspection Team", "InspectionType", "ParcelNumber", "InspectorID", "InspectorName",
      "InspectionDistrict", "ScheduleStatus", "ScheduleDate", "ScheduledStartTime", "ScheduledEndTime", "InspectionTime", "TravelTime", "RecordTypeAlias",
      "SITE_ADDR", "SITECITY", "SITESTATE", "SITEZIP", "TravelType", "ReasonCode", "ProposalStatus", "Intervention", "SupervisorAction", "AgentOriginalResult",
    ]);
  });

  it("[A08] proposal status: pending is current, approved becomes active, rejected is no longer current", async () => {
    const repository = repo();
    expect((await repository.getCurrentProposalRun(WED))?.runId).toBe("run-2");
    expect(await repository.getLatestApprovedRun(WED)).toBeNull();
    await resolveInterventions(repository, "run-1");
    await repository.saveSupervisorDecision({ runId: "run-1", decision: "approved", note: null });
    expect((await repository.getLatestApprovedRun(WED))?.run.runId).toBe("run-1");
    await repository.saveSupervisorDecision({ runId: "run-2", decision: "rejected", note: null });
    expect((await repository.getCurrentProposalRun(WED))?.runId).toBe("run-1");
    await expect(repository.saveSupervisorDecision({ runId: "run-1", decision: "rejected", note: null })).rejects.toThrow(/already approved/);
  });

  it("[A09] a rejected proposal cannot become the absence-recovery baseline", async () => {
    const repository = repo([first]);
    await repository.saveSupervisorDecision({ runId: "run-1", decision: "rejected", note: null });
    await repository.addAbsence({ inspectorId: "HUZARWC", date: WED, note: null });
    expect((await getAbsenceRecoveryStatus(repository, WED)).approved).toBeNull();
    await expect(absenceRun(repository)).rejects.toThrow(NO_APPROVED_PROPOSAL);
  });

  it("[A10] recovery needs an approved proposal, a recorded absence, and approved work for that inspector", async () => {
    // No approved proposal.
    const none = repo([first]);
    await none.addAbsence({ inspectorId: "HUZARWC", date: WED, note: null });
    await expect(absenceRun(none)).rejects.toThrow(NO_APPROVED_PROPOSAL);
    // Approved, but nobody absent.
    const noAbsence = repo([first]);
    await resolveInterventions(noAbsence, "run-1");
    await noAbsence.saveSupervisorDecision({ runId: "run-1", decision: "approved", note: null });
    await expect(absenceRun(noAbsence)).rejects.toThrow(/No inspector is marked absent/);
    // Approved and an absence, but the absent inspector has no approved work that day.
    const noWork = repo([first]);
    await resolveInterventions(noWork, "run-1");
    await noWork.saveSupervisorDecision({ runId: "run-1", decision: "approved", note: null });
    await noWork.addAbsence({ inspectorId: "FREEXY", date: WED, note: null });
    await expect(absenceRun(noWork)).rejects.toThrow(/has no assigned inspections in the approved proposal/);
    // All three met: a scoped revision of only the affected work.
    const ok = repo([first]);
    await resolveInterventions(ok, "run-1");
    await ok.saveSupervisorDecision({ runId: "run-1", decision: "approved", note: null });
    await ok.addAbsence({ inspectorId: "HUZARWC", date: WED, note: null });
    const created = await absenceRun(ok);
    expect(created.mode).toBe("absence_revision");
    expect(created.revisionScope?.affectedInspectionNos).toEqual(["690499"]);
  });

  it("[A11] a refused recovery never falls back to a full initial schedule", async () => {
    const repository = repo([first]);
    await repository.addAbsence({ inspectorId: "HUZARWC", date: WED, note: null });
    await expect(absenceRun(repository)).rejects.toThrow();
    // No run of any kind was started.
    expect((await repository.listRuns(WED)).map((r) => r.runId)).toEqual(["run-1"]);
  });

  it("[A12] travel simulation: LRI 0, same non-empty parcel 0, others 5–45 and stable, saved values reused", () => {
    const base = { inspectorId: "X", scheduleDate: WED, fromInspectionNo: "1", toInspectionNo: "2", fromParcelNumber: "P1", toParcelNumber: "P2", toIsRemote: false };
    expect(simulateTravel({ ...base, toIsRemote: true })).toMatchObject({ travelType: "remote_lri", travelMinutes: 0 });
    expect(simulateTravel({ ...base, toParcelNumber: "P1" })).toMatchObject({ travelType: "same_parcel", travelMinutes: 0 });
    expect(simulateTravel({ ...base, fromParcelNumber: "", toParcelNumber: "" }).travelType).toBe("simulated");
    expect(simulateTravel({ ...base, fromParcelNumber: null, toParcelNumber: null }).travelType).toBe("simulated");
    for (let i = 0; i < 300; i += 1) {
      const t = simulateTravel({ ...base, toInspectionNo: String(i) }).travelMinutes;
      expect(t).toBeGreaterThanOrEqual(P2_TRAVEL_SIMULATION.minPhysicalMinutes);
      expect(t).toBeLessThanOrEqual(P2_TRAVEL_SIMULATION.maxPhysicalMinutes);
    }
    expect(simulateTravel(base)).toEqual(simulateTravel(base));
    // Saved travel is reused by the export exactly as saved, never redrawn.
    const saved = run("run-s", "t", [{ ...booking("690499", "HUZARWC", "09:00", "09:15"), travelMinutesBefore: 37, travelType: "simulated" }]);
    const rows = scheduleExportRows({ run: saved, inspections: [inspection("690499")], inspectorNames: {}, approved: true, approvedAssignments: null });
    expect(rows[0][EXPORT_HEADERS.indexOf("TravelTime")]).toBe(37);
    // Decisions saved before the simulator are left as they are.
    const legacy = checkSimulatedTravel([booking("690499", "HUZARWC", "09:00", "09:15")], { parcelOf: () => null, isRemote: () => false }, () => ({ travelType: "simulated", travelMinutes: 1, configVersion: "v" }));
    expect(legacy.errors).toEqual([]);
  });

  it("[A13] the agent cannot read the whole Inspector-Discipline sheet: a filter is required and pages hold at most 40 rows", async () => {
    // 90 rows: 60 holders of one discipline, 30 of another.
    const rows = Array.from({ length: 90 }, (_, n) => ({
      inspectorId: `I${String(n).padStart(3, "0")}`,
      inspectorName: `Inspector ${n}`,
      discipline: n < 60 ? "Res Reno <40K - Building" : "Res Reno <40K - Electrical",
      sourceRef: { sheet: "Inspector-Discipline" as const, row: n + 5 },
    }));
    const repository = new P2Repository(createMemoryCollectionStore({ p2_inspector_disciplines: rows, p2_inspections: [], p2_schedule_proposals: [], p2_inspector_districts: [] }));
    const ctx = { repository, runId: "none", scheduleDate: WED };
    const call = async (name: string, args: unknown) => JSON.parse((await executeP2Tool(name, JSON.stringify(args), ctx)).output);
    // No filter: refused, never the whole sheet.
    for (const args of [{}, { discipline: null, inspectorIds: null, cursor: null }, { discipline: " ", inspectorIds: [], cursor: null }]) {
      const out = await call("get_inspector_disciplines", args);
      expect(out.error).toMatch(/whole Inspector-Discipline sheet is never returned/);
      expect(out.rows).toBeUndefined();
    }
    // A discipline filter pages at 40 rows with a cursor, and every row keeps its source row.
    const first = await call("get_inspector_disciplines", { discipline: "Res Reno <40K - Building", inspectorIds: null, cursor: null });
    expect(MAX_DISCIPLINE_ROWS).toBe(40);
    expect([first.rows.length, first.totalMatches, first.nextCursor]).toEqual([40, 60, 40]);
    expect(first.rows[0]).toEqual({ inspectorId: "I000", inspectorName: "Inspector 0", discipline: "Res Reno <40K - Building", sourceRow: 5 });
    const second = await call("get_inspector_disciplines", { discipline: "Res Reno <40K - Building", inspectorIds: null, cursor: first.nextCursor });
    expect([second.rows.length, second.nextCursor]).toEqual([20, null]);
    // IDs, and both filters together.
    expect((await call("get_inspector_disciplines", { discipline: null, inspectorIds: ["I001", "I070"], cursor: null })).rows.map((r: { inspectorId: string }) => r.inspectorId)).toEqual(["I001", "I070"]);
    expect((await call("get_inspector_disciplines", { discipline: "Res Reno <40K - Electrical", inspectorIds: ["I001", "I070"], cursor: null })).totalMatches).toBe(1);
    expect((await call("get_inspector_disciplines", { discipline: null, inspectorIds: Array.from({ length: 41 }, (_, n) => `X${n}`), cursor: null })).error).toMatch(/at most 40/);
    // The names list carries no inspector rows.
    const names = await call("get_discipline_names", {});
    expect(names.disciplines).toEqual(["Res Reno <40K - Building", "Res Reno <40K - Electrical"]);
    expect(JSON.stringify(names)).not.toMatch(/I000|Inspector 0/);
    const tool = P2_AGENT_TOOLS.find((t) => t.name === "get_inspector_disciplines")!;
    expect(Object.keys((tool.parameters as { properties: object }).properties)).toEqual(["discipline", "inspectorIds", "cursor"]);
  });

  it("[J01] an unapproved proposal exports as awaiting approval — no pending initial row is Scheduled; a pending recovery keeps only unchanged approved rows Scheduled", () => {
    const pending = run("run-p", "t", [booking("690499", "OTHERAB", "10:00", "10:15"), booking("700001", "OTHERAB", "09:00", "09:15"), booking("700002", "OTHERAB", "11:00", "11:15", THU)]);
    const inspections = [inspection("690499"), inspection("700001"), inspection("700002")];
    const status = (rows: ReturnType<typeof scheduleExportRows>) => rows.map((r) => r[EXPORT_HEADERS.indexOf("ScheduleStatus")]);
    // Initial proposal, not approved: every booking is proposed, same day included — even when an older approved schedule exists.
    for (const approvedAssignments of [null, first.proposal!.assignments]) {
      const rows = scheduleExportRows({ run: pending, inspections, inspectorNames: {}, approved: false, approvedAssignments });
      expect(status(rows)).toEqual([SCHEDULE_STATUS.proposed, SCHEDULE_STATUS.proposed, SCHEDULE_STATUS.proposed]);
      expect(status(rows)).not.toContain(SCHEDULE_STATUS.scheduled);
      expect(rows.map((r) => r[EXPORT_HEADERS.indexOf("ProposalStatus")])).toEqual([PROPOSAL_STATUS.pending, PROPOSAL_STATUS.pending, PROPOSAL_STATUS.pending]);
    }
    expect(SCHEDULE_STATUS.proposed).toBe("Proposed – awaiting supervisor approval");
    // Absence recovery, not approved: the unchanged 700001 stays Scheduled; the moved 690499 and the added later-day 700002 are proposed.
    const recovery: P2ScheduleRun = { ...pending, mode: "absence_revision", revisionScope: { kind: "absence", baselineRunId: "run-1", baselineApprovedAt: "t", absentInspectorIds: ["HUZARWC"], affectedInspectionNos: ["690499"] } };
    expect(status(scheduleExportRows({ run: recovery, inspections, inspectorNames: {}, approved: false, approvedAssignments: first.proposal!.assignments }))).toEqual([
      SCHEDULE_STATUS.proposed,
      SCHEDULE_STATUS.scheduled,
      SCHEDULE_STATUS.proposed,
    ]);
    // Unresolved items export their result; only approval makes bookings Scheduled.
    const unresolvedItem = (no: string, result: "needs_clarification" | "unassigned"): P2ProposedAssignment => ({ ...booking(no, "X", "09:00", "09:15"), result, proposedInspectorId: null, startTime: null, endTime: null });
    const unresolved = run("run-u", "t", [unresolvedItem("690499", "needs_clarification"), unresolvedItem("700001", "unassigned")]);
    expect(status(scheduleExportRows({ run: unresolved, inspections: inspections.slice(0, 2), inspectorNames: {}, approved: false, approvedAssignments: null }))).toEqual([
      SCHEDULE_STATUS.needs_clarification,
      SCHEDULE_STATUS.unassigned,
    ]);
    expect(status(scheduleExportRows({ run: pending, inspections, inspectorNames: {}, approved: true, approvedAssignments: null }))).toEqual([
      SCHEDULE_STATUS.scheduled,
      SCHEDULE_STATUS.scheduled,
      SCHEDULE_STATUS.scheduled,
    ]);
  });

  it("[J02] export date and times are Excel date values and the inspector is a column, so it sorts by date, start and inspector", () => {
    const [row] = scheduleExportRows({ run: first, inspections: [inspection("690499")], inspectorNames: { HUZARWC: "Chris Huzar" }, approved: true, approvedAssignments: null });
    expect(row[EXPORT_HEADERS.indexOf("ScheduleDate")]).toBeInstanceOf(Date);
    expect(row[EXPORT_HEADERS.indexOf("ScheduledStartTime")]).toBeInstanceOf(Date);
    expect(row[EXPORT_HEADERS.indexOf("InspectorName")]).toBe("Chris Huzar");
    expect(row[EXPORT_HEADERS.indexOf("InspectorID")]).toBe("HUZARWC");
    // Sorting by date, then start time, then inspector orders the rows chronologically.
    const multi = run("run-m", "t", [booking("690499", "OTHERAB", "10:00", "10:15", THU), booking("700001", "HUZARWC", "09:00", "09:15"), booking("700002", "AAA", "09:00", "09:15")]);
    const rows = scheduleExportRows({ run: multi, inspections: [inspection("690499"), inspection("700001"), inspection("700002")], inspectorNames: {}, approved: true, approvedAssignments: null });
    const at = (r: (typeof rows)[number], h: string) => r[EXPORT_HEADERS.indexOf(h as (typeof EXPORT_HEADERS)[number])];
    const sorted = [...rows].sort(
      (x, y) =>
        (at(x, "ScheduleDate") as Date).getTime() - (at(y, "ScheduleDate") as Date).getTime() ||
        (at(x, "ScheduledStartTime") as Date).getTime() - (at(y, "ScheduledStartTime") as Date).getTime() ||
        String(at(x, "InspectorID")).localeCompare(String(at(y, "InspectorID"))),
    );
    expect(sorted.map((r) => at(r, "InspectionNo"))).toEqual([700002, 700001, 690499]);
  });

  it("[J04] a pending initial proposal is shown in the calendar as awaiting approval — same-day and later-day blocks alike, in the export's words", async () => {
    const repository = repo([run("run-p", "2026-09-28T09:00:00.000Z", [booking("690499", "HUZARWC", "09:00", "09:15"), booking("700001", "OTHERAB", "09:00", "09:15", THU)])]);
    const ctx = await loadP2ViewContext(repository, { date: WED });
    const status = await loadProposalStatusContext(repository, ctx.run!);
    const kinds = (day: string) => {
      const model = buildDayCalendar({ run: ctx.run!, day, selectedInspectionNo: null, lookup: ctx.lookup, ...status });
      return { kinds: model.rows.flatMap((r) => r.blocks.filter((b) => b.kind !== "travel").map((b) => b.kind)), proposalStatus: model.proposalStatus };
    };
    expect(kinds(WED)).toEqual({ kinds: ["proposed"], proposalStatus: PROPOSAL_STATUS.pending });
    expect(kinds(THU)).toEqual({ kinds: ["proposed"], proposalStatus: PROPOSAL_STATUS.pending });
    // The same words as the export for the same proposal.
    const exported = scheduleExportRows({ run: ctx.run!, inspections: [inspection("690499"), inspection("700001")], inspectorNames: {}, ...status });
    expect(exported.map((r) => r[EXPORT_HEADERS.indexOf("ScheduleStatus")])).toEqual([SCHEDULE_STATUS.proposed, SCHEDULE_STATUS.proposed]);
    expect(exported.map((r) => r[EXPORT_HEADERS.indexOf("ProposalStatus")])).toEqual([PROPOSAL_STATUS.pending, PROPOSAL_STATUS.pending]);
    expect(scheduleViewLabel(ctx.decisions[0]?.decision).label).toBe(PROPOSAL_STATUS.pending);
  });

  it("[J05] approve makes the proposal the active schedule; reject restores the last approved schedule and removes the pending blocks", async () => {
    const blockKinds = async (repository: P2Repository) => {
      const ctx = await loadP2ViewContext(repository, { date: WED });
      const model = buildDayCalendar({ run: ctx.run!, day: WED, selectedInspectionNo: null, lookup: ctx.lookup, ...(await loadProposalStatusContext(repository, ctx.run!)) });
      return { runId: ctx.run!.runId, label: scheduleViewLabel(ctx.decisions[0]?.decision).label, kinds: model.rows.flatMap((r) => r.blocks.filter((b) => b.kind !== "travel").map((b) => `${b.inspectionNo}:${b.kind}`)) };
    };
    const repository = repo();
    await resolveInterventions(repository, "run-1");
    await repository.saveSupervisorDecision({ runId: "run-1", decision: "approved", note: null });
    // run-2 (an initial re-plan) is pending: shown, all of it awaiting approval.
    expect(await blockKinds(repository)).toEqual({ runId: "run-2", label: PROPOSAL_STATUS.pending, kinds: ["700001:proposed", "690499:proposed"] });
    await repository.saveSupervisorDecision({ runId: "run-2", decision: "rejected", note: null });
    // Rejected: the pending blocks are gone and the approved run-1 is shown as scheduled.
    expect(await blockKinds(repository)).toEqual({ runId: "run-1", label: PROPOSAL_STATUS.approved, kinds: ["690499:scheduled", "700001:scheduled"] });
    const fresh = repo();
    await resolveInterventions(fresh, "run-2");
    await fresh.saveSupervisorDecision({ runId: "run-2", decision: "approved", note: null });
    expect((await fresh.getLatestApprovedRun(WED))?.run.runId).toBe("run-2");
    expect(await blockKinds(fresh)).toEqual({ runId: "run-2", label: PROPOSAL_STATUS.approved, kinds: ["700001:scheduled", "690499:scheduled"] });
  });

  it("[J06] the agent has no tool to approve, reject, publish, update Accela or notify applicants", async () => {
    const names = P2_AGENT_TOOLS.map((t) => t.name);
    expect(names.filter((n) => /approv|reject|publish|accela|notif|email|send|decision/i.test(n))).toEqual([]);
    const repository = repo();
    for (const name of ["approve_proposal", "reject_proposal", "publish_schedule", "update_accela", "notify_applicant"]) {
      const result = await executeP2Tool(name, "{}", { repository, runId: "run-2", scheduleDate: WED });
      expect(result.output).toMatch(/error/i);
    }
    expect(await repository.listDecisions()).toEqual([]);
  });
});
