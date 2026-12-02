import type {
  P2DataCheck,
  P2Inspection,
  P2InspectorDiscipline,
  P2InspectorDistrict,
  P2SourceRef,
} from "@/types/p2";

/**
 * Pure normalisation of the three P2 workbook sheets into source-derived
 * records. Format conversion only: Excel dates/times → ISO strings, "NULL"
 * and blanks → null, trimming. It never maps disciplines, infers districts,
 * flags remote inspections, or otherwise interprets business meaning — that
 * is the Foundry agent's job. Raw values are kept wherever a conversion
 * happens so the agent (and a reviewer) can see exactly what the source said.
 *
 * No "server-only" import: the standalone import script and Jest both use
 * this module directly.
 */

export type RawCell = string | number | boolean | Date | null;

export interface RawSheet {
  name: string;
  header: string[];
  rows: { rowNumber: number; cells: RawCell[] }[];
}

export const SHEET_INSPECTIONS = "Inspections Due";
export const SHEET_DISCIPLINES = "Inspector-Discipline";
export const SHEET_DISTRICTS = "Inspector-District";

const INSPECTION_COLUMNS = [
  "SERV_PROV_CODE",
  "RecordID",
  "RecordType",
  "Inspection Team",
  "InspectionNo",
  "InspectionType",
  "ScheduleDate",
  "ScheduledStartTime",
  "InspectorName",
  "RecordTypeAlias",
  "SITE_ADDR",
  "SITECITY",
  "SITESTATE",
  "SITEZIP",
  "ParcelNumber",
  "InspectionDistrict",
] as const;
const DISCIPLINE_COLUMNS = ["INSPECTOR_ID", "INSPECTOR_NAME", "INSP_DISCIPLINE"] as const;
const DISTRICT_COLUMNS = ["INSPECTOR_ID", "INSPECTOR_NAME", "INSP_DISTRICT"] as const;

/** Excel's 1900 date system epoch (serial 0), accounting for the 1900 leap-year bug. */
const EXCEL_EPOCH_UTC_MS = Date.UTC(1899, 11, 30);
const MS_PER_DAY = 86_400_000;
/** Excel stores a time-only value as a date on this (serial 0) day. */
const TIME_ONLY_DATE = "1899-12-30";

function pad2(n: number): string {
  return n.toString().padStart(2, "0");
}

function isoDateUtc(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function clockUtc(d: Date): string {
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

/** Converts an Excel serial number to a UTC Date, rounded to the nearest minute. */
export function excelSerialToDate(serial: number): Date {
  const ms = EXCEL_EPOCH_UTC_MS + serial * MS_PER_DAY;
  return new Date(Math.round(ms / 60_000) * 60_000);
}

/** Returns a trimmed string, or null for blank / "NULL" cells. Numbers are stringified. */
export function normaliseText(value: RawCell): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  const text = String(value).trim();
  if (text === "" || text.toUpperCase() === "NULL") return null;
  return text;
}

/** Human-readable raw form of a cell, for the `*Raw` fields. */
export function describeRaw(value: RawCell): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const date = isoDateUtc(value);
    const time = clockUtc(value);
    return date === TIME_ONLY_DATE ? `${time} (Excel time value)` : `${date} ${time} (Excel date value)`;
  }
  return String(value);
}

export interface NormalisedDate {
  date: string | null;
  note: string | null;
}

export function normaliseScheduleDate(value: RawCell): NormalisedDate {
  let d: Date | null = null;
  if (value instanceof Date) d = value;
  else if (typeof value === "number") d = excelSerialToDate(value);
  else if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return { date: value.trim(), note: null };
  }

  if (!d) {
    return value === null || normaliseText(value) === null
      ? { date: null, note: null }
      : { date: null, note: `ScheduleDate "${describeRaw(value)}" is not a recognisable date; left unresolved.` };
  }
  const time = clockUtc(d);
  return {
    date: isoDateUtc(d),
    note:
      time === "00:00"
        ? null
        : `ScheduleDate cell also contains a time (${time}); only the date part is used as the schedule date.`,
  };
}

export interface NormalisedTime {
  time: string | null;
  note: string | null;
}

const TIME_24H = /^([01]?\d|2[0-3]):([0-5]\d)(?::00)?$/;
const TIME_12H = /^(0?[1-9]|1[0-2]):([0-5]\d)\s*([AaPp][Mm])$/;

