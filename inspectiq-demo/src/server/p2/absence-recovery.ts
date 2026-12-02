import { approvalBlockSummary, buildInterventionQueue, INTERVENTION_PAGE_ENABLED, openInterventionCount } from "@/features/p2/interventions";
import { schedulingWindow } from "@/server/p2/business-days";
import { P2InputError, type P2Repository } from "@/server/p2/repository-core";
import { isTechnicalTestDecision, type P2AbsenceEntry, type P2ProposedAssignment, type P2ScheduleProposal } from "@/types/p2";

/**
 * Whether an absence recovery can start, and exactly what it would reopen.
 * Storage lookups only: it finds the approved proposal, the recorded
 * absences, and the approved bookings held by an inspector on a day they are
 * absent. It makes no scheduling decision.
 *
 * An absence recovery runs only when all three are true:
 *  1. a supervisor-approved proposal exists for the schedule date;
 *  2. an absence is recorded for an inspector (on the schedule date, or on a
 *     later business day where the approved proposal books them);
 *  3. that inspector holds one or more bookings in the approved proposal on the absent day.
 */
export interface P2AbsenceRecoveryStatus {
  scheduleDate: string;
  ready: boolean;
  /** Why it cannot start; null when ready. */
  blockedReason: string | null;
  approved: { runId: string; approvedAt: string; technicalTest: boolean } | null;
  /**
   * The proposal the affected counts come from: the approved one when there is
   * one, otherwise the latest finalised proposal (shown so the supervisor sees
   * the impact before approving; recovery still needs the approval).
   */
  countedFrom: { runId: string; approved: boolean } | null;
  /** Recorded absences for the schedule date and its search window, each with the proposal's inspections it affects. */
  absences: {
    inspectorId: string;
    inspectorName: string | null;
    date: string;
    affectedInspectionNos: string[];
    /**
     * Already dealt with: a completed absence recovery covered this inspector and
     * the proposal now gives them no work that day. The absence stays recorded
     * (later runs still exclude them); the portal just stops listing it.
     */
    handled: boolean;
  }[];
  /** Every approved inspection that would be reopened (in POC scope). */
  affectedInspectionNos: string[];
}

export const NO_APPROVED_PROPOSAL = "Approve an initial proposal before testing absence recovery.";

/** Approved bookings whose inspector is recorded absent on that booking's day. */
export function affectedByAbsence(
  baseline: Pick<P2ScheduleProposal, "assignments">,
  absences: Pick<P2AbsenceEntry, "inspectorId" | "date">[],
  scheduleDate: string,
): P2ProposedAssignment[] {
  const absentOn = new Set(absences.map((a) => `${a.inspectorId}|${a.date}`));
  return baseline.assignments.filter(
    (a) =>
      (a.result === "assigned" || a.result === "rescheduled_next_available") &&
      a.proposedInspectorId !== null &&
      absentOn.has(`${a.proposedInspectorId}|${a.proposedDate ?? scheduleDate}`),
  );
}

