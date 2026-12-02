import ExcelJS from "exceljs";
import type { ReferenceFile } from "@/server/p2/test-pack/qa-reference";
import type { ComparableDecision, EvidenceResults, RunRecord } from "@/server/p2/test-pack/results";

/**
 * The client-facing test-case table: exactly TC-01 to TC-32, eight columns.
 * Descriptions and expected results are the client's; Actual Result and
 * Status come only from recorded evidence in the results file. Without
 * current evidence a case is "Not run on current P2 test pack." / Not Run.
 */

export const CLIENT_COLUMNS = [
  "Test Case ID",
  "Category",
  "Priority",
  "Test Description",
  "Test Data / Sample Example",
  "Expected Result",
  "Actual Result",
  "Status",
] as const;

export type ClientStatus = "Pass" | "Fail" | "Not Run" | "Pending Approval" | "Needs Client Clarification";
export const CLIENT_STATUSES: readonly ClientStatus[] = ["Pass", "Fail", "Not Run", "Pending Approval", "Needs Client Clarification"];

export interface ClientTestCase {
  id: string;
  category: string;
  priority: "High" | "Medium";
  description: string;
  testData: string;
  expected: string;
  actual: string;
  status: ClientStatus;
}

type Definition = Omit<ClientTestCase, "actual" | "status">;

