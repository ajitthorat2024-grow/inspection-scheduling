import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import {
  SHEET_DISCIPLINES,
  SHEET_DISTRICTS,
  SHEET_INSPECTIONS,
  buildDataChecks,
  normaliseInspections,
  normaliseInspectorDisciplines,
  normaliseInspectorDistricts,
  summariseScheduleDates,
  type RawCell,
  type RawSheet,
} from "@/server/p2/import/normalize-workbook";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2_RUNTIME_COLLECTIONS } from "@/server/p2/store/collections";
import { createJsonFileCollectionStore } from "@/server/p2/store/json-file-store";
import type { P2AssignmentLogicReference, P2SourceManifest } from "@/types/p2";

/**
 * Imports the P2 source files into local JSON collections. Every source file
 * is only read (never written): the inspection workbook and the
 * assignment-logic reference. Travel time is simulated (travel-simulation.ts),
 * so no travel workbook is read.
 *
 * Re-running rewrites the source-derived collections only. Absence entries,
 * saved proposals, and supervisor decisions are created empty the first time
 * and never overwritten.
 */

export interface P2ImportOptions {
  sourceDir: string;
  dataDir: string;
  workbookFile: string;
  logicFile: string;
}

export interface P2ImportResult {
  manifest: P2SourceManifest;
  logicReference: P2AssignmentLogicReference;
}

function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

/** Flattens ExcelJS's rich cell objects to a plain raw value. */
function toRawCell(value: ExcelJS.CellValue): RawCell {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean" || value instanceof Date) {
    return value;
  }
  if ("richText" in value) return value.richText.map((part) => part.text).join("");
  if ("formula" in value || "sharedFormula" in value) return toRawCell((value.result ?? null) as ExcelJS.CellValue);
  if ("text" in value) return typeof value.text === "string" ? value.text : null;
  if ("error" in value) return String(value.error);
  return null;
}

export function toRawSheet(worksheet: ExcelJS.Worksheet, headerRowNumber = 1): RawSheet {
  const headerRow = worksheet.getRow(headerRowNumber);
  const header: string[] = [];
  for (let col = 1; col <= worksheet.columnCount; col += 1) {
    const text = toRawCell(headerRow.getCell(col).value);
    header.push(text === null ? "" : String(text));
  }
  const rows: RawSheet["rows"] = [];
  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber <= headerRowNumber) return;
    const cells = header.map((_, i) => toRawCell(row.getCell(i + 1).value));
    if (cells.every((c) => c === null || (typeof c === "string" && c.trim() === ""))) return;
    rows.push({ rowNumber, cells });
  });
  return { name: worksheet.name, header, rows };
}

function readSheet(workbook: ExcelJS.Workbook, name: string): RawSheet {
  const worksheet = workbook.getWorksheet(name);
  if (!worksheet) throw new Error(`Workbook has no "${name}" sheet.`);
  return toRawSheet(worksheet);
}

async function loadWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  // ExcelJS's Buffer typing predates Node's generic Buffer<ArrayBufferLike>.
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  if (workbook.properties.date1904) throw new Error("Workbook uses the 1904 date system; the importer only supports the 1900 system.");
  return workbook;
}

async function readOptional(file: string): Promise<Buffer | null> {
  try {
    return await readFile(file);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

export async function importP2Sources(options: P2ImportOptions): Promise<P2ImportResult> {
  const workbookBuffer = await readFile(path.join(options.sourceDir, options.workbookFile));
  const workbook = await loadWorkbook(workbookBuffer);
  const inspectionSheet = readSheet(workbook, SHEET_INSPECTIONS);
  const disciplineSheet = readSheet(workbook, SHEET_DISCIPLINES);
  const districtSheet = readSheet(workbook, SHEET_DISTRICTS);
  const inspections = normaliseInspections(inspectionSheet);
  const disciplines = normaliseInspectorDisciplines(disciplineSheet);
  const districts = normaliseInspectorDistricts(districtSheet);

  const importedAt = new Date().toISOString();
  const logicBuffer = await readOptional(path.join(options.sourceDir, options.logicFile));
  const logicReference: P2AssignmentLogicReference = logicBuffer
    ? { available: true, fileName: options.logicFile, content: logicBuffer.toString("utf8"), sha256: sha256(logicBuffer), importedAt }
    : { available: false, fileName: options.logicFile, content: null, sha256: null, importedAt };

  const manifest: P2SourceManifest = {
    workbookFileName: options.workbookFile,
    workbookSha256: sha256(workbookBuffer),
    importedAt,
    sheets: [inspectionSheet, disciplineSheet, districtSheet].map((s) => ({ name: s.name, dataRows: s.rows.length })),
    scheduleDates: summariseScheduleDates(inspections),
    dataChecks: buildDataChecks(inspections, disciplines, districts),
  };

  const store = createJsonFileCollectionStore(options.dataDir);
  await store.write("p2_inspections", inspections);
  await store.write("p2_inspector_disciplines", disciplines);
  await store.write("p2_inspector_districts", districts);
  await store.write("p2_assignment_logic_reference", logicReference);
  await store.write("p2_poc_assumptions", P2_POC_ASSUMPTIONS);
  for (const name of P2_RUNTIME_COLLECTIONS) {
    if ((await store.read(name)) === null) await store.write(name, []);
  }
  // Written last: its presence means the import completed.
  await store.write("p2_source_manifest", manifest);
  return { manifest, logicReference };
}
