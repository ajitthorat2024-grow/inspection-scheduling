import { P2_AGENT_TOOLS, executeP2Tool } from "@/server/p2/agent/tools";
import { P2Repository } from "@/server/p2/repository-core";
import type { P2Collections } from "@/server/p2/store/collections";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import type { TestStatus } from "@/server/p2/test-pack/results";
import { PACK_SHEETS, type TestPack } from "@/server/p2/test-pack/workbook";

/**
 * Static test-pack checks (section A, no model): the input sheets, the 25
 * inspections, the source lists, the separate historical sheet, and that
 * nothing an agent run is given — its data folder or any read tool —
 * exposes the historical assignment.
 */

export const EXPECTED_INSPECTION_COUNT = 25;

export interface StaticCheck {
  id: string;
  status: TestStatus;
  detail: string;
  evidence?: string[];
}

const pass = (id: string, detail: string, evidence?: string[]): StaticCheck => ({ id, status: "PASS", detail, evidence });
const fail = (id: string, detail: string, evidence?: string[]): StaticCheck => ({ id, status: "FAILED", detail, evidence });

function column(sheet: TestPack["inspections"], name: string): (string | null)[] {
  if (!sheet) return [];
  const index = sheet.header.findIndex((h) => h.trim() === name);
  return sheet.rows.map((r) => {
    const v = index >= 0 ? r.cells[index] : null;
    return v === null || v === undefined || String(v).trim() === "" ? null : String(v).trim();
  });
}

export function checkPack(pack: TestPack): StaticCheck[] {
  const checks: StaticCheck[] = [];
  const nos = column(pack.inspections, "InspectionNo");

  checks.push(
    nos.length === EXPECTED_INSPECTION_COUNT
      ? pass("A01", `Inspections Due has ${nos.length} inspections.`)
      : fail("A01", `Inspections Due has ${nos.length} inspections; expected ${EXPECTED_INSPECTION_COUNT}.`),
  );

  const missing = Object.values(PACK_SHEETS).filter((s) => !pack.sheetNames.includes(s));
  const unreadable = [
    [PACK_SHEETS.inspections, pack.inspections],
    [PACK_SHEETS.disciplines, pack.disciplines],
    [PACK_SHEETS.districts, pack.districts],
  ].filter(([, sheet]) => !sheet).map(([name]) => `${name} (no header row found)`);
  checks.push(
    missing.length === 0 && unreadable.length === 0
      ? pass("A02", `All ${Object.values(PACK_SHEETS).length} sheets present: ${Object.values(PACK_SHEETS).join(", ")}.`)
      : fail("A02", `Missing or unreadable: ${[...missing, ...unreadable].join(", ")}.`),
  );

  const blank = nos.filter((n) => n === null).length;
  const duplicates = [...new Set(nos.filter((n, i) => n !== null && nos.indexOf(n) !== i))];
  checks.push(
    blank === 0 && duplicates.length === 0
      ? pass("A04", `${new Set(nos).size} distinct inspection numbers.`)
      : fail("A04", `${blank} blank and ${duplicates.length} duplicated inspection numbers.`, duplicates as string[]),
  );

  const disciplineRows = pack.disciplines?.rows.length ?? 0;
  const districtRows = pack.districts?.rows.length ?? 0;
  const coveredDistricts = new Set(column(pack.districts, "INSP_DISTRICT").filter(Boolean));
  const uncovered = [...new Set(column(pack.inspections, "InspectionDistrict").filter((d): d is string => d !== null && !coveredDistricts.has(d)))];
  const a05Detail = `${disciplineRows} Inspector-Discipline rows and ${districtRows} Inspector-District rows (full source lists).`;
  checks.push(
    disciplineRows > 0 && districtRows > 0 && uncovered.length === 0
      ? pass("A05", `${a05Detail} Every inspection's district is covered by at least one inspector.`)
      : fail("A05", `${a05Detail}${uncovered.length ? ` Districts with no inspector: ${uncovered.join(", ")}.` : ""}`),
  );

  const historicalNos = pack.historical.map((h) => h.inspectionNo);
  const perInspection = new Map<string, number>();
  for (const no of historicalNos) perInspection.set(no, (perInspection.get(no) ?? 0) + 1);
  const noRow = nos.filter((n): n is string => n !== null && !perInspection.has(n));
  const extraRows = historicalNos.filter((n) => !nos.includes(n));
  const repeated = [...perInspection].filter(([, n]) => n > 1).map(([no]) => no);
  const blankNames = pack.historical.filter((h) => !h.historicalInspectorName).map((h) => h.inspectionNo);
  checks.push(
    noRow.length === 0 && extraRows.length === 0 && repeated.length === 0
      ? pass(
          "A06",
          `${historicalNos.length} historical rows, one per inspection.${blankNames.length ? ` ${blankNames.length} have no historical inspector name (${blankNames.join(", ")}).` : ""}`,
        )
      : fail("A06", `Missing: ${noRow.join(", ") || "none"}; not in the pack: ${extraRows.join(", ") || "none"}; repeated: ${repeated.join(", ") || "none"}.`),
  );
  return checks;
}