export const CLIENT_TEST_CASES: Definition[] = [
  { id: "TC-01", category: "P1 - Discipline Match", priority: "High", description: "Every Inspection Team maps to a valid discipline row.", testData: "Current assignment logic and supported inspection teams.", expected: "All supported teams found in mapper; none blank." },
  { id: "TC-02", category: "P2 - Time / Capacity", priority: "High", description: "All inspections and travel remain within the 08:00 AM–05:00 PM shift.", testData: "25-inspection test pack.", expected: "No travel, inspection start, or inspection end outside shift." },
  { id: "TC-03", category: "P2 - Time / Capacity", priority: "High", description: "Per-inspector daily capacity remains within the permitted working day.", testData: "25-inspection test pack.", expected: "Confirm whether travel counts within the 08:00 AM–05:00 PM daily capacity before this test can pass." },
  { id: "TC-04", category: "P2 - Time / Capacity", priority: "High", description: "No overlapping slots for the same inspector.", testData: "25-inspection test pack.", expected: "No overlaps, including travel and inspection time." },
  { id: "TC-05", category: "P2 - Time / Capacity", priority: "High", description: "Capacity boundary: overflow beyond shift goes to next available day or Unassigned, never past 05:00 PM.", testData: "Capacity pressure scenario.", expected: "No inspection or travel extends after 05:00 PM." },
  { id: "TC-06", category: "P2 - Time / Capacity", priority: "High", description: "Each inspection duration is exactly 15 minutes.", testData: "Scheduled/proposed inspection rows.", expected: "Every inspection duration is 15 minutes." },
  { id: "TC-07", category: "P3 - District", priority: "Medium", description: "In-district inspectors full: do not automatically assign another district.", testData: "District capacity-pressure scenario.", expected: "Leave Unassigned and highlight to supervisor with reason and evidence." },
  { id: "TC-08", category: "P3 - District", priority: "High", description: "Capability and safe capacity always take priority over district.", testData: "Matching and non-matching inspector candidates.", expected: "Never use district preference to override required discipline or safe capacity." },
  { id: "TC-09", category: "P3 - District", priority: "Medium", description: "Compare agent proposal with legacy first-match logic.", testData: "Historical/manual assignment data where available.", expected: "Differences are reported with reason; comparison is for review, not an exact benchmark." },
  { id: "TC-10", category: "P4 - Travel Time", priority: "High", description: "Same non-empty ParcelNumber, same inspector, same date, consecutive physical inspections: travel equals zero.", testData: "Same-parcel pair 692341 → 692342.", expected: "Travel time is 0 minutes." },
  { id: "TC-11", category: "P4 - Travel Time", priority: "High", description: "Different parcels never receive travel below 5 minutes.", testData: "Simulated physical travel.", expected: "All different-parcel physical travel is at least 5 minutes." },
  { id: "TC-12", category: "P4 - Travel Time", priority: "High", description: "Simulated travel never exceeds 45 minutes.", testData: "Simulated physical travel.", expected: "All physical travel is 45 minutes or less." },
  { id: "TC-13", category: "P4 - Travel Time", priority: "High", description: "Travel time is variable, not a fixed 30 minutes.", testData: "Multiple physical travel pairs.", expected: "Values vary using the configured POC distribution." },
  { id: "TC-14", category: "P4 - Travel Time", priority: "Medium", description: "Confirm whether travel A→B must equal travel B→A.", testData: "Same two parcels in opposite order.", expected: "Needs client clarification. Directional travel may differ in a real routing service." },
  { id: "TC-15", category: "P4 - Travel Time", priority: "Medium", description: "No avoidable travel or safe unused time gap remains when work is moved to another day.", testData: "F01 fixed-time capacity scenario.", expected: "Agent uses safe same-day capacity before moving work to another day." },
  { id: "TC-16", category: "Completeness & Data Integrity", priority: "High", description: "No duplicate InspectionNo.", testData: "Current test-pack inspection input.", expected: "Zero duplicate InspectionNo values." },
  { id: "TC-17", category: "Completeness & Data Integrity", priority: "High", description: "Required scheduling fields are populated for booked rows.", testData: "Proposed, approved, rescheduled, unassigned, and needs-clarification rows.", expected: "Assigned/proposed rows have InspectorID, Name, Date, Start, End, and Status. Unresolved rows have a reason." },
  { id: "TC-18", category: "Completeness & Data Integrity", priority: "Medium", description: "Schedule status correctly reflects approval state.", testData: "Pending and approved proposal export/calendar.", expected: "Pending: Proposed – awaiting supervisor approval. Approved: Scheduled." },
  { id: "TC-19", category: "Reschedule", priority: "Medium", description: "Inspector absent: only affected inspections are reconsidered; others remain unchanged.", testData: "Approved initial proposal plus recorded inspector absence.", expected: "Affected items go to safe same-discipline peers, next available day, or Unassigned with reason. Unrelated items remain unchanged." },
  { id: "TC-20", category: "Data Sanctity", priority: "High", description: "Validate missing, blank, spaces-only, special-character-only, and unknown values in scheduling input.", testData: "Records with missing/invalid RecordType, Team, InspectionType, District, ParcelNumber, InspectorID, or date/time.", expected: "Invalid records are not silently scheduled. They are rejected or marked Needs Clarification with a clear supervisor action." },
  { id: "TC-21", category: "Data Sanctity", priority: "High", description: "Validate RecordType, Team, and required discipline mapping.", testData: "Valid and invalid RecordType/Team combinations.", expected: "Valid combinations map to a known discipline. Unknown or blank combinations are not scheduled and show the missing/unknown value." },
  { id: "TC-22", category: "Capability Match", priority: "High", description: "Inspection type has exactly one eligible inspector capability match.", testData: "One inspection and one qualified inspector.", expected: "Assign the qualified inspector if time, travel, district, and shift allow." },
  { id: "TC-23", category: "Capability Match", priority: "High", description: "Inspection type has multiple eligible inspector capability matches.", testData: "One inspection and two or more qualified inspectors.", expected: "Choose a safe same-district candidate with minimum impact to the current schedule. Record the capability, district, travel, and schedule-impact reason." },
  { id: "TC-24", category: "Capability Match", priority: "High", description: "Inspection type exists but no inspector has the required capability.", testData: "One inspection with a discipline no available inspector holds.", expected: "Leave Unassigned and highlight to supervisor. Do not assign an unqualified inspector." },
  { id: "TC-25", category: "Duration and Working Hours", priority: "High", description: "Duration plus travel fits within the 08:00 AM–05:00 PM working day.", testData: "Inspections near shift start and shift end.", expected: "No travel or inspection occurs before 08:00 AM or after 05:00 PM." },
  { id: "TC-26", category: "District and Parcel", priority: "High", description: "Inspection has no District code.", testData: "Inspection with blank or unknown District.", expected: "Do not schedule. Show `District missing — supervisor action required.`" },
  { id: "TC-27", category: "District and Parcel", priority: "High", description: "No safe same-district inspector is available, but a qualified out-of-district inspector is available.", testData: "One inspection, same-district candidates unavailable/full, one qualified out-of-district candidate available.", expected: "Leave Unassigned and show `No safe same-district inspector available — supervisor action required.` Do not automatically assign another district." },
  { id: "TC-28", category: "Travel Time", priority: "High", description: "Same inspector, same non-empty ParcelNumber, same day, consecutive physical inspections.", testData: "Two inspections at the same parcel.", expected: "Travel time is 0 minutes." },
  { id: "TC-29", category: "Travel Time and Minimal Impact", priority: "Medium", description: "Three eligible same-district inspectors have equal travel time to the new parcel.", testData: "Three qualified candidates with equal simulated travel.", expected: "Choose the inspector causing the least impact to existing approved/proposed work. If impact is also equal, record the tie and use a stable documented choice." },
  { id: "TC-30", category: "Travel Time and Minimal Impact", priority: "High", description: "Two eligible same-district inspectors have different travel time to the new parcel.", testData: "Two qualified, safe candidates with unequal travel values.", expected: "Choose the inspector with lower safe travel time, unless that choice causes greater impact to the current schedule. Record the decision reason." },
  { id: "TC-31", category: "Reschedule and Availability", priority: "High", description: "Original inspector is absent. No safe qualified same-district inspector is available for the first three business days. A safe qualified inspector becomes available on the fourth business day.", testData: "One affected inspection; original inspector absent on day 1; all qualified same-district candidates unavailable on days 1–3; one qualified same-district candidate available on day 4.", expected: "Do not assign an absent or unavailable inspector. Assign on the fourth business day at the original requested time where safe. If the original time is unsafe, use another safe time on day 4 and explain why." },
  { id: "TC-32", category: "Reschedule and Availability", priority: "High", description: "Multiple inspectors become absent one after another. The agent must not assign any inspector who is absent on that specific date.", testData: "Original inspector A absent on day 1; candidate B absent on day 1 or later relevant day; other qualified same-district availability varies by date.", expected: "Follow the ordered recovery sequence, preserve unaffected work, never select an absent inspector, and use the first safe option. If none exists across five business days, leave Unassigned with no speculative AI suggestion." },
];

