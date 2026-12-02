import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { toRawSheet } from "@/server/p2/import/import-sources";
import { normaliseScheduleDate, normaliseStartTime, type RawCell, type RawSheet } from "@/server/p2/import/normalize-workbook";

/**
 * Reader for the fixed 25-inspection test pack (data/P2_25_Inspection_Test_Pack.xlsx).
 * The file is only read. It was written with "x:"-prefixed SpreadsheetML and
 * absolute package paths, which Excel accepts but ExcelJS does not, so a copy
 * is normalised in memory before parsing; the file on disk is never changed.
 *
 * "Historical Baseline" is comparison-only: it is returned separately and is
 * never written to an agent's data folder (see setup.ts).
 */

export const TEST_PACK_FILE = "P2_25_Inspection_Test_Pack.xlsx";
/** Version 2: the same agent inputs, with the historical date and times the supplied source has. */
export const TEST_PACK_V2_FILE = "P2_25_Inspection_Test_Pack_v2.xlsx";
export const PACK_SHEETS = {
  summary: "Test Pack Summary",
  inspections: "Inspections Due",
  historical: "Historical Baseline",
  disciplines: "Inspector-Discipline",
  districts: "Inspector-District",
  scenarios: "Test Scenarios",
} as const;

/** The first cell of each sheet's header row (the sheets have title rows above it). */
const HEADER_FIRST_CELL: Record<string, string> = {
  [PACK_SHEETS.inspections]: "SERV_PROV_CODE",
  [PACK_SHEETS.historical]: "InspectionNo",
  [PACK_SHEETS.disciplines]: "INSPECTOR_ID",
  [PACK_SHEETS.districts]: "INSPECTOR_ID",
  [PACK_SHEETS.scenarios]: "Test ID",
};

export interface HistoricalRow {
  inspectionNo: string;
  historicalInspectorName: string | null;
  /** v2 only (null when the source has none): YYYY-MM-DD. */
  historicalScheduleDate?: string | null;
  /** v2 only (null when the source has none): HH:MM. */
  historicalStartTime?: string | null;
  historicalEndTime?: string | null;
  historicalInspectionStatus?: string | null;
}

/** v2 Historical Baseline columns, in order. */
export const HISTORICAL_V2_COLUMNS = [
  "InspectionNo",
  "HistoricalInspectorName",
  "HistoricalScheduleDate",
  "HistoricalScheduledStartTime",
  "HistoricalScheduledEndTime",
  "HistoricalInspectionStatus",
] as const;

export interface TestPack {
  sha256: string;
  version: string | null;
  sourceScheduleDate: string | null;
  sheetNames: string[];
  /** Agent input sheets, as raw rows (header row detected). */
  inspections: RawSheet | null;
  disciplines: RawSheet | null;
  districts: RawSheet | null;
  /** Comparison-only; never given to the scheduling agent. */
  historical: HistoricalRow[];
  scenarios: { id: string; scenario: string; setup: string; passCondition: string }[];
  /** "Scenario" table of the summary sheet: name -> inspection numbers. */
  scenarioInspections: Record<string, string[]>;
}

