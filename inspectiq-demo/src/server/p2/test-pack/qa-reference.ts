import { createHash } from "node:crypto";
import type { ComparableDecision, TestStatus } from "@/server/p2/test-pack/results";
import type { P2Inspection, P2InspectorDiscipline } from "@/types/p2";

/**
 * QA-ONLY expected-discipline reference for the test pack.
 *
 * An independent expected result, transcribed from the client's
 * "Current Inspector Assignment Logic.js" (team + record type → discipline),
 * used only by reporting code to check an agent proposal after it is saved.
 * It is never written to an agent run folder, never returned by an agent
 * tool, and never used for candidate selection, order, date or time. Nothing
 * under src/server/p2/agent imports it (checked by the local QA-isolation test).
 */

export const QA_REFERENCE_FILE = "qa/reference-disciplines.json";
export const NOT_COMPARABLE_DISCIPLINE = "Not comparable — source discipline mapping is ambiguous";

/** Inspection Team → discipline prefix, as in the client's script (Residential and Commercial sections). */
const TEAM_PREFIX: Record<string, { level1: "Residential" | "Commercial"; prefix: string; rule: string }> = {
  "Ren/Add/Garages 0 -40K Inspection Team": { level1: "Residential", prefix: "Res Reno <40K", rule: "RES-RENO-LT40K" },
  "Ren/Add/Garages 40K+ Inspection Team": { level1: "Residential", prefix: "Res Reno >40K", rule: "RES-RENO-GT40K" },
  "SFR New - 0-175K Inspection Team": { level1: "Residential", prefix: "Res SFH New <175K", rule: "RES-SFH-LT175K" },
  "SFH New 175K+ - Inspection Team": { level1: "Residential", prefix: "Res SFH New >175K", rule: "RES-SFH-GT175K" },
  "SFR- New - Townhome Inspection Team": { level1: "Residential", prefix: "Res New Townhome", rule: "RES-TOWNHOME" },
  "SPT Inspection Team": { level1: "Commercial", prefix: "SPT", rule: "COM-SPT" },
  "MMF Inspection Team": { level1: "Commercial", prefix: "MMF", rule: "COM-MMF" },
  "High Rise Inspection Team": { level1: "Commercial", prefix: "High Rise", rule: "COM-HIGHRISE" },
  "Commercial Inspection Team": { level1: "Commercial", prefix: "Commercial", rule: "COM-COMMERCIAL" },
};
const TRADES = ["Electrical", "Mechanical", "Plumbing"];

export interface ReferenceEntry {
  inspectionNo: string;
  inspectionTeam: string | null;
  recordType: string | null;
  /** null when the script does not determine a discipline for this record (ambiguous). */
  expectedDiscipline: string | null;
  rule: string;
  /** A known exception or ambiguity, stated plainly; null when none. */
  note: string | null;
}

export interface ReferenceFile {
  qaOnly: true;
  description: string;
  logicFile: string;
  logicSha256: string | null;
  packSha256: string;
  createdAt: string;
  entries: ReferenceEntry[];
}

/** The expected discipline for one inspection, as the client's script would set it. */
export function referenceDiscipline(i: Pick<P2Inspection, "inspectionNo" | "inspectionTeam" | "recordType">): ReferenceEntry {
  const base = { inspectionNo: i.inspectionNo, inspectionTeam: i.inspectionTeam, recordType: i.recordType };
  const levels = (i.recordType ?? "").split("/");
  const [, level1, level2] = levels;
  if (!i.inspectionTeam || levels.length < 3) {
    return { ...base, expectedDiscipline: null, rule: "UNMAPPED", note: "Inspection Team or record type is missing." };
  }
  if (level2 === "Fire") {
    const city = i.inspectionTeam === "City Fire Inspection Team";
    return { ...base, expectedDiscipline: city ? "City Fire Inspection Team" : "County Fire Inspection Team", rule: city ? "FIRE-CITY" : "FIRE-COUNTY", note: null };
  }
  const team = TEAM_PREFIX[i.inspectionTeam];
  if (!team || team.level1 !== level1) {
    return { ...base, expectedDiscipline: null, rule: "UNMAPPED", note: `The script has no rule for team "${i.inspectionTeam}" with ${level1 ?? "no"} records.` };
  }
  if (!TRADES.includes(level2)) {
    return {
      ...base,
      expectedDiscipline: `${team.prefix} - Building`,
      rule: `${team.rule}-BUILDING`,
      note: ["New", "Alteration", "NA"].includes(level2) ? null : `Record type "${level2}" is not Electrical/Mechanical/Plumbing, so the script sets Building.`,
    };
  }
  // The trade branches use appMatch on the exact record type "Building/<level1>/<trade>/NA".
  if (i.recordType !== `Building/${level1}/${level2}/NA`) {
    return { ...base, expectedDiscipline: null, rule: "UNMAPPED", note: `Record type "${i.recordType}" does not match the script's "Building/${level1}/${level2}/NA".` };
  }
  return { ...base, expectedDiscipline: `${team.prefix} - ${level2}`, rule: `${team.rule}-${level2.toUpperCase()}`, note: null };
}