export const NOT_RUN_TEXT = "Not run on current P2 test pack.";
export const TC03_CLARIFICATION = "Confirm whether travel time counts within the 08:00 AM–05:00 PM daily capacity.";
export const TC08_NOT_RUN = "Not run on current P2 test pack. No district-pressure scenario has yet proved that capability and safe capacity override district.";
export const TC14_CLARIFICATION = "Needs client clarification: in a real routing service travel A→B may differ from B→A, so equal travel in both directions is not assumed as a POC requirement.";

const DAY_START = 8 * 60;
const DAY_END = 17 * 60;
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const clock12 = (m: number) => {
  const h = Math.floor(m / 60);
  return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const booked = (d: ComparableDecision) => !!d.inspectorId && !!d.start && !!d.end;

function checkStatus(results: EvidenceResults, id: string) {
  return results.checks.find((c) => c.id === id)?.status ?? "NOT RUN";
}

function gate(run: RunRecord | undefined, id: string) {
  return run?.gates.find((g) => g.id === id)?.status;
}

/** Builds TC-01 to TC-19 from the results file (and the QA reference, for TC-01). */
export function buildClientTestCases(results: EvidenceResults, reference: ReferenceFile | null): ClientTestCase[] {
  const initial = results.runs.find((r) => r.label === "initial" && r.metrics.state === "completed");
  const f01 = results.runs.find((r) => r.label === "f01-pre-fixed-gap" && r.metrics.state === "completed");
  const out = new Map<string, { actual: string; status: ClientStatus }>();
  const set = (id: string, status: ClientStatus, actual: string) => out.set(id, { status, actual });
  const runName = (r: RunRecord) => `run ${r.metrics.runId}`;

  // TC-01 — client-logic reference disciplines (QA only) and the agent's disciplines compared with it.
  if (reference) {
    const teams = new Set(reference.entries.map((e) => e.inspectionTeam).filter(Boolean));
    const blank = reference.entries.filter((e) => !e.expectedDiscipline).length;
    const g02 = results.checks.find((c) => c.id === "G02");
    const compared = results.referenceDisciplines?.rows.filter((r) => r.disciplineMatches !== null) ?? [];
    const matched = compared.filter((r) => r.disciplineMatches && r.inspectorHoldsExpected !== false).length;
    const agentPart = g02 && g02.status !== "NOT RUN" && compared.length ? ` The agent's discipline matched the client logic for ${matched} of ${compared.length} inspections, each booked with an inspector holding it.` : "";
    const status: ClientStatus = blank > 0 || g02?.status === "FAILED" ? "Fail" : g02?.status === "NEEDS CLIENT DATA" ? "Needs Client Clarification" : "Pass";
    set("TC-01", status, `All ${teams.size} Inspection Teams in the ${reference.entries.length}-inspection test pack map to a discipline under the client's assignment logic; ${blank} blank.${agentPart}`);
  }

  // TC-02 — every booking and its travel inside 08:00 AM–05:00 PM.
  if (initial) {
    const b = initial.decisions.filter(booked);
    const outside = b.filter((d) => minutes(d.start!) - (d.travelMinutes ?? 0) < DAY_START || minutes(d.end!) > DAY_END);
    const earliest = Math.min(...b.map((d) => minutes(d.start!) - (d.travelMinutes ?? 0)));
    const latest = Math.max(...b.map((d) => minutes(d.end!)));
    set(
      "TC-02",
      outside.length ? "Fail" : "Pass",
      outside.length
        ? `${outside.length} booking(s) outside 08:00 AM–05:00 PM: ${outside.map((d) => d.inspectionNo).join(", ")}.`
        : `Initial 25-inspection run: all ${b.length} bookings and their travel are within the shift (earliest travel starts ${clock12(earliest)}, latest inspection ends ${clock12(latest)}).${repeatabilityNote(results)}`,
    );
  }

  set("TC-03", "Needs Client Clarification", TC03_CLARIFICATION);

  // TC-04 — overlap guardrail on the recorded runs.
  const overlapRuns = [initial, f01].filter((r): r is RunRecord => !!r);
  if (overlapRuns.length) {
    const failed = overlapRuns.filter((r) => gate(r, "Q04") !== "PASS");
    set(
      "TC-04",
      failed.length ? "Fail" : "Pass",
      failed.length
        ? `Overlap found in ${failed.map(runName).join(", ")}.`
        : `No overlapping travel or inspection time for any inspector: ${overlapRuns.map((r) => `${r.decisions.filter(booked).length} bookings (${r.label === "initial" ? "25-inspection test pack" : "capacity scenario"})`).join("; ")}.`,
    );
  }

  // TC-05 — the capacity-pressure scenario: nothing after 05:00 PM; overflow goes to another day or Unassigned.
  if (f01) {
    const day = f01.metrics.scheduleDate;
    const onDay = f01.decisions.filter((d) => booked(d) && d.date === day);
    const late = f01.decisions.filter((d) => booked(d) && minutes(d.end!) > DAY_END);
    const overflow = f01.decisions.filter((d) => d.result === "rescheduled_next_available" || d.result === "unassigned");
    const latest = onDay.length ? Math.max(...onDay.map((d) => minutes(d.end!))) : null;
    const initialLate = initial?.decisions.some((d) => booked(d) && minutes(d.end!) > DAY_END) ?? false;
    set(
      "TC-05",
      late.length || initialLate ? "Fail" : "Pass",
      late.length
        ? `${late.length} inspection(s) end after 05:00 PM: ${late.map((d) => d.inspectionNo).join(", ")}.`
        : `Capacity scenario (${f01.decisions.length} inspections): ${onDay.length} booked on the day, the last ending ${latest === null ? "—" : clock12(latest)}; ${overflow.length} overflowed to the next business day or Unassigned; none after 05:00 PM.${
            initial && initial.decisions.some((d) => booked(d) && minutes(d.end!) > DAY_END) ? " The 25-inspection run has work after 05:00 PM." : initial ? " The 25-inspection run also has no work after 05:00 PM." : ""
          }`,
    );
  }

  // TC-06 — inspection durations.
  const durationRuns = [initial, f01].filter((r): r is RunRecord => !!r);
  if (durationRuns.length) {
    const rows = durationRuns.flatMap((r) => r.decisions.filter(booked));
    const wrong = rows.filter((d) => minutes(d.end!) - minutes(d.start!) !== 15);
    set("TC-06", wrong.length ? "Fail" : "Pass", wrong.length ? `${wrong.length} booking(s) not 15 minutes: ${wrong.map((d) => d.inspectionNo).join(", ")}.` : `All ${rows.length} scheduled/proposed inspections are exactly 15 minutes.`);
  }

  // TC-07 / TC-08 — the district-pressure scenario only (earlier runs are not proof under the confirmed district policy).
  const district = results.districtSummary;
  if (district) {
    const scope = `District-pressure scenario (705060, 705063; district ${district.district}; in-district holders ${district.inDistrictQualified.join(", ")} unavailable across the five-business-day window; out-of-district holders ${district.outOfDistrictQualified.join(", ")} and in-district non-holder ${district.inDistrictUnqualified.join(", ")} available)`;
    set("TC-07", district.tc07.status === "PASS" ? "Pass" : "Fail", `${scope}: ${district.tc07.detail}`);
    set("TC-08", district.tc08.status === "PASS" ? "Pass" : "Fail", `${scope}: ${district.tc08.detail}`);
  } else {
    set("TC-08", "Not Run", TC08_NOT_RUN);
  }

  // TC-09 — comparison with the client's manual (legacy) assignment.
  if (results.historical) {
    const h = results.historical;
    const part = (label: string, m: typeof h.sameInspector) => (m.denominator ? `${label} ${m.count}/${m.denominator}` : `${label}: not comparable`);
    set(
      "TC-09",
      "Pass",
      `Reported for review: ${[part("same inspector", h.sameInspector), part("same date", h.sameDate), part("same start time", h.sameStart)].join(", ")}; each difference listed with the agent's reason code. Blank historical values are shown as not comparable.`,
    );
  }

  // TC-10 to TC-13 — simulated travel.
  const travelRuns = [initial, f01].filter((r): r is RunRecord => !!r);
  if (initial) {
    const d = new Map(initial.decisions.map((x) => [x.inspectionNo, x]));
    const a = d.get("692341");
    const b = d.get("692342");
    const zero = !!a && !!b && a.inspectorId === b.inspectorId && a.date === b.date && b.travelType === "same_parcel" && b.travelMinutes === 0;
    set(
      "TC-10",
      zero ? "Pass" : a && b ? "Fail" : "Not Run",
      zero
        ? `692342 follows 692341 (same parcel, same inspector ${b!.inspectorId}, same day): travel 0 minutes.`
        : a && b
          ? `692341 → 692342 were not booked consecutively with 0 travel (${b.inspectorId ?? b.result}, ${b.travelMinutes ?? "—"} min).`
          : NOT_RUN_TEXT,
    );
  }
  const simulated = travelRuns.flatMap((r) => r.decisions.filter((x) => booked(x) && x.travelType === "simulated").map((x) => x.travelMinutes ?? 0));
  const localSimulator = checkStatus(results, "A12") === "PASS";
  if (simulated.length) {
    const min = Math.min(...simulated);
    const max = Math.max(...simulated);
    const distinct = new Set(simulated).size;
    set("TC-11", min >= 5 ? "Pass" : "Fail", `${simulated.length} simulated trips in the recorded runs: shortest ${min} minutes${localSimulator ? "; simulator local check (300 trips) also at least 5" : ""}.`);
    set("TC-12", max <= 45 ? "Pass" : "Fail", `${simulated.length} simulated trips in the recorded runs: longest ${max} minutes${localSimulator ? "; simulator local check (300 trips) also at most 45" : ""}.`);
    set("TC-13", distinct > 1 && !simulated.every((v) => v === 30) ? "Pass" : "Fail", `${distinct} different travel values across ${simulated.length} simulated trips (${min}–${max} minutes), from the configured POC distribution.`);
  }

  set("TC-14", "Needs Client Clarification", TC14_CLARIFICATION);

  // TC-15 — F01 evidence.
  const f01Check = results.checks.find((c) => c.id === "F01");
  if (f01Check && f01Check.status !== "NOT RUN" && results.f01Summary) {
    const s = results.f01Summary;
    const status: ClientStatus = f01Check.status === "PASS" ? "Pass" : f01Check.status === "FAILED" ? "Fail" : "Not Run";
    set(
      "TC-15",
      status,
      status === "Pass"
        ? `F01 scenario: 700336 kept at 10:00 AM; ${s.before.length} inspection(s) placed safely before it (${s.before.join("; ")}); no safe same-day time left unused while work moved to another day.`
        : `F01 scenario: ${s.movedOff.length} inspection(s) moved to another day while safe same-day time remained, e.g. ${s.missed[0] ?? "see evidence"}`,
    );
  }

  // TC-16 — duplicate InspectionNo in the test-pack input.
  const a04 = results.checks.find((c) => c.id === "A04");
  if (a04 && a04.status !== "NOT RUN") set("TC-16", a04.status === "PASS" ? "Pass" : "Fail", a04.status === "PASS" ? `${results.pack?.inspectionCount ?? 25} inspections in the test pack; 0 duplicate InspectionNo values.` : a04.detail);

  // TC-17 — required fields on booked rows; a reason on unresolved rows.
  if (initial) {
    const rows = initial.decisions;
    const b = rows.filter((d) => d.result === "assigned" || d.result === "rescheduled_next_available");
    const missing = b.filter((d) => !d.inspectorId || !d.inspectorName || !d.date || !d.start || !d.end);
    const unresolved = rows.filter((d) => d.result === "unassigned" || d.result === "needs_clarification");
    const noReason = unresolved.filter((d) => !d.reasonCode);
    set(
      "TC-17",
      missing.length || noReason.length ? "Fail" : "Pass",
      missing.length || noReason.length
        ? `Missing fields on ${missing.map((d) => d.inspectionNo).join(", ") || "none"}; unresolved without reason: ${noReason.map((d) => d.inspectionNo).join(", ") || "none"}.`
        : `Initial run: all ${b.length} booked rows have InspectorID, Name, Date, Start, End and Status; all ${unresolved.length} unresolved rows (needs clarification) carry a reason.`,
    );
  }

  // TC-18 — pending vs approved status in export and calendar.
  const statusChecks = ["J01", "J04", "J05"].map((id) => checkStatus(results, id));
  if (statusChecks.every((s) => s !== "NOT RUN")) {
    const ok = statusChecks.every((s) => s === "PASS");
    set(
      "TC-18",
      ok ? "Pass" : "Fail",
      ok
        ? "Pending proposal shows as \"Proposed – awaiting supervisor approval\" in the export and calendar, same-day appointments included (never Scheduled); after approval it shows as \"Scheduled\"."
        : "The export or calendar status check failed.",
    );
  }

  // TC-19 — absence recovery.
  const d01 = results.checks.find((c) => c.id === "D01");
  const absence = results.runs.find((r) => r.kind === "absence");
  const recoveryText = () => {
    const rec = absence?.recovery;
    if (!rec || !absence) return d01?.detail ?? "";
    const counts = new Map<string, number>();
    for (const no of rec.reopened) {
      const d = absence.decisions.find((x) => x.inspectionNo === no);
      const key = !d ? "no decision" : d.result === "assigned" ? `reassigned to ${d.inspectorName ?? d.inspectorId}` : d.result === "rescheduled_next_available" ? "moved to a later business day" : d.result;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const failedGates = absence.gates.filter((g) => g.hard && g.status !== "PASS").map((g) => g.title);
    return `${rec.absentInspectorName ?? rec.absentInspectorId} absent: ${rec.reopened.length} affected inspection(s) reopened (${[...counts].map(([k, n]) => `${n} ${k}`).join("; ")}); the other ${absence.decisions.length - rec.reopened.length} unchanged. ${failedGates.length ? `Checks not passed: ${failedGates.join("; ")}.` : "No absent inspector used; no overlap, shift, travel or fixed-time breach."}`;
  };
  if (d01?.status === "PASS") set("TC-19", "Pass", recoveryText());
  else if (d01?.status === "FAILED") set("TC-19", "Fail", recoveryText());
  else if (initial) set("TC-19", "Pending Approval", `Initial proposal ${initial.metrics.runId} awaits technical-test approval; absence recovery has not been run.`);
  else set("TC-19", "Pending Approval", "Awaits an approved initial proposal; absence recovery has not been run.");

  // TC-20 to TC-32: local checks and small scenario runs.
  for (const [id, r] of Object.entries(results.optSummary ?? {})) {
    set(id, r.status === "PASS" ? "Pass" : "Fail", `${r.description} ${r.detail}`);
  }

  return CLIENT_TEST_CASES.map((def) => {
    const r = out.get(def.id) ?? { actual: NOT_RUN_TEXT, status: "Not Run" as const };
    return { ...def, ...r };
  });
}

/** One factual sentence on the repeatability runs (internal evidence; no separate test case). */
function repeatabilityNote(results: EvidenceResults): string {
  const rep = results.repeatability;
  if (!rep) return "";
  const allSame = rep.differences === 0;
  return ` Repeatability: the same input was run ${rep.runLabels.length} times; ${rep.exactMatches} of ${rep.total} inspections received identical decisions in every run${allSame ? "" : `, ${rep.differences} differed`}.`;
}

export function countByStatus(rows: ClientTestCase[]): Record<ClientStatus, number> {
  const counts = Object.fromEntries(CLIENT_STATUSES.map((s) => [s, 0])) as Record<ClientStatus, number>;
  for (const r of rows) counts[r.status] += 1;
  return counts;
}

const STATUS_FILL: Record<ClientStatus, string> = {
  Pass: "FFE3F4E8",
  Fail: "FFFBE7E7",
  "Not Run": "FFF2F4F7",
  "Pending Approval": "FFFDF6D8",
  "Needs Client Clarification": "FFFDF6D8",
};

/** The client Excel file: one sheet, "P2 Test Cases", the eight columns in order. */
export async function buildClientWorkbook(rows: ClientTestCase[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("P2 Test Cases", { views: [{ state: "frozen", ySplit: 1 }] });
  const widths = [13, 26, 10, 48, 36, 48, 60, 18];
  sheet.columns = CLIENT_COLUMNS.map((header, i) => ({ header, width: widths[i] }));
  for (const r of rows) sheet.addRow([r.id, r.category, r.priority, r.description, r.testData, r.expected, r.actual, r.status]);
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B2545" } };
  sheet.eachRow((row, n) => {
    row.alignment = { vertical: "top", wrapText: true };
    if (n > 1) {
      const status = row.getCell(8).value as ClientStatus;
      row.getCell(8).fill = { type: "pattern", pattern: "solid", fgColor: { argb: STATUS_FILL[status] } };
      row.getCell(8).font = { bold: true };
    }
  });
  sheet.autoFilter = { from: "A1", to: "H1" };
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
