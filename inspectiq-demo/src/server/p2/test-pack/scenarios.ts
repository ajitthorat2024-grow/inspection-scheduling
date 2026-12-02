import { isRemoteInspection } from "@/server/p2/travel-simulation";
import { decisionDate, finalAssignments } from "@/server/p2/test-pack/quality-gates";
import type { TestStatus } from "@/server/p2/test-pack/results";
import { isBookedResult, type P2Inspection, type P2InspectorDiscipline, type P2ProposedAssignment, type P2ScheduleRun } from "@/types/p2";

/**
 * Scenario checks F, G and H, read from a saved initial proposal. They report
 * what the agent decided for the scenario's inspections; they never decide.
 */

export const SCENARIOS = {
  absence: { inspectorId: "HUZARWC", inspectorName: "Chris Huzar", inspectionNos: ["690499", "690567", "704606", "704845", "690585"] },
  routeGap: { inspectorId: "HOWIEDT", fixedInspectionNo: "700336", fixedTime: "10:00", inspectionNos: ["700336", "705492", "705261", "705495", "705103"] },
  skill: { inspectorId: "THORNDM", inspectionNos: ["705060", "705063", "705083", "705562"] },
  sameParcel: { inspectionNos: ["692341", "692342", "705205"] },
  remote: { inspectionNos: ["698334", "695845", "697314", "697236"] },
} as const;