export function buildReferenceFile(inspections: P2Inspection[], packSha256: string, logic: { fileName: string; content: string | null }): ReferenceFile {
  return {
    qaOnly: true,
    description: "QA-only expected disciplines from the client's assignment logic. Never given to the scheduling agent.",
    logicFile: logic.fileName,
    logicSha256: logic.content ? createHash("sha256").update(logic.content).digest("hex") : null,
    packSha256,
    createdAt: new Date().toISOString(),
    entries: inspections.map(referenceDiscipline).sort((a, b) => a.inspectionNo.localeCompare(b.inspectionNo)),
  };
}

export interface ReferenceComparisonRow {
  inspectionNo: string;
  expectedDiscipline: string | null;
  agentDiscipline: string | null;
  inspectorId: string | null;
  /** Agent's required discipline equals the reference; null = not comparable. */
  disciplineMatches: boolean | null;
  /** The booked inspector holds the reference discipline; null = not booked or not comparable. */
  inspectorHoldsExpected: boolean | null;
  note: string | null;
}

export interface ReferenceComparison {
  status: TestStatus;
  detail: string;
  rows: ReferenceComparisonRow[];
}

/** Compares a saved proposal with the QA reference. Reporting only; ambiguous rows are shown, never passed. */
export function compareWithReference(decisions: ComparableDecision[], reference: ReferenceFile, disciplines: P2InspectorDiscipline[]): ReferenceComparison {
  const held = new Set(disciplines.map((d) => `${d.inspectorId}|${d.discipline}`));
  const byNo = new Map(decisions.map((d) => [d.inspectionNo, d]));
  const rows: ReferenceComparisonRow[] = reference.entries.map((e) => {
    const d = byNo.get(e.inspectionNo);
    const agentDiscipline = d?.requiredDiscipline ?? null;
    if (!e.expectedDiscipline) {
      return { inspectionNo: e.inspectionNo, expectedDiscipline: null, agentDiscipline, inspectorId: d?.inspectorId ?? null, disciplineMatches: null, inspectorHoldsExpected: null, note: NOT_COMPARABLE_DISCIPLINE };
    }
    return {
      inspectionNo: e.inspectionNo,
      expectedDiscipline: e.expectedDiscipline,
      agentDiscipline,
      inspectorId: d?.inspectorId ?? null,
      disciplineMatches: d ? agentDiscipline === e.expectedDiscipline : false,
      inspectorHoldsExpected: d?.inspectorId ? held.has(`${d.inspectorId}|${e.expectedDiscipline}`) : null,
      note: d ? e.note : "No agent decision for this inspection.",
    };
  });
  const comparable = rows.filter((r) => r.disciplineMatches !== null);
  const wrong = comparable.filter((r) => r.disciplineMatches === false || r.inspectorHoldsExpected === false);
  const ambiguous = rows.length - comparable.length;
  const status: TestStatus = wrong.length ? "FAILED" : ambiguous ? "NEEDS CLIENT DATA" : "PASS";
  const detail =
    `${comparable.length - wrong.length} of ${comparable.length} comparable inspections: agent discipline and booked inspector match the reference.` +
    (wrong.length ? ` Differences: ${wrong.map((r) => `${r.inspectionNo} (expected "${r.expectedDiscipline}", agent "${r.agentDiscipline ?? "none"}"${r.inspectorHoldsExpected === false ? `, ${r.inspectorId} lacks it` : ""})`).join("; ")}.` : "") +
    (ambiguous ? ` ${ambiguous} row(s): ${NOT_COMPARABLE_DISCIPLINE}.` : "");
  return { status, detail, rows };
}