/**
 * Only unambiguous formats become HH:MM: an Excel time value, "HH:MM" or
 * "HH:MM:00" (24-hour), or "h:mm AM/PM" with an hour of 1–12. Anything else — for
 * example "13:10 PM", which mixes both clocks — stays null with a note, so
 * the raw value is surfaced instead of silently guessed.
 */
export function normaliseStartTime(value: RawCell): NormalisedTime {
  if (value === null || value === undefined) return { time: null, note: null };

  if (value instanceof Date) {
    if (isoDateUtc(value) !== TIME_ONLY_DATE) {
      return { time: null, note: `ScheduledStartTime "${describeRaw(value)}" is a full date, not a time; left unresolved.` };
    }
    return { time: clockUtc(value), note: null };
  }
  if (typeof value === "number") {
    if (value >= 0 && value < 1) return { time: clockUtc(excelSerialToDate(value)), note: null };
    return { time: null, note: `ScheduledStartTime "${value}" is not a time-of-day value; left unresolved.` };
  }

  const text = normaliseText(value);
  if (text === null) return { time: null, note: null };

  const h24 = TIME_24H.exec(text);
  if (h24) return { time: `${pad2(Number(h24[1]))}:${h24[2]}`, note: null };

  const h12 = TIME_12H.exec(text);
  if (h12) {
    const hour12 = Number(h12[1]);
    const isPm = h12[3].toUpperCase() === "PM";
    const hour24 = (hour12 % 12) + (isPm ? 12 : 0);
    return { time: `${pad2(hour24)}:${h12[2]}`, note: null };
  }

  return {
    time: null,
    note: `ScheduledStartTime "${text}" is not an unambiguous time; left unresolved for client confirmation.`,
  };
}

function columnIndex(sheet: RawSheet, required: readonly string[]): Record<string, number> {
  const header = sheet.header.map((h) => h.trim());
  const index: Record<string, number> = {};
  const missing: string[] = [];
  for (const column of required) {
    const i = header.indexOf(column);
    if (i === -1) missing.push(column);
    else index[column] = i;
  }
  if (missing.length > 0) {
    throw new Error(`Sheet "${sheet.name}" is missing expected column(s): ${missing.join(", ")}`);
  }
  return index;
}

function cellGetter(sheet: RawSheet, required: readonly string[]) {
  const index = columnIndex(sheet, required);
  return (cells: RawCell[], column: string): RawCell => cells[index[column]] ?? null;
}

function ref(sheet: RawSheet, rowNumber: number): P2SourceRef {
  return { sheet: sheet.name, row: rowNumber };
}

export function normaliseInspections(sheet: RawSheet): P2Inspection[] {
  const get = cellGetter(sheet, INSPECTION_COLUMNS);
  const seen = new Set<string>();
  const result: P2Inspection[] = [];

  for (const { rowNumber, cells } of sheet.rows) {
    const inspectionNo = normaliseText(get(cells, "InspectionNo"));
    if (inspectionNo === null) {
      throw new Error(`${sheet.name} row ${rowNumber}: InspectionNo is blank; every inspection needs a source identifier.`);
    }
    if (seen.has(inspectionNo)) {
      throw new Error(`${sheet.name} row ${rowNumber}: duplicate InspectionNo ${inspectionNo}.`);
    }
    seen.add(inspectionNo);

    const scheduleDateCell = get(cells, "ScheduleDate");
    const startTimeCell = get(cells, "ScheduledStartTime");
    const date = normaliseScheduleDate(scheduleDateCell);
    const start = normaliseStartTime(startTimeCell);

    result.push({
      id: inspectionNo,
      sourceRef: ref(sheet, rowNumber),
      servProvCode: normaliseText(get(cells, "SERV_PROV_CODE")),
      recordId: normaliseText(get(cells, "RecordID")),
      recordType: normaliseText(get(cells, "RecordType")),
      recordTypeAlias: normaliseText(get(cells, "RecordTypeAlias")),
      inspectionTeam: normaliseText(get(cells, "Inspection Team")),
      inspectionNo,
      inspectionType: normaliseText(get(cells, "InspectionType")),
      scheduleDate: date.date,
      scheduleDateRaw: describeRaw(scheduleDateCell),
      scheduledStartTime: start.time,
      scheduledStartTimeRaw: describeRaw(startTimeCell),
      currentInspectorName: normaliseText(get(cells, "InspectorName")),
      siteAddress: normaliseText(get(cells, "SITE_ADDR")),
      siteCity: normaliseText(get(cells, "SITECITY")),
      siteState: normaliseText(get(cells, "SITESTATE")),
      siteZip: normaliseText(get(cells, "SITEZIP")),
      parcelNumber: normaliseText(get(cells, "ParcelNumber")),
      inspectionDistrict: normaliseText(get(cells, "InspectionDistrict")),
      normalisationNotes: [date.note, start.note].filter((n): n is string => n !== null),
    });
  }
  return result;
}