/** Makes the package readable by ExcelJS without touching the source file. */
export async function normalisePackage(buffer: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buffer);
  for (const name of Object.keys(zip.files)) {
    if (!name.endsWith(".xml") && !name.endsWith(".rels")) continue;
    let text = (await zip.file(name)!.async("string")).replace(/^\uFEFF/, "");
    if (name.endsWith(".rels")) {
      // Absolute part names ("/xl/...") -> the relative form ExcelJS resolves.
      text = name.startsWith("_rels") ? text.replace(/Target="\/xl\//g, 'Target="xl/') : text.replace(/Target="\/xl\//g, 'Target="');
    } else {
      // "x:"-prefixed SpreadsheetML -> the default namespace.
      text = text.replace(/<(\/?)x:/g, "<$1").replace(/xmlns:x=/g, "xmlns=");
    }
    zip.file(name, text);
  }
  return zip.generateAsync({ type: "nodebuffer" });
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

function findHeaderRow(worksheet: ExcelJS.Worksheet, firstCell: string): number | null {
  for (let r = 1; r <= Math.min(worksheet.rowCount, 20); r += 1) {
    if (text(worksheet.getRow(r).getCell(1).value) === firstCell) return r;
  }
  return null;
}

export async function readTestPack(path: string): Promise<TestPack> {
  const original = await readFile(path);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load((await normalisePackage(original)) as unknown as ExcelJS.Buffer);
  const sheet = (name: string): RawSheet | null => {
    const ws = workbook.getWorksheet(name);
    if (!ws) return null;
    const header = findHeaderRow(ws, HEADER_FIRST_CELL[name]);
    return header ? toRawSheet(ws, header) : null;
  };
  const rowsOf = (raw: RawSheet | null) => (raw ? raw.rows.map((r) => Object.fromEntries(raw.header.map((h, i) => [h.trim(), r.cells[i]]))) : []);

  // Summary: key/value rows and the scenario table.
  const summary = workbook.getWorksheet(PACK_SHEETS.summary);
  const summaryValue = (key: string) => {
    if (!summary) return null;
    for (let r = 1; r <= summary.rowCount; r += 1) if (text(summary.getRow(r).getCell(1).value) === key) return text(summary.getRow(r).getCell(2).value) || null;
    return null;
  };
  const scenarioInspections: Record<string, string[]> = {};
  if (summary) {
    let inTable = false;
    for (let r = 1; r <= summary.rowCount; r += 1) {
      const row = summary.getRow(r);
      if (text(row.getCell(1).value) === "Scenario") {
        inTable = true;
        continue;
      }
      if (!inTable) continue;
      const name = text(row.getCell(1).value);
      const nos = text(row.getCell(4).value);
      if (!name || !nos) {
        if (!name) inTable = false;
        continue;
      }
      scenarioInspections[name] = nos.split(",").map((n) => n.trim()).filter(Boolean);
    }
  }

  return {
    sha256: createHash("sha256").update(original).digest("hex"),
    version: summaryValue("Test pack version"),
    sourceScheduleDate: summaryValue("Source schedule date"),
    sheetNames: workbook.worksheets.map((w) => w.name),
    inspections: sheet(PACK_SHEETS.inspections),
    disciplines: sheet(PACK_SHEETS.disciplines),
    districts: sheet(PACK_SHEETS.districts),
    historical: rowsOf(sheet(PACK_SHEETS.historical)).map((r) => ({
      inspectionNo: text(r.InspectionNo),
      historicalInspectorName: text(r.HistoricalInspectorName) || null,
      historicalScheduleDate: "HistoricalScheduleDate" in r ? normaliseScheduleDate(r.HistoricalScheduleDate as RawCell).date : null,
      historicalStartTime: "HistoricalScheduledStartTime" in r ? normaliseStartTime(r.HistoricalScheduledStartTime as RawCell).time : null,
      historicalEndTime: "HistoricalScheduledEndTime" in r ? normaliseStartTime(r.HistoricalScheduledEndTime as RawCell).time : null,
      historicalInspectionStatus: text(r.HistoricalInspectionStatus) || null,
    })),
    scenarios: rowsOf(sheet(PACK_SHEETS.scenarios)).map((r) => ({
      id: text(r["Test ID"]),
      scenario: text(r.Scenario),
      setup: text(r.Setup),
      passCondition: text(r["Pass condition"]),
    })),
    scenarioInspections,
  };
}

// ── Test pack v2 (built from v1; v1 and the source workbook are never changed) ──

export interface SourceHistoricalValues {
  inspectorName: string | null;
  scheduleDate: string | null;
  startTime: string | null;
  endTime: string | null;
  inspectionStatus: string | null;
}

/**
 * The historical fields of an "Inspections Due" sheet (header row detected):
 * InspectorName (when the sheet has it), ScheduleDate, ScheduledStartTime, and
 * ScheduledEndTime / InspectionStatus only if the sheet has those columns.
 * Blank stays blank; nothing is invented.
 */
export function historicalValuesOf(raw: RawSheet, inspectionNos: string[]): { values: Map<string, SourceHistoricalValues>; columns: string[] } {
  const header = raw.header.map((h) => h.trim());
  const at = (name: string) => header.indexOf(name);
  const wanted = new Set(inspectionNos);
  const values = new Map<string, SourceHistoricalValues>();
  for (const row of raw.rows) {
    const cell = (name: string): RawCell => (at(name) >= 0 ? (row.cells[at(name)] ?? null) : null);
    const no = text(cell("InspectionNo"));
    if (!wanted.has(no)) continue;
    if (values.has(no)) throw new Error(`${raw.name}: InspectionNo ${no} appears more than once.`);
    values.set(no, {
      inspectorName: text(cell("InspectorName")) || null,
      scheduleDate: normaliseScheduleDate(cell("ScheduleDate")).date,
      startTime: normaliseStartTime(cell("ScheduledStartTime")).time,
      endTime: at("ScheduledEndTime") >= 0 ? normaliseStartTime(cell("ScheduledEndTime")).time : null,
      inspectionStatus: at("InspectionStatus") >= 0 ? text(cell("InspectionStatus")) || null : null,
    });
  }
  return { values, columns: header };
}

async function readInspectionsSheet(path: string): Promise<RawSheet> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load((await normalisePackage(await readFile(path))) as unknown as ExcelJS.Buffer);
  const ws = workbook.getWorksheet(PACK_SHEETS.inspections);
  if (!ws) throw new Error(`${path} has no "${PACK_SHEETS.inspections}" sheet.`);
  return toRawSheet(ws, findHeaderRow(ws, "SERV_PROV_CODE") ?? 1);
}

