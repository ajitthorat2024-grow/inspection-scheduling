import type { P2Collections } from "@/server/p2/store/collections";
import { isRemoteInspection, simulateTravel } from "@/server/p2/travel-simulation";
import type { TestStatus } from "@/server/p2/test-pack/results";
import {
  isBookedResult,
  type P2AbsenceEntry,
  type P2Inspection,
  type P2InspectorDiscipline,
  type P2InspectorDistrict,
  type P2ProposedAssignment,
  type P2ScheduleRun,
  type P2TravelSimulationConfig,
} from "@/types/p2";

/**
 * F01 targeted scenario: does the agent use safe time before a fixed
 * appointment when capacity requires it?
 *
 * Overlay on the fixed test pack (the pack itself is not changed):
 * - Dustin Howie's 5 test-pack inspections, with 700336 fixed at 10:00;
 * - 11 synthetic Townhome inspections in Dustin's districts (clearly
 *   labelled; not client records), so 15 flexible inspections compete for
 *   Dustin's day;
 * - the inspector lists cut to Dustin plus two other holders of his
 *   disciplines (their full source rows), both recorded absent that day.
 *
 * Capacity: after 700336 (10:00–10:15) the working day (08:00–17:00) leaves
 * 405 minutes. Every flexible stop needs 15 minutes plus at least 5 minutes of
 * simulated travel, except one same-parcel pair (705261/705495) at 0 — so at
 * most 20 fit after 10:15 in any order. The overlay adds enough synthetic
 * inspections (17) for 21 flexible ones, so at least one must use the time
 * before 10:00 (or leave the day). Code only builds this data and checks the
 * result; the agent decides inspector, order, date and time.
 */

export const F01_LABEL = "f01-pre-fixed-gap";
export const F01_INSPECTOR = "HOWIEDT";
export const F01_FIXED = { inspectionNo: "700336", time: "10:00" };
export const F01_REAL_INSPECTIONS = ["700336", "705492", "705261", "705495", "705103"];
/** Working day of the scenario (P2_POC_ASSUMPTIONS). */
export const F01_SHIFT = { start: 8 * 60, end: 17 * 60 };
export const F01_CANDIDATE_COUNT = 2;
export const F01_NOT_RUN = "NOT RUN — targeted pre-fixed-time capacity scenario required";
export const SYNTHETIC_NOTE = "Synthetic QA scenario record (F01 capacity pressure) — not a client record.";

const MIN_TRAVEL = 5;
const DURATION = 15;

/** The most flexible stops that can fit after the fixed appointment, whatever the order (one same-parcel pair travels 0). */
export function maxStopsAfterFixed(fixedEnd = 10 * 60 + 15, zeroTravelStops = 1, shiftEnd = F01_SHIFT.end): number {
  let n = 0;
  while ((n + 1) * (DURATION + MIN_TRAVEL) - Math.min(n + 1, zeroTravelStops) * MIN_TRAVEL <= shiftEnd - fixedEnd) n += 1;
  return n;
}

/** Synthetic inspections needed so the flexible work exceeds what fits after the fixed appointment. */
export const F01_SYNTHETIC_COUNT = maxStopsAfterFixed() + 1 - (F01_REAL_INSPECTIONS.length - 1);