function normaliseInspectorRows<T>(
  sheet: RawSheet,
  columns: readonly [string, string, string],
  build: (inspectorId: string, inspectorName: string | null, value: string | null, sourceRef: P2SourceRef) => T,
): T[] {
  const get = cellGetter(sheet, columns);
  const [idColumn, nameColumn, valueColumn] = columns;
  const result: T[] = [];
  for (const { rowNumber, cells } of sheet.rows) {
    const inspectorId = normaliseText(get(cells, idColumn));
    if (inspectorId === null) {
      throw new Error(`${sheet.name} row ${rowNumber}: ${idColumn} is blank; every row needs an inspector identifier.`);
    }
    result.push(
      build(inspectorId, normaliseText(get(cells, nameColumn)), normaliseText(get(cells, valueColumn)), ref(sheet, rowNumber)),
    );
  }
  return result;
}

export function normaliseInspectorDisciplines(sheet: RawSheet): P2InspectorDiscipline[] {
  return normaliseInspectorRows(sheet, DISCIPLINE_COLUMNS, (inspectorId, inspectorName, discipline, sourceRef) => ({
    inspectorId,
    inspectorName,
    discipline,
    sourceRef,
  }));
}

export function normaliseInspectorDistricts(sheet: RawSheet): P2InspectorDistrict[] {
  return normaliseInspectorRows(sheet, DISTRICT_COLUMNS, (inspectorId, inspectorName, district, sourceRef) => ({
    inspectorId,
    inspectorName,
    district,
    sourceRef,
  }));
}

export function summariseScheduleDates(inspections: P2Inspection[]): { date: string; inspectionCount: number }[] {
  const counts = new Map<string, number>();
  for (const inspection of inspections) {
    if (inspection.scheduleDate) counts.set(inspection.scheduleDate, (counts.get(inspection.scheduleDate) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, inspectionCount]) => ({ date, inspectionCount }));
}

const MAX_EXAMPLES = 8;

function check(id: string, description: string, examples: string[]): P2DataCheck {
  return { id, description, count: examples.length, examples: examples.slice(0, MAX_EXAMPLES) };
}

function row(r: P2SourceRef): string {
  return `row ${r.row}`;
}

/**
 * Factual, import-time counts of gaps and inconsistencies in the raw source,
 * for the import report. These are observations about the data only — they
 * do not decide eligibility or schedulability, and they are not the agent's
 * unresolved items.
 */