/** Read tools the blindness check calls on the agent's own data (tools that read inspections or current assignments). */
const INSPECTION_READS = ["get_inspections_for_date", "get_inspections_by_id", "get_current_assignment_baseline"] as const;

/**
 * A03: the agent's run collections carry no historical data, every current
 * inspector is blank, no agent tool is about history, and the tools that
 * return inspection or current-assignment data name no historical inspector.
 */
export async function checkBlindness(pack: TestPack, collections: P2Collections): Promise<StaticCheck> {
  const problems: string[] = [];
  const serialised = JSON.stringify(collections);
  if (/Historical/i.test(serialised)) problems.push("The agent's data mentions the Historical Baseline sheet.");
  const named = collections.p2_inspections.filter((i) => i.currentInspectorName !== null).map((i) => i.inspectionNo);
  if (named.length) problems.push(`Current inspector is filled for ${named.join(", ")}.`);
  const historyTools = P2_AGENT_TOOLS.map((t) => t.name).filter((n) => /histor/i.test(n));
  if (historyTools.length) problems.push(`Agent tools about history: ${historyTools.join(", ")}.`);

  const date = collections.p2_inspections[0]?.scheduleDate ?? pack.sourceScheduleDate ?? "";
  const repository = new P2Repository(createMemoryCollectionStore(structuredClone(collections)));
  const ctx = { repository, runId: "blindness-check", scheduleDate: date };
  const nos = collections.p2_inspections.map((i) => i.inspectionNo);
  const outputs: Record<string, string> = {
    get_inspections_for_date: (await executeP2Tool("get_inspections_for_date", JSON.stringify({ date, offset: 0, limit: 50 }), ctx)).output,
    get_inspections_by_id: (await executeP2Tool("get_inspections_by_id", JSON.stringify({ inspectionNos: nos }), ctx)).output,
    get_current_assignment_baseline: (await executeP2Tool("get_current_assignment_baseline", JSON.stringify({ date, inspectionNos: null }), ctx)).output,
  };
  const historicalNames = [...new Set(pack.historical.map((h) => h.historicalInspectorName).filter((n): n is string => !!n))];
  for (const tool of INSPECTION_READS) {
    const leaked = historicalNames.filter((name) => outputs[tool].includes(name));
    if (leaked.length) problems.push(`${tool} returns historical inspector names: ${leaked.join(", ")}.`);
    if (/"error"/.test(outputs[tool].slice(0, 20))) problems.push(`${tool} could not be checked: ${outputs[tool].slice(0, 200)}`);
  }
  const evidence = [
    `Agent data collections: ${Object.keys(collections).join(", ")} (no Historical Baseline).`,
    `Current inspector blank for all ${collections.p2_inspections.length} inspections.`,
    `Checked tool outputs: ${INSPECTION_READS.join(", ")} — no historical inspector name returned.`,
    `Agent tools (${P2_AGENT_TOOLS.length}): none reads historical data.`,
  ];
  return problems.length === 0
    ? pass("A03", "The Historical Baseline is not in the agent's data and no agent tool returns it.", evidence)
    : fail("A03", problems.join(" "), problems);
}

/** J03: the fields the test pack requires in the export, and the export column that carries each (null = none). */
export const REQUIRED_EXPORT_FIELDS: { field: string; column: string | null }[] = [
  { field: "Inspection number", column: "InspectionNo" },
  { field: "Inspection team", column: "Inspection Team" },
  { field: "Inspection type", column: "InspectionType" },
  { field: "Parcel number", column: "ParcelNumber" },
  { field: "Inspector ID", column: "InspectorID" },
  { field: "Inspector name", column: "InspectorName" },
  { field: "Proposed date", column: "ScheduleDate" },
  { field: "Start time", column: "ScheduledStartTime" },
  { field: "End time", column: "ScheduledEndTime" },
  { field: "Duration", column: "InspectionTime" },
  { field: "Travel type", column: "TravelType" },
  { field: "Travel minutes", column: "TravelTime" },
  { field: "Schedule status", column: "ScheduleStatus" },
  { field: "Proposal status", column: "ProposalStatus" },
  { field: "Reason code", column: "ReasonCode" },
];