export interface ScenarioResult {
  id: "F01" | "G01" | "H01" | "H02";
  status: TestStatus;
  detail: string;
  evidence: string[];
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

function describe(a: P2ProposedAssignment | undefined, run: P2ScheduleRun): string {
  if (!a) return "no decision";
  if (!isBookedResult(a.result)) return `${a.result}${a.reasonCode ? ` (${a.reasonCode})` : ""}`;
  return `${a.proposedInspectorId} ${decisionDate(a, run)} ${a.startTime}–${a.endTime}, travel ${a.travelMinutesBefore} min (${a.travelType ?? "untyped"}), ${a.reasonCode ?? "no reason code"}`;
}

export function evaluateScenarios(run: P2ScheduleRun, inspections: P2Inspection[], disciplines: P2InspectorDiscipline[]): ScenarioResult[] {
  const assignments = finalAssignments(run);
  const byNo = new Map(assignments.map((a) => [a.inspectionNo, a]));
  const src = new Map(inspections.map((i) => [i.inspectionNo, i]));
  const results: ScenarioResult[] = [];
  const line = (no: string) => `${no}: ${describe(byNo.get(no), run)}`;

  // F — fixed time and route gap.
  {
    const s = SCENARIOS.routeGap;
    const issues: string[] = [];
    const fixed = byNo.get(s.fixedInspectionNo);
    if (!fixed || !isBookedResult(fixed.result) || fixed.startTime !== s.fixedTime) issues.push(`${s.fixedInspectionNo} is not kept at ${s.fixedTime} (${describe(fixed, run)}).`);
    // Who holds the fixed appointment, and what they do before it that day.
    if (fixed && isBookedResult(fixed.result) && fixed.startTime) {
      const holder = fixed.proposedInspectorId;
      const day = decisionDate(fixed, run);
      const before = assignments.filter(
        (a) => isBookedResult(a.result) && a.proposedInspectorId === holder && decisionDate(a, run) === day && a.startTime && minutes(a.startTime) < minutes(fixed.startTime!),
      );
      const travelBegins = minutes(fixed.startTime) - fixed.travelMinutesBefore;
      const moved = s.inspectionNos
        .map((no) => byNo.get(no))
        .filter((a): a is P2ProposedAssignment => !!a && a.result === "rescheduled_next_available");
      const firstOfDay = before.length === 0;
      if (firstOfDay && travelBegins - 8 * 60 >= 20 && moved.length > 0) {
        const recorded = moved.filter((a) => (a.unassignedEvidence?.availableWindowsChecked ?? []).some((w) => w.trim().startsWith(`PRE-FIXED WINDOW ${holder} 08:00-`)));
        if (recorded.length < moved.length) {
          issues.push(`${holder} is free 08:00 until travel to ${s.fixedInspectionNo} begins, yet ${moved.length - recorded.length} scenario item(s) moved to a later day without recording that window.`);
        }
      }
    }
    for (const no of s.inspectionNos) {
      const a = byNo.get(no);
      if (a?.travelType === "same_parcel" && !(src.get(no)?.parcelNumber ?? "").trim()) issues.push(`${no}: same-parcel travel with a blank parcel.`);
    }
    results.push({
      id: "F01",
      status: issues.length ? "FAILED" : "PASS",
      detail: issues.length ? issues.join(" ") : `${s.fixedInspectionNo} kept at ${s.fixedTime}; no later-day move without the earlier window checked.`,
      evidence: s.inspectionNos.map(line),
    });
  }

  // G — skill continuity: booked only to an inspector holding the named discipline.
  {
    const s = SCENARIOS.skill;
    const held = new Set(disciplines.map((d) => `${d.inspectorId}|${d.discipline}`));
    const issues = s.inspectionNos
      .map((no) => byNo.get(no))
      .filter((a): a is P2ProposedAssignment => !!a)
      .filter((a) => isBookedResult(a.result) && (a.requiredDiscipline === "unresolved" || !held.has(`${a.proposedInspectorId}|${a.requiredDiscipline}`)))
      .map((a) => `${a.inspectionNo}: ${a.proposedInspectorId} does not hold "${a.requiredDiscipline}".`);
    const missing = s.inspectionNos.filter((no) => !byNo.has(no)).map((no) => `${no}: no decision.`);
    const all = [...issues, ...missing];
    results.push({
      id: "G01",
      status: all.length ? "FAILED" : "PASS",
      detail: all.length ? all.join(" ") : "Each item is with an inspector holding its discipline, moved safely, or left unresolved with evidence.",
      evidence: s.inspectionNos.map((no) => `${line(no)} — discipline "${byNo.get(no)?.requiredDiscipline ?? "?"}"`),
    });
  }

  // H01 — same parcel.
  {
    const s = SCENARIOS.sameParcel;
    const issues: string[] = [];
    for (const no of s.inspectionNos) {
      const a = byNo.get(no);
      if (!a || !isBookedResult(a.result) || !a.travelFromInspectionNo) continue;
      const from = byNo.get(a.travelFromInspectionNo);
      const fromParcel = src.get(a.travelFromInspectionNo)?.parcelNumber?.trim();
      const toParcel = src.get(no)?.parcelNumber?.trim();
      const consecutiveSameParcel = !!fromParcel && fromParcel === toParcel && from?.proposedInspectorId === a.proposedInspectorId;
      if (consecutiveSameParcel && (a.travelMinutesBefore !== 0 || a.travelType !== "same_parcel")) issues.push(`${no}: follows ${a.travelFromInspectionNo} at the same parcel but has ${a.travelMinutesBefore} min.`);
      if (a.travelType === "same_parcel" && !consecutiveSameParcel) issues.push(`${no}: same-parcel travel without a matching non-empty previous parcel.`);
    }
    const paired = s.inspectionNos.filter((no) => byNo.get(no)?.travelType === "same_parcel");
    results.push({
      id: "H01",
      status: issues.length ? "FAILED" : "PASS",
      detail: issues.length
        ? issues.join(" ")
        : `${paired.length} same-parcel trip(s) at 0 min; no blank parcel treated as the same parcel.${paired.length === 0 ? " (The agent did not place these back to back, so no same-parcel trip arose.)" : ""}`,
      evidence: s.inspectionNos.map((no) => `${line(no)} — parcel ${src.get(no)?.parcelNumber ?? "blank"}`),
    });
  }

  // H02 — remote / LRI.
  {
    const s = SCENARIOS.remote;
    const issues: string[] = [];
    for (const no of s.inspectionNos) {
      const a = byNo.get(no);
      const i = src.get(no);
      if (!a) {
        issues.push(`${no}: no decision.`);
        continue;
      }
      if (!isRemoteInspection(i)) issues.push(`${no}: not recognised as remote/LRI in the source.`);
      if (isBookedResult(a.result) && a.travelMinutesBefore !== 0) issues.push(`${no}: ${a.travelMinutesBefore} min travel.`);
      if (i?.scheduledStartTime) {
        if (!isBookedResult(a.result) || a.startTime !== i.scheduledStartTime) issues.push(`${no}: fixed ${i.scheduledStartTime} not kept (${describe(a, run)}).`);
        else if (decisionDate(a, run) !== run.scheduleDate && !a.unassignedEvidence?.availableWindowsChecked.length) issues.push(`${no}: fixed-time LRI moved to a later day without evidence.`);
      }
    }
    results.push({
      id: "H02",
      status: issues.length ? "FAILED" : "PASS",
      detail: issues.length ? issues.join(" ") : "Remote/LRI at 0 min travel with valid fixed times kept.",
      evidence: s.inspectionNos.map((no) => `${line(no)} — source time ${src.get(no)?.scheduledStartTime ?? "none"}`),
    });
  }
  return results;
}
