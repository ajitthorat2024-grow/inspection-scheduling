import {
  checkSimulatedTravel,
  findChangedOriginalTimes,
  findMissingPreFixedWindowEvidence,
  findOverlaps,
} from "@/server/p2/agent/validate-proposal";
import { toRunSummary } from "@/server/p2/run-summary";
import { isRemoteInspection, simulateTravel } from "@/server/p2/travel-simulation";
import type { ComparableDecision, GateResult } from "@/server/p2/test-pack/results";
import {
  isBookedResult,
  type P2AbsenceEntry,
  type P2Inspection,
  type P2InspectorDiscipline,
  type P2InspectorDistrict,
  type P2PocAssumptions,
  type P2ProposedAssignment,
  type P2ScheduleRun,
} from "@/types/p2";

/**
 * Quality gates for a finished test-pack run. They read the saved proposal and
 * report — they never change a decision, choose an inspector, or re-plan.
 * The overlap, travel, pre-fixed-window and original-time gates reuse the same
 * checks the save guardrails use, applied to the whole final proposal.
 */

export interface GateInput {
  run: P2ScheduleRun;
  inspections: P2Inspection[];
  disciplines: P2InspectorDiscipline[];
  districts: P2InspectorDistrict[];
  absences: P2AbsenceEntry[];
  /** Revisions: the approved proposal the run started from. */
  baseline?: P2ScheduleRun | null;
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

function gate(id: string, title: string, failures: string[], passDetail: string, hard = true): GateResult {
  return {
    id,
    title,
    hard,
    status: failures.length === 0 ? "PASS" : "FAILED",
    detail: failures.length === 0 ? passDetail : `${failures.length} failure(s).`,
    failures: failures.slice(0, 50),
  };
}

export function finalAssignments(run: P2ScheduleRun): P2ProposedAssignment[] {
  return run.proposal?.assignments ?? run.draftAssignments;
}

export function decisionDate(a: P2ProposedAssignment, run: P2ScheduleRun): string | null {
  return isBookedResult(a.result) ? (a.proposedDate ?? run.scheduleDate) : null;
}

export function inspectorNames(disciplines: P2InspectorDiscipline[], districts: P2InspectorDistrict[]): Map<string, string | null> {
  const names = new Map<string, string | null>();
  for (const r of [...disciplines, ...districts]) if (!names.get(r.inspectorId)) names.set(r.inspectorId, r.inspectorName);
  return names;
}

export function toComparable(run: P2ScheduleRun, names: Map<string, string | null>): ComparableDecision[] {
  return finalAssignments(run)
    .map((a) => ({
      inspectionNo: a.inspectionNo,
      inspectorId: a.proposedInspectorId,
      inspectorName: a.proposedInspectorId ? (names.get(a.proposedInspectorId) ?? null) : null,
      date: decisionDate(a, run),
      start: a.startTime,
      end: a.endTime,
      travelType: a.travelType ?? null,
      travelMinutes: isBookedResult(a.result) ? a.travelMinutesBefore : null,
      result: a.result,
      reasonCode: a.reasonCode ?? null,
      requiredDiscipline: a.requiredDiscipline ?? null,
    }))
    .sort((x, y) => x.inspectionNo.localeCompare(y.inspectionNo));
}

/** Gates every run must pass (initial and revisions). */
export function evaluateCoreGates(input: GateInput): GateResult[] {
  const { run, inspections, disciplines, districts, absences } = input;
  const assumptions: P2PocAssumptions = run.assumptions;
  const byNo = new Map(inspections.filter((i) => i.scheduleDate === run.scheduleDate).map((i) => [i.inspectionNo, i]));
  const assignments = finalAssignments(run);
  const booked = assignments.filter((a) => isBookedResult(a.result));
  const gates: GateResult[] = [];

  gates.push(
    gate(
      "Q01",
      "Run completed with a saved proposal",
      run.state === "completed" && run.proposal ? [] : [`Run state ${run.state}${run.errorMessage ? `: ${run.errorMessage}` : ""}; proposal ${run.proposal ? "saved" : "missing"}.`],
      `Completed; agent status "${run.proposal?.status}".`,
    ),
  );

  const counts = new Map<string, number>();
  for (const a of assignments) counts.set(a.inspectionNo, (counts.get(a.inspectionNo) ?? 0) + 1);
  const undecided = [...byNo.keys()].filter((no) => !counts.has(no));
  const unknown = [...counts.keys()].filter((no) => !byNo.has(no));
  gates.push(
    gate(
      "Q02",
      "Every inspection has one valid result",
      [...undecided.map((no) => `${no}: no decision.`), ...unknown.map((no) => `${no}: not an inspection of this date.`)],
      `${counts.size} of ${byNo.size} inspections decided.`,
    ),
  );
  gates.push(
    gate("Q03", "No duplicate decisions", [...counts].filter(([, n]) => n > 1).map(([no, n]) => `${no}: ${n} decisions.`), "One decision per inspection."),
  );
  gates.push(gate("Q04", "No overlapping bookings", findOverlaps(assignments, undefined, run.scheduleDate), `${booked.length} bookings; no overlaps.`));

  if (assumptions.travelSimulation) {
    const config = assumptions.travelSimulation;
    const facts = { parcelOf: (no: string) => byNo.get(no)?.parcelNumber ?? null, isRemote: (no: string) => isRemoteInspection(byNo.get(no)) };
    const travel = checkSimulatedTravel(
      assignments,
      facts,
      (m) => {
        const t = simulateTravel(m, config);
        return { travelType: t.travelType, travelMinutes: t.travelMinutes, configVersion: t.configVersion };
      },
      // Every booked stop is checked (not only those saved in one batch).
      new Set(booked.map((a) => a.inspectionNo)),
      run.scheduleDate,
    );
    const unstamped = booked.filter((a) => !a.travelType).map((a) => `${a.inspectionNo}: no saved travel type.`);
    gates.push(gate("Q05", "Travel matches the POC travel simulator", [...travel.errors, ...unstamped], "Every booked trip matches the simulator and carries its travel type."));
  } else {
    gates.push({ id: "Q05", title: "Travel matches the POC travel simulator", hard: true, status: "NOT RUN", detail: "This run's assumptions have no travel simulation.", failures: [] });
  }

  const shiftStart = minutes(assumptions.shiftStart);
  const shiftEnd = minutes(assumptions.shiftEnd);
  gates.push(
    gate(
      "Q06",
      `Within the shift (${assumptions.shiftStart}–${assumptions.shiftEnd}, travel included)`,
      booked
        .filter((a) => a.startTime && a.endTime)
        .filter((a) => minutes(a.startTime!) - a.travelMinutesBefore < shiftStart || minutes(a.endTime!) > shiftEnd)
        .map((a) => `${a.inspectionNo}: ${a.travelMinutesBefore} min travel + ${a.startTime}–${a.endTime} on ${decisionDate(a, run)}.`),
      "All bookings inside the shift.",
    ),
  );

  const summaryIssues: string[] = [];
  if (run.proposal && run.proposal.assignments.length !== byNo.size) summaryIssues.push(`Proposal lists ${run.proposal.assignments.length} decisions for ${byNo.size} inspections.`);
  const missingTimes = booked.filter((a) => !a.startTime || !a.endTime || !a.proposedInspectorId).map((a) => `${a.inspectionNo}: booked without inspector or times.`);
  gates.push(gate("Q07", "Summary counts and booking fields consistent", [...summaryIssues, ...missingTimes], "Counts consistent; every booking has an inspector and times."));

  gates.push(
    gate(
      "Q08",
      "Moved or unassigned items carry evidence",
      assignments
        .filter((a) => a.result === "rescheduled_next_available" || a.result === "unassigned")
        .filter((a) => !a.unassignedEvidence || a.unassignedEvidence.qualifiedInspectorsConsidered.length === 0 || a.unassignedEvidence.availableWindowsChecked.length === 0)
        .map((a) => `${a.inspectionNo} (${a.result}): no inspectors-considered or windows-checked evidence.`),
      "Every moved or unassigned item lists the inspectors and windows checked.",
    ),
  );

  gates.push(
    gate(
      "Q09",
      "No absent inspector booked on their absent day",
      booked
        .filter((a) => absences.some((x) => x.inspectorId === a.proposedInspectorId && x.date === decisionDate(a, run)))
        .map((a) => `${a.inspectionNo}: ${a.proposedInspectorId} is absent on ${decisionDate(a, run)}.`),
      absences.length ? `Absences respected (${absences.map((a) => `${a.inspectorId} ${a.date}`).join(", ")}).` : "No absences recorded.",
    ),
  );

  gates.push(
    gate(
      "Q10",
      "Fixed source times kept",
      booked
        .filter((a) => {
          const fixed = byNo.get(a.inspectionNo)?.scheduledStartTime;
          return fixed && a.startTime !== fixed && !(a.changeNote ?? "").includes(fixed);
        })
        .map((a) => `${a.inspectionNo}: fixed ${byNo.get(a.inspectionNo)!.scheduledStartTime}, booked ${a.startTime}.`),
      "Every booked fixed-time inspection keeps its source time.",
    ),
  );

  const held = new Set(disciplines.map((d) => `${d.inspectorId}|${d.discipline}`));
  gates.push(
    gate(
      "Q11",
      "Capability: booked inspector holds the discipline the agent named",
      booked
        .filter((a) => !a.proposedInspectorId || a.requiredDiscipline === "unresolved" || !held.has(`${a.proposedInspectorId}|${a.requiredDiscipline}`))
        .map((a) => `${a.inspectionNo}: ${a.proposedInspectorId} does not hold "${a.requiredDiscipline}" in Inspector-Discipline.`),
      "Every booked inspector holds the named discipline (source rows).",
    ),
  );

  const covers = new Set(districts.map((d) => `${d.inspectorId}|${d.district}`));
  gates.push(
    gate(
      "Q12",
      "District covered (no automatic out-of-district cover)",
      // Confirmed client rule: another district is never used automatically, whatever the reason code.
      booked
        .filter((a) => {
          const district = byNo.get(a.inspectionNo)?.inspectionDistrict;
          return district && !covers.has(`${a.proposedInspectorId}|${district}`);
        })
        .map((a) => `${a.inspectionNo}: ${a.proposedInspectorId} does not cover district ${byNo.get(a.inspectionNo)!.inspectionDistrict} (reason ${a.reasonCode ?? "none"}).`),
      "Every booking is with an inspector who covers the inspection's district.",
    ),
  );

  gates.push(
    gate(
      "Q13",
      "Remote/LRI inspections use zero travel",
      booked
        .filter((a) => isRemoteInspection(byNo.get(a.inspectionNo)) && (a.travelMinutesBefore !== 0 || (a.travelType && a.travelType !== "remote_lri")))
        .map((a) => `${a.inspectionNo}: ${a.travelMinutesBefore} min (${a.travelType ?? "no type"}).`),
      "All remote/LRI bookings have 0 min travel.",
    ),
  );

  gates.push(
    gate(
      "Q14",
      "Same-parcel travel only for a matching non-empty parcel",
      booked
        .filter((a) => a.travelType === "same_parcel")
        .filter((a) => {
          const to = byNo.get(a.inspectionNo)?.parcelNumber?.trim();
          const from = a.travelFromInspectionNo ? byNo.get(a.travelFromInspectionNo)?.parcelNumber?.trim() : null;
          return !to || !from || to !== from || a.travelMinutesBefore !== 0;
        })
        .map((a) => `${a.inspectionNo}: same-parcel travel without a matching non-empty parcel (from ${a.travelFromInspectionNo ?? "none"}).`),
      "Every same-parcel trip is 0 min between the same non-empty parcel.",
    ),
  );

  const fixedStartOf = (no: string) => byNo.get(no)?.scheduledStartTime ?? null;
  const moved = new Set(assignments.filter((a) => a.result === "rescheduled_next_available").map((a) => a.inspectionNo));
  gates.push(
    gate(
      "Q15",
      "Earlier window before a fixed appointment checked before a later-day move",
      findMissingPreFixedWindowEvidence(assignments, moved, run.scheduleDate, fixedStartOf),
      moved.size ? `${moved.size} later-day move(s); every required pre-fixed window was recorded.` : "No later-day moves.",
    ),
  );
  return gates;
}

/** Extra gates for a scoped absence recovery. */
export function evaluateRecoveryGates(input: GateInput & { expectedAffected: string[]; absentInspectorId: string }): GateResult[] {
  const { run, baseline, expectedAffected, absentInspectorId, inspections } = input;
  const gates = evaluateCoreGates(input);
  const scope = run.revisionScope;
  const reopened = scope?.affectedInspectionNos ?? [];
  const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

  gates.push(
    gate(
      "R01",
      `Only the ${expectedAffected.length} affected inspections reopened`,
      run.mode === "absence_revision" && sameSet(reopened, expectedAffected)
        ? []
        : [`Mode ${run.mode}; reopened ${reopened.join(", ") || "none"}; expected ${expectedAffected.join(", ")}.`],
      `Reopened: ${reopened.join(", ")}.`,
    ),
  );

  const baselineByNo = new Map((baseline?.proposal?.assignments ?? []).map((a) => [a.inspectionNo, a]));
  const reopenedSet = new Set(reopened);
  const key = (a: P2ProposedAssignment) =>
    JSON.stringify([a.result, a.proposedInspectorId, a.proposedDate ?? null, a.startTime, a.endTime, a.travelMinutesBefore, a.reasonCode ?? null]);
  gates.push(
    gate(
      "R02",
      "Unaffected inspections exactly unchanged",
      baseline?.proposal
        ? finalAssignments(run)
            .filter((a) => !reopenedSet.has(a.inspectionNo))
            .filter((a) => !baselineByNo.has(a.inspectionNo) || key(a) !== key(baselineByNo.get(a.inspectionNo)!))
            .map((a) => `${a.inspectionNo}: differs from the approved baseline.`)
        : ["The approved baseline could not be found."],
      `${finalAssignments(run).length - reopened.length} unaffected decisions identical to the approved baseline.`,
    ),
  );

  gates.push(
    gate(
      "R03",
      "Absent inspector never selected on the absent day",
      finalAssignments(run)
        .filter((a) => isBookedResult(a.result) && a.proposedInspectorId === absentInspectorId && decisionDate(a, run) === run.scheduleDate)
        .map((a) => `${a.inspectionNo}: still booked to ${absentInspectorId} on ${run.scheduleDate}.`),
      `${absentInspectorId} holds no booking on ${run.scheduleDate}.`,
    ),
  );

  gates.push(
    gate(
      "R04",
      "Each changed item has a short change note",
      finalAssignments(run)
        .filter((a) => reopenedSet.has(a.inspectionNo))
        .filter((a) => baselineByNo.has(a.inspectionNo) && key(a) !== key(baselineByNo.get(a.inspectionNo)!))
        .filter((a) => !(a.changeFromPreviousProposal ?? a.changeNote ?? "").trim())
        .map((a) => `${a.inspectionNo}: changed without a change note.`),
      "Every changed item explains its change.",
    ),
  );

  const originalOf = (no: string) => {
    const b = baselineByNo.get(no);
    return b && isBookedResult(b.result) && (b.proposedDate ?? baseline!.scheduleDate) === run.scheduleDate && b.startTime && b.endTime ? { start: b.startTime, end: b.endTime } : null;
  };
  const byNo = new Map(inspections.map((i) => [i.inspectionNo, i]));
  const ambiguous = (no: string) => {
    const i = byNo.get(no);
    return !!i && i.scheduledStartTimeRaw !== null && i.scheduledStartTime === null;
  };
  const future = finalAssignments(run).filter((a) => reopenedSet.has(a.inspectionNo) && a.result === "rescheduled_next_available");
  const dayIssues = future
    .filter((a) => !a.proposedDate || a.proposedDate <= run.scheduleDate || [0, 6].includes(new Date(`${a.proposedDate}T12:00:00Z`).getUTCDay()))
    .map((a) => `${a.inspectionNo}: moved to ${a.proposedDate ?? "no date"}, not a later business day.`);
  gates.push(
    gate(
      "R05",
      "Later-day moves follow the next-business-day and original-time rules",
      [...dayIssues, ...findChangedOriginalTimes(finalAssignments(run), reopenedSet, originalOf, ambiguous)],
      future.length ? `${future.length} later-day move(s), each on a business day at its original time or with an explained exception.` : "No later-day moves.",
    ),
  );

  const summary = toRunSummary(run);
  const text = recoveryProgressText(run);
  gates.push(
    gate(
      "R06",
      `Progress text counts the ${expectedAffected.length} affected inspections`,
      summary.reopenedInspections === expectedAffected.length ? [] : [`Progress reads "${text}".`],
      `Progress reads "${text}".`,
    ),
  );
  return gates;
}

/** The progress wording shown by the Schedule screen for a scoped run (P2RunControls). */
export function recoveryProgressText(run: P2ScheduleRun): string {
  const s = toRunSummary(run);
  return s.reopenedInspections === null ? `${s.decidedInspections} of ${s.totalInspections} inspections decided` : `${s.redecidedInspections} of ${s.reopenedInspections} affected inspections re-decided`;
}

export const hardGatesPassed = (gates: GateResult[]) => gates.filter((g) => g.hard).every((g) => g.status === "PASS");

// ── Q16: data access ─────────────────────────────────────────────────────────

export const WHOLE_DAY_BASELINE_READ = "get_current_assignment_baseline for the whole day";
export const INITIAL_SCOPE_OBSERVATION =
  "Initial-run scope read only. The baseline lookup was unnecessary because all 25 current inspector values were blank; it did not expand the agent scope or expose historical data.";

/**
 * Q16 from the agent's recorded tool reads. In an initial run the agent's
 * scope is every inspection of the day, so a whole-day current-assignment
 * read stays inside that scope; it is recorded as a scope read (with the
 * observation) only when every current inspector value in the run's data is
 * blank, so nothing was exposed. Every other full read fails, and in a
 * scoped recovery a whole-day read always fails.
 */
export function evaluateToolReadGate(
  run: Pick<P2ScheduleRun, "mode" | "revisionScope" | "scheduleDate">,
  toolReads: { available: boolean; detail: string; fullReads: string[] },
  inspections: Pick<P2Inspection, "scheduleDate" | "currentInspectorName">[],
): GateResult {
  const title = "No hidden full-day or full-dataset read";
  if (!toolReads.available) return { id: "Q16", title, hard: true, status: "NOT RUN", detail: toolReads.detail, failures: [] };
  const initial = (run.mode ?? "initial") === "initial" && !run.revisionScope;
  const ofDay = inspections.filter((i) => i.scheduleDate === run.scheduleDate);
  const allBlank = ofDay.length > 0 && ofDay.every((i) => i.currentInspectorName === null);
  const scopeRead = (r: string) => initial && allBlank && r === WHOLE_DAY_BASELINE_READ;
  const failures = toolReads.fullReads.filter((r) => !scopeRead(r));
  const observation = toolReads.fullReads.some(scopeRead)
    ? INITIAL_SCOPE_OBSERVATION.replace("all 25 current", `all ${ofDay.length} current`)
    : undefined;
  return {
    id: "Q16",
    title,
    hard: true,
    status: failures.length ? "FAILED" : "PASS",
    detail: failures.length ? toolReads.detail : observation ? `${observation} (${toolReads.detail.split(".")[0]}.)` : toolReads.detail,
    failures,
    ...(observation ? { observation } : {}),
  };
}
