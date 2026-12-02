/** @jest-environment node */
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import ExcelJS from "exceljs";
import { importP2Sources } from "@/server/p2/import/import-sources";
import { createJsonFileCollectionStore } from "@/server/p2/store/json-file-store";
import { P2_TRAVEL_SIMULATION } from "@/server/p2/travel-simulation";

const INSPECTION_FILE = "Inspection_Data_I2I_High_Load_20pct.xlsx";
const TRAVEL_WORKBOOK_FILE = "P2_Inspector_Travel_Input.xlsx";

async function writeWorkbook(file: string, sheets: Record<string, unknown[][]>): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) {
    const sheet = workbook.addWorksheet(name);
    for (const row of rows) sheet.addRow(row);
  }
  await workbook.xlsx.writeFile(file);
}

const INSPECTION_HEADER = [
  "SERV_PROV_CODE", "RecordID", "RecordType", "Inspection Team", "InspectionNo", "InspectionType", "ScheduleDate", "ScheduledStartTime",
  "InspectorName", "RecordTypeAlias", "SITE_ADDR", "SITECITY", "SITESTATE", "SITEZIP", "ParcelNumber", "InspectionDistrict",
];

/** A minimal inspection workbook — with decoy travel-like sheets that must be ignored. */
async function writeInspectionWorkbook(file: string): Promise<void> {
  await writeWorkbook(file, {
    "Inspections Due": [
      INSPECTION_HEADER,
      ["MECKLENBURG", "R-1", "Res", "Team A", 1001, "Final", new Date("2026-09-23T00:00:00Z"), null, "Michael Burke", "Alias", "1 Main", "CHARLOTTE", "NC", 28202, 123, 30],
    ],
    "Inspector-Discipline": [["INSPECTOR_ID", "INSPECTOR_NAME", "INSP_DISCIPLINE"], ["BURKEMJ", "Michael Burke", "Res Reno <40K - Electrical"]],
    "Inspector-District": [["INSPECTOR_ID", "INSPECTOR_NAME", "INSP_DISTRICT"], ["BURKEMJ", "Michael Burke", 30]],
    // Decoys: travel data must come only from the supplemental travel workbook.
    "Inspector Start District": [["INSPECTOR_ID", "INSPECTOR_NAME", "START_DISTRICT"], ["BURKEMJ", "Michael Burke", 999]],
    "Travel Time Matrix": [["FROM_DISTRICT", "TO_DISTRICT", "MIN_TRAVEL_MINUTES", "MAX_TRAVEL_MINUTES"], [999, 30, 1, 2]],
  });
}

/** Like the supplied file: the two travel sheets are named Sheet1 and Sheet2. */
async function writeTravelWorkbook(file: string): Promise<void> {
  await writeWorkbook(file, {
    Sheet1: [["INSPECTOR_ID", "INSPECTOR_NAME", "START_DISTRICT"], ["BURKEMJ", "Michael Burke", 25]],
    Sheet2: [
      ["FROM_DISTRICT", "TO_DISTRICT", "MIN_TRAVEL_MINUTES", "MAX_TRAVEL_MINUTES"],
      [25, 30, 20, 35],
      [30, 30, 5, 15],
    ],
  });
}

const fingerprint = async (file: string) => ({
  sha256: createHash("sha256").update(await readFile(file)).digest("hex"),
  mtimeMs: (await stat(file)).mtimeMs,
  size: (await stat(file)).size,
});

describe("P2 source import with the supplemental travel workbook", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "p2-import-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const options = () => ({
    sourceDir: dir,
    dataDir: path.join(dir, "out"),
    workbookFile: INSPECTION_FILE,
    logicFile: "logic.js",
  });

  it("9. leaves the original inspection workbook (and the travel workbook) unchanged", async () => {
    await writeInspectionWorkbook(path.join(dir, INSPECTION_FILE));
    await writeTravelWorkbook(path.join(dir, TRAVEL_WORKBOOK_FILE));
    const before = await fingerprint(path.join(dir, INSPECTION_FILE));
    const travelBefore = await fingerprint(path.join(dir, TRAVEL_WORKBOOK_FILE));
    const { manifest } = await importP2Sources(options());
    expect(await fingerprint(path.join(dir, INSPECTION_FILE))).toEqual(before);
    expect(await fingerprint(path.join(dir, TRAVEL_WORKBOOK_FILE))).toEqual(travelBefore);
    // Its sheet list is still read exactly as supplied, and its hash is recorded.
    expect(manifest.workbookSha256).toBe(before.sha256);
    expect(manifest.sheets.map((s) => s.name)).toEqual(["Inspections Due", "Inspector-Discipline", "Inspector-District"]);
  });

  it("no longer reads a travel workbook: travel is simulated, and the POC travel settings are stored with the assumptions", async () => {
    await writeInspectionWorkbook(path.join(dir, INSPECTION_FILE));
    await writeTravelWorkbook(path.join(dir, TRAVEL_WORKBOOK_FILE));
    const { manifest } = await importP2Sources(options());
    expect(manifest).not.toHaveProperty("travelInput");
    const store = createJsonFileCollectionStore(path.join(dir, "out"));
    expect((await store.read("p2_poc_assumptions"))?.travelSimulation).toEqual(P2_TRAVEL_SIMULATION);
  });
});