export function buildDataChecks(
  inspections: P2Inspection[],
  disciplines: P2InspectorDiscipline[],
  districts: P2InspectorDistrict[],
): P2DataCheck[] {
  const disciplineNames = new Set(disciplines.map((d) => d.inspectorName).filter((n): n is string => n !== null));
  const disciplineIds = new Set(disciplines.map((d) => d.inspectorId));
  const districtIds = new Set(districts.map((d) => d.inspectorId));

  const namesById = new Map<string, Set<string>>();
  for (const r of [...disciplines, ...districts]) {
    if (!r.inspectorName) continue;
    const names = namesById.get(r.inspectorId) ?? new Set<string>();
    names.add(r.inspectorName);
    namesById.set(r.inspectorId, names);
  }

  const unmatchedCurrentNames = [
    ...new Set(
      inspections
        .map((i) => i.currentInspectorName)
        .filter((n): n is string => n !== null && !disciplineNames.has(n)),
    ),
  ].sort();

  const duplicates = <T extends { inspectorId: string; sourceRef: P2SourceRef }>(rows: T[], value: (r: T) => string | null) => {
    const seen = new Set<string>();
    const dupes: string[] = [];
    for (const r of rows) {
      const key = `${r.inspectorId}|${value(r)}`;
      if (seen.has(key)) dupes.push(`${row(r.sourceRef)}: ${r.inspectorId} / ${value(r)}`);
      seen.add(key);
    }
    return dupes;
  };

  return [
    check(
      "inspection-missing-district",
      "Inspections with no InspectionDistrict",
      inspections.filter((i) => !i.inspectionDistrict).map((i) => `${i.inspectionNo} (${row(i.sourceRef)})`),
    ),
    check(
      "inspection-missing-team",
      "Inspections with no Inspection Team (blank or NULL)",
      inspections.filter((i) => !i.inspectionTeam).map((i) => `${i.inspectionNo} (${row(i.sourceRef)}, ${i.recordType ?? "no record type"})`),
    ),
    check(
      "inspection-missing-type",
      "Inspections with no InspectionType",
      inspections.filter((i) => !i.inspectionType).map((i) => `${i.inspectionNo} (${row(i.sourceRef)})`),
    ),
    check(
      "inspection-missing-date",
      "Inspections with no usable ScheduleDate",
      inspections.filter((i) => !i.scheduleDate).map((i) => `${i.inspectionNo} (${row(i.sourceRef)})`),
    ),
    check(
      "inspection-date-has-time",
      "ScheduleDate cells that also contain a time of day",
      inspections
        .filter((i) => i.normalisationNotes.some((n) => n.startsWith("ScheduleDate cell also contains a time")))
        .map((i) => `${i.inspectionNo} (${row(i.sourceRef)}): ${i.scheduleDateRaw}`),
    ),
    check(
      "inspection-start-time-unparsed",
      "ScheduledStartTime values present but not an unambiguous time",
      inspections
        .filter((i) => i.scheduledStartTimeRaw !== null && i.scheduledStartTime === null)
        .map((i) => `${i.inspectionNo} (${row(i.sourceRef)}): "${i.scheduledStartTimeRaw}"`),
    ),
    check(
      "inspection-has-start-time",
      "Inspections with a parsed ScheduledStartTime",
      inspections
        .filter((i) => i.scheduledStartTime !== null)
        .map((i) => `${i.inspectionNo} (${row(i.sourceRef)}): ${i.scheduledStartTime}`),
    ),
    check(
      "inspection-no-current-inspector",
      "Inspections with no current InspectorName in the source",
      inspections.filter((i) => !i.currentInspectorName).map((i) => `${i.inspectionNo} (${row(i.sourceRef)})`),
    ),
    check(
      "current-name-not-in-discipline-sheet",
      "Current InspectorName values with no exact name match in Inspector-Discipline",
      unmatchedCurrentNames,
    ),
    check(
      "discipline-inspector-without-districts",
      "Inspector IDs in Inspector-Discipline with no Inspector-District rows",
      [...disciplineIds].filter((id) => !districtIds.has(id)).sort().map((id) => `${id} (${[...(namesById.get(id) ?? [])].join(" / ")})`),
    ),
    check(
      "district-inspector-without-disciplines",
      "Inspector IDs in Inspector-District with no Inspector-Discipline rows",
      [...districtIds].filter((id) => !disciplineIds.has(id)).sort().map((id) => `${id} (${[...(namesById.get(id) ?? [])].join(" / ")})`),
    ),
    check(
      "inspector-id-multiple-names",
      "Inspector IDs that appear with more than one name across the inspector sheets",
      [...namesById.entries()].filter(([, names]) => names.size > 1).map(([id, names]) => `${id}: ${[...names].join(" / ")}`),
    ),
    check(
      "discipline-blank",
      "Inspector-Discipline rows with a blank discipline",
      disciplines.filter((d) => !d.discipline).map((d) => `${row(d.sourceRef)}: ${d.inspectorId}`),
    ),
    check(
      "district-blank",
      "Inspector-District rows with a blank district",
      districts.filter((d) => !d.district).map((d) => `${row(d.sourceRef)}: ${d.inspectorId}`),
    ),
    check("discipline-duplicate", "Duplicate inspector/discipline rows", duplicates(disciplines, (d) => d.discipline)),
    check("district-duplicate", "Duplicate inspector/district rows", duplicates(districts, (d) => d.district)),
  ];
}