export interface V2Build {
  buffer: Buffer;
  rows: HistoricalRow[];
  /** Columns of the pack's preserved source rows (where the historical date and times come from). */
  sourceColumns: string[];
  /** Cross-check against the original source workbook: inspections compared, and those it does not contain. */
  crossCheck: { compared: number; notInSource: string[] } | null;
}

/**
 * Builds test pack v2 in memory from the v1 file. Every sheet is kept as is
 * except the Historical Baseline, which keeps v1's inspector names and gains
 * the historical schedule date and start time from the source rows v1
 * preserves in Inspections Due (end time and status only if those rows have
 * them), and the summary's version. When a source workbook is given, every
 * inspection it contains must agree (inspector name, date, start time) or the
 * build stops.
 */
export async function buildTestPackV2(v1Path: string, crossCheckSourcePath?: string): Promise<V2Build> {
  const v1 = await readTestPack(v1Path);
  if (!v1.inspections) throw new Error("Test pack v1 has no Inspections Due sheet.");
  const nos = v1.historical.map((h) => h.inspectionNo);
  const { values, columns } = historicalValuesOf(v1.inspections, nos);
  const problems: string[] = [];
  const rows: HistoricalRow[] = v1.historical.map((h) => {
    const src = values.get(h.inspectionNo);
    if (!src) problems.push(`${h.inspectionNo}: not in the pack's Inspections Due.`);
    return {
      inspectionNo: h.inspectionNo,
      historicalInspectorName: h.historicalInspectorName,
      historicalScheduleDate: src?.scheduleDate ?? null,
      historicalStartTime: src?.startTime ?? null,
      historicalEndTime: src?.endTime ?? null,
      historicalInspectionStatus: src?.inspectionStatus ?? null,
    };
  });

  let crossCheck: V2Build["crossCheck"] = null;
  if (crossCheckSourcePath) {
    const source = historicalValuesOf(await readInspectionsSheet(crossCheckSourcePath), nos).values;
    const notInSource: string[] = [];
    for (const r of rows) {
      const src = source.get(r.inspectionNo);
      if (!src) {
        notInSource.push(r.inspectionNo);
        continue;
      }
      const pairs: [string, string | null | undefined, string | null][] = [
        ["inspector", r.historicalInspectorName, src.inspectorName],
        ["date", r.historicalScheduleDate, src.scheduleDate],
        ["start", r.historicalStartTime, src.startTime],
      ];
      for (const [field, pack, original] of pairs) {
        if ((pack ?? "") !== (original ?? "")) problems.push(`${r.inspectionNo}: ${field} "${pack ?? ""}" in the pack, "${original ?? ""}" in the source.`);
      }
    }
    crossCheck = { compared: rows.length - notInSource.length, notInSource };
  }
  if (problems.length) throw new Error(`Test pack v2 was not built:\n${problems.join("\n")}`);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load((await normalisePackage(await readFile(v1Path))) as unknown as ExcelJS.Buffer);
  workbook.getWorksheet(PACK_SHEETS.summary)?.eachRow((row) => {
    if (text(row.getCell(1).value) === "Test pack version") row.getCell(2).value = "v2";
  });
  const historical = workbook.getWorksheet(PACK_SHEETS.historical)!;
  const headerRow = findHeaderRow(historical, "InspectionNo")!;
  for (let r = historical.rowCount; r >= headerRow; r -= 1) historical.spliceRows(r, 1);
  historical.insertRow(headerRow, [...HISTORICAL_V2_COLUMNS]);
  rows.forEach((h, i) =>
    historical.insertRow(headerRow + 1 + i, [
      h.inspectionNo,
      h.historicalInspectorName,
      h.historicalScheduleDate ?? null,
      h.historicalStartTime ?? null,
      h.historicalEndTime ?? null,
      h.historicalInspectionStatus ?? null,
    ]),
  );
  historical.getRow(headerRow).font = { bold: true };
  return { buffer: Buffer.from(await workbook.xlsx.writeBuffer()), rows, sourceColumns: columns, crossCheck };
}
