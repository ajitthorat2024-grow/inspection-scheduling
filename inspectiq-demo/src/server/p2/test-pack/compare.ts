import type { HistoricalRow } from "@/server/p2/test-pack/workbook";
import {
  NOT_COMPARABLE,
  type ComparableDecision,
  type HistoricalComparison,
  type HistoricalComparisonRow,
  type MetricValue,
  type RepeatabilityResult,
  type RunRecord,
} from "@/server/p2/test-pack/results";
import type { P2Inspection, P2InspectorDiscipline, P2InspectorDistrict } from "@/types/p2";
import { hardGatesPassed } from "@/server/p2/test-pack/quality-gates";

/**
 * Reporting-only comparisons. Repeatability compares recorded runs field by
 * field and shows every difference. The historical comparison reads the
 * Historical Baseline here — after the proposal is saved — and never gives it
 * to the scheduling agent. A difference is reported, not judged as wrong.
 */

export const REPEATABILITY_FIELDS = [
  "inspectorId",
  "inspectorName",
  "date",
  "start",
  "end",
  "travelType",
  "travelMinutes",
  "result",
  "reasonCode",
] as const satisfies readonly (keyof ComparableDecision)[];

export function compareRepeatability(runs: RunRecord[]): RepeatabilityResult {
  const nos = [...new Set(runs.flatMap((r) => r.decisions.map((d) => d.inspectionNo)))].sort();
  const lookup = runs.map((r) => new Map(r.decisions.map((d) => [d.inspectionNo, d])));
  const rows = nos.map((no) => {
    const differingFields = REPEATABILITY_FIELDS.flatMap((field) => {
      const values = lookup.map((m) => m.get(no)?.[field] ?? null);
      return new Set(values.map((v) => JSON.stringify(v))).size > 1 ? [{ field, values }] : [];
    });
    const everyRunDecided = lookup.every((m) => m.has(no));
    return {
      inspectionNo: no,
      matches: everyRunDecided && differingFields.length === 0,
      differingFields: everyRunDecided ? differingFields : [...differingFields, { field: "decided", values: lookup.map((m) => (m.has(no) ? "yes" : "no")) }],
    };
  });
  const exactMatches = rows.filter((r) => r.matches).length;
  return {
    runLabels: runs.map((r) => r.label),
    fields: [...REPEATABILITY_FIELDS],
    exactMatches,
    differences: rows.length - exactMatches,
    total: rows.length,
    allHardGatesPassed: runs.every((r) => hardGatesPassed(r.gates)),
    rows,
  };
}

const norm = (s: string | null | undefined) => (s ?? "").trim().replace(/\s+/g, " ").toLowerCase();
const pct = (n: number, d: number) => (d === 0 ? null : Math.round((n / d) * 1000) / 10);
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** A measure over the rows where the historical value exists; none → the client must supply it. */
function measure(results: (boolean | null)[], what: string, field: string): MetricValue {
  const compared = results.filter((r): r is boolean => r !== null);
  const notComparable = results.length - compared.length;
  if (compared.length === 0) {
    return {
      status: "NEEDS CLIENT DATA",
      count: null,
      denominator: 0,
      percent: null,
      notComparable,
      note: `${NOT_COMPARABLE} for all ${results.length} rows. A historical schedule export with ${field} is needed for this comparison.`,
    };
  }
  const count = compared.filter(Boolean).length;
  return {
    status: null,
    count,
    denominator: compared.length,
    percent: pct(count, compared.length),
    notComparable,
    note: `${what} Compared on the ${compared.length} row(s) with a historical ${field}${notComparable ? `; ${notComparable} row(s): ${NOT_COMPARABLE}` : ""}.`,
  };
}