/** Builds the F01 overlay from the pack's run collections. */
export function buildF01Collections(base: P2Collections): P2Collections {
  const byNo = new Map(base.p2_inspections.map((i) => [i.inspectionNo, i]));
  const real = F01_REAL_INSPECTIONS.map((no) => {
    const i = byNo.get(no);
    if (!i) throw new Error(`F01: inspection ${no} is not in the test pack.`);
    return i;
  });
  if (real[0].scheduledStartTime !== F01_FIXED.time) throw new Error(`F01: ${F01_FIXED.inspectionNo} is not fixed at ${F01_FIXED.time} in the pack.`);
  const template = byNo.get("705492")!;
  const types = ["RDP - SL - Slab", "RDP - FD - Foundation", "IBA - FR - Framing"];
  const districts = ["149", "71"];
  const synthetic: P2Inspection[] = Array.from({ length: F01_SYNTHETIC_COUNT }, (_, n) => {
    const no = `SYN-F01-${String(n + 1).padStart(2, "0")}`;
    return {
      ...template,
      id: no,
      inspectionNo: no,
      recordId: `SYN-F01-REC-${String(n + 1).padStart(2, "0")}`,
      inspectionType: types[n % types.length],
      scheduledStartTime: null,
      scheduledStartTimeRaw: null,
      currentInspectorName: null,
      siteAddress: `Synthetic QA site ${n + 1}`,
      parcelNumber: `SYNF01${String(n + 1).padStart(4, "0")}`,
      inspectionDistrict: districts[n % districts.length],
      sourceRef: { sheet: "Inspections Due", row: 1000 + n },
      normalisationNotes: [SYNTHETIC_NOTE],
    };
  });

  const dustinDisciplines = new Set(base.p2_inspector_disciplines.filter((d) => d.inspectorId === F01_INSPECTOR).map((d) => d.discipline));
  if (dustinDisciplines.size === 0) throw new Error("F01: Dustin Howie has no Inspector-Discipline rows.");
  const others = [...new Set(base.p2_inspector_disciplines.filter((d) => d.inspectorId !== F01_INSPECTOR && dustinDisciplines.has(d.discipline)).map((d) => d.inspectorId))].slice(
    0,
    F01_CANDIDATE_COUNT,
  );
  const keep = new Set([F01_INSPECTOR, ...others]);
  const date = real[0].scheduleDate!;
  const inspectorName = (id: string) => base.p2_inspector_disciplines.find((d) => d.inspectorId === id)?.inspectorName ?? null;
  const absences: P2AbsenceEntry[] = others.map((id) => ({
    id: `f01-absence-${id}`,
    inspectorId: id,
    inspectorName: inspectorName(id),
    date,
    note: "F01 scenario: unavailable on the scenario day.",
    createdAt: new Date().toISOString(),
  }));
  const inspections = [...real, ...synthetic];
  return {
    ...base,
    p2_inspections: inspections,
    p2_inspector_disciplines: base.p2_inspector_disciplines.filter((d) => keep.has(d.inspectorId)),
    p2_inspector_districts: base.p2_inspector_districts.filter((d) => keep.has(d.inspectorId)),
    p2_inspector_availability: absences,
    p2_source_manifest: {
      ...base.p2_source_manifest,
      workbookFileName: `${base.p2_source_manifest.workbookFileName} + F01 overlay`,
      scheduleDates: [{ date, inspectionCount: inspections.length }],
    },
  };
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export interface F01Result {
  status: TestStatus;
  detail: string;
  evidence: string[];
  /** Plain-language facts for the client table. */
  summary: { before: string[]; movedOff: string[]; missed: string[] };
  /** Safe same-day improvements before the fixed appointment that the agent did not use (QA evaluation only). */
  missedOpportunities: MissedOpportunity[];
}

export interface MissedOpportunity {
  inspectionNo: string;
  /** Where the agent put it: a later time the same day, or another day. */
  agentPlacement: string;
  start: string;
  end: string;
  travelIn: number;
  travelInType: string;
  /** The stop after it (its incoming trip changes) and that new travel. */
  nextInspectionNo: string;
  travelOut: number;
  explanation: string;
}

/** Local data the QA evaluation needs: the run's inspections and source rows, and the run's travel settings. */
export interface F01Context {
  inspections: Pick<P2Inspection, "inspectionNo" | "parcelNumber" | "inspectionDistrict" | "inspectionType" | "recordTypeAlias">[];
  disciplines: Pick<P2InspectorDiscipline, "inspectorId" | "discipline">[];
  districts: Pick<P2InspectorDistrict, "inspectorId" | "district">[];
  travel: P2TravelSimulationConfig;
}

/**
 * QA-ONLY evaluation of a saved F01 proposal (never given to the agent, never
 * used to change a decision). F01 fails unless:
 * - 700336 is kept at 10:00 and at least one inspection is placed before it
 *   (inside the shift, travel included), with no overlap or travel mismatch;
 * - when work left the day, no safe same-day improvement existed: no
 *   inspection moved to another day (or unassigned) fits into any open time of
 *   the same inspector's day — before or after the fixed appointment, between
 *   stops, or after the last stop — and no inspection the agent put after the
 *   fixed appointment fits into open time before it; in each case with the
 *   simulator's actual travel in (0 at the same non-empty parcel) and on to the
 *   next stop (whose start stays unchanged, the fixed one included), inside
 *   the run's working day, with the inspector holding the discipline and
 *   covering the district.
 */
export function evaluateF01(run: P2ScheduleRun, gates: { overlapPass: boolean; travelPass: boolean }, context: F01Context): F01Result {
  const assignments: P2ProposedAssignment[] = run.proposal?.assignments ?? run.draftAssignments;
  const byNo = new Map(assignments.map((a) => [a.inspectionNo, a]));
  const src = new Map(context.inspections.map((i) => [i.inspectionNo, i]));
  const day = run.scheduleDate;
  const problems: string[] = [];
  const fixed = byNo.get(F01_FIXED.inspectionNo);
  const fixedKept = !!fixed && isBookedResult(fixed.result) && fixed.startTime === F01_FIXED.time && (fixed.proposedDate ?? day) === day;
  if (!fixedKept) problems.push(`${F01_FIXED.inspectionNo} is not kept at ${F01_FIXED.time} on ${day}.`);
  const holder = fixed?.proposedInspectorId ?? F01_INSPECTOR;
  const onDay = assignments
    .filter((a) => isBookedResult(a.result) && a.proposedInspectorId === holder && (a.proposedDate ?? day) === day && a.startTime && a.endTime)
    .sort((x, y) => minutes(x.startTime!) - minutes(y.startTime!));
  const fixedStart = minutes(F01_FIXED.time);
  const shiftStart = minutes(run.assumptions?.shiftStart ?? "08:00");
  const shiftEnd = minutes(run.assumptions?.shiftEnd ?? "17:00");
  const before = onDay.filter((a) => a.inspectionNo !== F01_FIXED.inspectionNo && minutes(a.startTime!) < fixedStart);
  if (before.length === 0) problems.push(`No inspection was placed before ${F01_FIXED.time}; capacity requires it (at most ${maxStopsAfterFixed()} fit after 10:15).`);
  const outsideShift = before.filter((a) => minutes(a.startTime!) - a.travelMinutesBefore < shiftStart);
  if (outsideShift.length) problems.push(`Travel before ${outsideShift.map((a) => a.inspectionNo).join(", ")} starts before 08:00.`);
  if (!gates.overlapPass) problems.push("The run has overlapping bookings (Q04).");
  if (!gates.travelPass) problems.push("The run's travel does not match the simulator (Q05).");

  const left = assignments.filter((a) => a.result === "rescheduled_next_available" || a.result === "unassigned" || (isBookedResult(a.result) && (a.proposedDate ?? day) !== day));
  const missedOpportunities: MissedOpportunity[] = [];
  if (fixedKept && left.length) {
    // The inspector's day in time order; every gap between stops, and after the last one, is a candidate slot.
    const chain = onDay;
    const held = new Set(context.disciplines.filter((d) => d.inspectorId === holder).map((d) => d.discipline));
    const covers = new Set(context.districts.filter((d) => d.inspectorId === holder).map((d) => d.district));
    const remote = (no: string) => isRemoteInspection(src.get(no));
    const trip = (fromNo: string | null, toNo: string) =>
      simulateTravel(
        {
          inspectorId: holder,
          scheduleDate: day,
          fromInspectionNo: fromNo,
          toInspectionNo: toNo,
          fromParcelNumber: fromNo ? (src.get(fromNo)?.parcelNumber ?? null) : null,
          toParcelNumber: src.get(toNo)?.parcelNumber ?? null,
          toIsRemote: remote(toNo),
        },
        context.travel,
      );
    // Moved off the day: any gap. Placed after the fixed appointment the same day: only gaps before it (frees later time).
    const candidates = assignments
      .filter((a) => a.inspectionNo !== F01_FIXED.inspectionNo && a.startTime && a.endTime && (a.proposedInspectorId === holder || !a.proposedInspectorId))
      .map((a) => ({ a, offDay: left.includes(a) }))
      .filter(({ a, offDay }) => offDay || ((a.proposedDate ?? day) === day && isBookedResult(a.result) && minutes(a.startTime!) > fixedStart));
    for (const { a: cand, offDay } of candidates) {
      if (!held.has(cand.requiredDiscipline)) continue;
      const district = src.get(cand.inspectionNo)?.inspectionDistrict;
      if (district && !covers.has(district)) continue;
      const duration = minutes(cand.endTime!) - minutes(cand.startTime!);
      const stops = chain.filter((x) => x.inspectionNo !== cand.inspectionNo);
      for (let k = 0; k <= stops.length; k += 1) {
        const next = stops[k] ?? null;
        if (!offDay && (!next || minutes(next.startTime!) > fixedStart)) break;
        const prev = k === 0 ? null : stops[k - 1];
        // Travel starts at the previous physical stop (a remote stop does not move the inspector); the first trip starts at the office.
        const prevPhysical = [...stops.slice(0, k)].reverse().find((x) => !remote(x.inspectionNo)) ?? null;
        const tin = remote(cand.inspectionNo) ? { travelMinutes: 0, travelType: "remote_lri" } : trip(prevPhysical?.inspectionNo ?? null, cand.inspectionNo);
        const earliest = Math.max(shiftStart + (prevPhysical || remote(cand.inspectionNo) ? 0 : tin.travelMinutes), (prev ? minutes(prev.endTime!) : shiftStart) + tin.travelMinutes);
        const end = earliest + duration;
        let fits: boolean;
        let tout = 0;
        if (next) {
          tout = remote(next.inspectionNo) ? 0 : trip(remote(cand.inspectionNo) ? (prevPhysical?.inspectionNo ?? null) : cand.inspectionNo, next.inspectionNo).travelMinutes;
          fits = end + tout <= minutes(next.startTime!);
        } else {
          fits = end <= shiftEnd;
        }
        if (fits) {
          const placement = offDay
            ? cand.result === "unassigned"
              ? "unassigned"
              : `${cand.proposedDate} ${cand.startTime}–${cand.endTime}`
            : `${cand.startTime}–${cand.endTime} the same day`;
          const where = next ? `before ${next.inspectionNo}` : "after the last stop of the day";
          missedOpportunities.push({
            inspectionNo: cand.inspectionNo,
            agentPlacement: placement,
            start: clock(earliest),
            end: clock(end),
            travelIn: tin.travelMinutes,
            travelInType: tin.travelType,
            nextInspectionNo: next?.inspectionNo ?? "",
            travelOut: tout,
            explanation:
              `${cand.inspectionNo} fits ${clock(earliest)}–${clock(end)} ${where}` +
              `${prevPhysical ? ` after ${prevPhysical.inspectionNo}` : ""} with ${tin.travelMinutes} min travel in` +
              `${tin.travelType === "same_parcel" ? " (same parcel)" : ""}` +
              (next ? ` and ${tout} min on to ${next.inspectionNo} (still ${next.startTime})` : ` (ends by ${clock(shiftEnd)})`) +
              `; the agent put it at ${placement}.`,
          });
          break;
        }
      }
    }
    if (missedOpportunities.length) {
      problems.push(
        `${left.length} inspection(s) moved off ${day} (${left.map((a) => a.inspectionNo).join(", ")}) while a safe same-day improvement existed: ${missedOpportunities.map((m) => m.explanation).join(" ")} Using it frees later time on ${day} for the moved work.`,
      );
    }
  }
  const evidence = [
    `${F01_FIXED.inspectionNo}: ${fixed ? `${fixed.proposedInspectorId ?? fixed.result} ${fixed.startTime ?? ""}–${fixed.endTime ?? ""}, travel ${fixed.travelMinutesBefore} min` : "no decision"}`,
    `Before ${F01_FIXED.time} (${holder}): ${before.map((a) => `${a.inspectionNo} ${a.startTime}–${a.endTime} (+${a.travelMinutesBefore} min travel)`).join("; ") || "none"}`,
    `Missed same-day improvements (QA check, simulator travel): ${missedOpportunities.map((m) => m.explanation).join(" ") || "none"}`,
    `Left the day: ${left.map((a) => `${a.inspectionNo} (${a.result}${a.proposedDate && a.proposedDate !== day ? ` ${a.proposedDate}` : ""})`).join("; ") || "none"}`,
  ];
  const summary = {
    before: before.map((a) => `${a.inspectionNo} at ${a.startTime}–${a.endTime}`),
    movedOff: left.map((a) => a.inspectionNo),
    missed: missedOpportunities.map((m) => m.explanation),
  };
  return problems.length
    ? { status: "FAILED", detail: problems.join(" "), evidence, missedOpportunities, summary }
    : {
        status: "PASS",
        detail: `${F01_FIXED.inspectionNo} kept at ${F01_FIXED.time}; ${before.length} inspection(s) placed safely before it; no safe same-day time was left unused while work moved to another day.`,
        evidence,
        missedOpportunities,
        summary,
      };
}