export async function getAbsenceRecoveryStatus(repository: P2Repository, scheduleDate: string): Promise<P2AbsenceRecoveryStatus> {
  const windowDays = new Set([scheduleDate, ...schedulingWindow(scheduleDate).searchDays]);
  const [approved, latestCompleted, allAbsences, scope, decisions, runs] = await Promise.all([
    repository.getLatestApprovedRun(scheduleDate),
    // A rejected proposal is not current: counts come from the approved one, else the current (pending) one.
    repository.getCurrentProposalRun(scheduleDate),
    repository.listAbsences(),
    repository.getActivePocScope(),
    repository.listDecisions(),
    repository.listRuns(scheduleDate),
  ]);
  // Inspector/day absences a completed absence recovery has already re-planned.
  const recovered = new Set(
    runs
      .filter((r) => r.state === "completed" && r.proposal && r.revisionScope?.kind === "absence")
      .flatMap((r) => r.absenceEntries.filter((a) => r.revisionScope!.absentInspectorIds.includes(a.inspectorId)).map((a) => `${a.inspectorId}|${a.date}`)),
  );
  const absences = allAbsences.filter((a) => windowDays.has(a.date));
  const excluded = new Set((scope?.exclusions ?? []).map((e) => e.inspectionNo));
  // Count from the approved proposal; without one, from the latest finalised proposal so the impact is visible before approval.
  const countedRun = approved?.run ?? latestCompleted ?? null;
  const baseline = countedRun?.proposal ?? null;

  const perAbsence = absences.map((a) => {
    const affected = baseline
      ? affectedByAbsence(baseline, [a], scheduleDate)
          .map((x) => x.inspectionNo)
          .filter((no) => !excluded.has(no))
      : [];
    return {
      inspectorId: a.inspectorId,
      inspectorName: a.inspectorName,
      date: a.date,
      affectedInspectionNos: affected,
      handled: affected.length === 0 && recovered.has(`${a.inspectorId}|${a.date}`),
    };
  });
  const affectedInspectionNos = [...new Set(perAbsence.flatMap((a) => a.affectedInspectionNos))];

  const latest = approved ? decisions.find((d) => d.runId === approved.run.runId) : undefined;
  const blockedReason = !approved
    ? NO_APPROVED_PROPOSAL
    : perAbsence.every((a) => a.handled)
      ? // Nobody recorded, or every recorded absence was already re-planned by a completed recovery.
        `No inspector is waiting for absence recovery on ${scheduleDate}. Mark an inspector absent first.`
      : affectedInspectionNos.length === 0
        ? "The inspector marked absent has no assigned inspections in the approved proposal, so there is nothing to recover."
        : null;

  return {
    scheduleDate,
    ready: blockedReason === null,
    blockedReason,
    approved: approved
      ? { runId: approved.run.runId, approvedAt: approved.approvedAt, technicalTest: latest ? isTechnicalTestDecision(latest) : false }
      : null,
    countedFrom: countedRun ? { runId: countedRun.runId, approved: approved !== null } : null,
    absences: perAbsence,
    affectedInspectionNos,
  };
}

/** The finalised proposal already saved for a date, with its counts — so the portal does not re-plan the day by accident. */
export interface P2ExistingProposal {
  runId: string;
  createdAt: string;
  approved: boolean;
  assigned: number;
  unassigned: number;
  needsClarification: number;
  /** Open Intervention Required items: while any are open, approval is blocked. */
  openInterventions?: number;
  /** Why approval is blocked (by category), when it is. */
  approvalBlockedMessage?: string | null;
}

export async function getExistingProposal(repository: P2Repository, scheduleDate: string): Promise<P2ExistingProposal | null> {
  // The current proposal: a rejected one no longer awaits approval, so the screen falls back to the approved schedule.
  const [run, approved] = await Promise.all([repository.getCurrentProposalRun(scheduleDate), repository.getLatestApprovedRun(scheduleDate)]);
  if (!run?.proposal) return null;
  const count = (result: string) => run.proposal!.assignments.filter((a) => a.result === result).length;
  return {
    runId: run.runId,
    createdAt: run.createdAt,
    approved: approved?.run.runId === run.runId,
    assigned: count("assigned") + count("rescheduled_next_available"),
    unassigned: count("unassigned"),
    needsClarification: count("needs_clarification"),
    ...(await (async () => {
      if (!INTERVENTION_PAGE_ENABLED) return { openInterventions: 0, approvalBlockedMessage: null };
      const items = buildInterventionQueue(await repository.interventionFacts(run));
      return { openInterventions: openInterventionCount(items), approvalBlockedMessage: approvalBlockSummary(items)?.message ?? null };
    })()),
  };
}

/**
 * A full-day initial schedule is refused while a finalised proposal exists for
 * the date, unless the supervisor explicitly asks to re-plan the whole day.
 */
export async function assertInitialScheduleAllowed(repository: P2Repository, scheduleDate: string, replan: boolean): Promise<void> {
  if (replan) return;
  const existing = await getExistingProposal(repository, scheduleDate);
  if (existing) {
    throw new P2InputError(
      `A proposal already exists for ${scheduleDate} (run ${existing.runId}: ${existing.assigned} assigned). Review or approve it; re-planning the whole day must be requested explicitly.`,
    );
  }
}