export function compareWithHistorical(input: {
  run: RunRecord;
  historical: HistoricalRow[];
  inspections: P2Inspection[];
  disciplines: P2InspectorDiscipline[];
  districts: P2InspectorDistrict[];
}): HistoricalComparison {
  const { run, historical, inspections, disciplines, districts } = input;
  const decisions = new Map(run.decisions.map((d) => [d.inspectionNo, d]));
  const src = new Map(inspections.map((i) => [i.inspectionNo, i]));

  const rows: HistoricalComparisonRow[] = historical.map((h) => {
    const d = decisions.get(h.inspectionNo);
    const booked = !!d?.inspectorId && !!d.date;
    const hDate = h.historicalScheduleDate ?? null;
    const hStart = h.historicalStartTime ?? null;
    const sameDate = hDate ? booked && d!.date === hDate : null;
    return {
      inspectionNo: h.inspectionNo,
      historicalInspector: h.historicalInspectorName,
      historicalDate: hDate,
      historicalStart: hStart,
      proposedInspector: d?.inspectorName ?? d?.inspectorId ?? null,
      proposedDate: booked ? d!.date : null,
      proposedStart: booked ? d!.start : null,
      result: d?.result ?? "no decision",
      reasonCode: d?.reasonCode ?? null,
      sameInspector: h.historicalInspectorName ? norm(d?.inspectorName) === norm(h.historicalInspectorName) : null,
      sameDate,
      sameStart: hStart ? booked && d!.start === hStart && (hDate ? d!.date === hDate : true) : null,
      // Within 15 minutes of the historical appointment: the same day (when the historical date is known) and |start difference| <= 15.
      within15: hStart ? booked && !!d!.start && Math.abs(minutes(d!.start) - minutes(hStart)) <= 15 && (hDate ? d!.date === hDate : true) : null,
    };
  });

  const booked = run.decisions.filter((d) => d.inspectorId);
  const held = new Set(disciplines.map((d) => `${d.inspectorId}|${d.discipline}`));
  const covers = new Set(districts.map((d) => `${d.inspectorId}|${d.district}`));
  const capable = booked.filter((d) => d.requiredDiscipline && held.has(`${d.inspectorId}|${d.requiredDiscipline}`));
  const inDistrict = booked.filter((d) => covers.has(`${d.inspectorId}|${src.get(d.inspectionNo)?.inspectionDistrict ?? ""}`));
  const agentMeasure = (count: number, of: number, note: string): MetricValue => ({ status: null, count, denominator: of, percent: pct(count, of), notComparable: 0, note });

  const differs = (r: HistoricalComparisonRow) => r.sameInspector === false || r.sameDate === false || r.within15 === false;
  return {
    runLabel: run.label,
    comparedAt: new Date().toISOString(),
    historicalRows: historical.length,
    historicalWithName: historical.filter((h) => h.historicalInspectorName).length,
    sameInspector: measure(rows.map((r) => r.sameInspector), "Proposed inspector is the historical inspector.", "inspector name"),
    sameDate: measure(rows.map((r) => r.sameDate), "Proposed date is the historical date.", "schedule date"),
    sameStart: measure(rows.map((r) => r.sameStart), "Proposed start is the historical start.", "start time"),
    startWithin15: measure(rows.map((r) => r.within15), "Proposed start within 15 minutes of the historical start, same day.", "start time"),
    correctCapability: agentMeasure(capable.length, booked.length, "Booked inspector holds the discipline the agent named (Inspector-Discipline rows)."),
    correctDistrict: agentMeasure(inDistrict.length, booked.length, "Booked inspector's Inspector-District rows include the inspection's district."),
    unassigned: run.decisions.filter((d) => d.result === "unassigned").length,
    needsClarification: run.decisions.filter((d) => d.result === "needs_clarification").length,
    rows,
    topDifferences: rows
      .filter(differs)
      .map((r) => ({
        inspectionNo: r.inspectionNo,
        historicalInspector: r.historicalInspector,
        proposedInspector: r.proposedInspector,
        result: r.result,
        reasonCode: r.reasonCode,
        note: [
          r.sameInspector === false ? "different inspector" : null,
          r.sameDate === false ? `date ${r.proposedDate ?? "none"} vs ${r.historicalDate}` : null,
          r.within15 === false ? `start ${r.proposedStart ?? "none"} vs ${r.historicalStart}` : null,
        ]
          .filter(Boolean)
          .join("; "),
      }))
      .slice(0, 10),
  };
}