export function checkExportFields(exportHeaders: readonly string[]): StaticCheck {
  const found = REQUIRED_EXPORT_FIELDS.filter((f) => f.column && exportHeaders.includes(f.column));
  const missing = REQUIRED_EXPORT_FIELDS.filter((f) => !f.column || !exportHeaders.includes(f.column));
  const evidence = [
    ...found.map((f) => `${f.field}: column ${f.column}`),
    ...missing.map((f) => `${f.field}: no export column`),
    "Travel minutes are the existing TravelTime column (the saved travelMinutesBefore).",
  ];
  return missing.length === 0
    ? pass("J03", `All ${REQUIRED_EXPORT_FIELDS.length} required fields are export columns.`, evidence)
    : fail(
        "J03",
        `${found.length} of ${REQUIRED_EXPORT_FIELDS.length} required fields are in the export. Missing: ${missing.map((f) => f.field).join(", ")}. Add the missing columns to the export.`,
        evidence,
      );
}

/**
 * A15: the QA-only reference disciplines are never exposed to the agent —
 * not in an agent run's data, not in any agent tool output, not imported by
 * agent or runtime code, and not stored inside a run folder.
 */
export async function checkQaReferenceIsolation(input: {
  collections: P2Collections;
  reference: { entries: { rule: string }[] };
  /** Source text of every agent/runtime module, by path (src/server/p2/agent, store, repository, tools). */
  runtimeSources: Record<string, string>;
  /** Files found under the run folders (paths and text). */
  runFolderFiles: Record<string, string>;
}): Promise<StaticCheck> {
  const problems: string[] = [];
  const rules = [...new Set(input.reference.entries.map((e) => e.rule).filter((r) => r !== "UNMAPPED"))];
  const markers = ["qaOnly", "reference-disciplines", ...rules];
  const escape = (m: string) => m.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
  const has = (text: string) => markers.filter((m) => new RegExp(`(^|[^A-Za-z0-9-])${escape(m)}($|[^A-Za-z0-9-])`).test(text));

  const inData = has(JSON.stringify(input.collections));
  if (inData.length) problems.push(`The agent's run data contains QA reference markers: ${inData.join(", ")}.`);

  const date = input.collections.p2_inspections[0]?.scheduleDate ?? "";
  const repository = new P2Repository(createMemoryCollectionStore(structuredClone(input.collections)));
  const ctx = { repository, runId: "qa-isolation-check", scheduleDate: date };
  const disciplines = [...new Set(input.collections.p2_inspector_disciplines.map((d) => d.discipline))].slice(0, 3);
  const calls: [string, unknown][] = [
    ["get_discipline_names", {}],
    ["get_inspections_for_date", { date, offset: 0, limit: 50 }],
    ["get_inspections_by_id", { inspectionNos: input.collections.p2_inspections.map((i) => i.inspectionNo).slice(0, 40) }],
    ["get_current_assignment_baseline", { date, inspectionNos: null }],
    ["get_assignment_logic_reference", {}],
    ["get_poc_assumptions", {}],
    ...disciplines.map((d) => ["find_qualified_inspectors", { discipline: d, district: null }] as [string, unknown]),
    ...disciplines.map((d) => ["get_inspector_disciplines", { discipline: d, inspectorIds: null, cursor: null }] as [string, unknown]),
  ];
  for (const [name, args] of calls) {
    const found = has((await executeP2Tool(name, JSON.stringify(args), ctx)).output).filter((m) => m !== "qaOnly" || name !== "get_assignment_logic_reference");
    if (found.length) problems.push(`${name} output contains QA reference markers: ${found.join(", ")}.`);
  }
  const importers = Object.entries(input.runtimeSources)
    .filter(([, text]) => /test-pack\/qa-reference|reference-disciplines/.test(text))
    .map(([file]) => file);
  if (importers.length) problems.push(`Agent/runtime code refers to the QA reference: ${importers.join(", ")}.`);
  const stored = Object.entries(input.runFolderFiles)
    .filter(([file, text]) => /reference-disciplines/.test(file) || /"qaOnly"\s*:\s*true/.test(text))
    .map(([file]) => file);
  if (stored.length) problems.push(`QA reference found in a run folder: ${stored.join(", ")}.`);

  const evidence = [
    `Checked the agent's run data and ${calls.length} agent tool outputs for the ${rules.length} QA rule identifiers.`,
    `Checked ${Object.keys(input.runtimeSources).length} agent/runtime source files for any reference to the QA file.`,
    `Checked ${Object.keys(input.runFolderFiles).length} file(s) in run folders.`,
  ];
  return problems.length
    ? fail("A15", problems.join(" "), problems)
    : pass("A15", "The QA-only reference disciplines are outside every run folder, in no agent tool output, and referenced by no agent or runtime code.", evidence);
}
