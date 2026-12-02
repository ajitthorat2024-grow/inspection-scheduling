import {
  buildDataChecks,
  excelSerialToDate,
  normaliseInspections,
  normaliseInspectorDisciplines,
  normaliseInspectorDistricts,
  normaliseScheduleDate,
  normaliseStartTime,
  normaliseText,
  summariseScheduleDates,
  type RawCell,
  type RawSheet,
} from "@/server/p2/import/normalize-workbook";

const INSPECTION_HEADER = [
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
];

const utc = (iso: string) => new Date(`${iso}Z`);

function inspectionRow(overrides: Partial<Record<string, RawCell>> = {}): RawCell[] {
  const base: Record<string, RawCell> = {
    SERV_PROV_CODE: "MECKLENBURG",
    RecordID: "RES-ALT-26-001673",
    RecordType: "Building/Residential/Alteration/NA",
    "Inspection Team": "Ren/Add/Garages 0 -40K Inspection Team",
    InspectionNo: 702666,
    InspectionType: "FI - Final Inspection",
    ScheduleDate: utc("2026-09-23T00:00:00"),
    ScheduledStartTime: null,
    InspectorName: "Jane Doe",
    RecordTypeAlias: "Residential Alteration Permit",
    SITE_ADDR: "316 BALDWIN AV ",
    SITECITY: "CHARLOTTE",
    SITESTATE: "NC",
    SITEZIP: 28204,
    ParcelNumber: 12511409,
    InspectionDistrict: 125,
    ...overrides,
  };
  return INSPECTION_HEADER.map((h) => base[h] ?? null);
}

function inspectionSheet(rows: RawCell[][], header = INSPECTION_HEADER): RawSheet {
  return { name: "Inspections Due", header, rows: rows.map((cells, i) => ({ rowNumber: i + 2, cells })) };
}

describe("excelSerialToDate", () => {
  it("converts 1900-system serials (the workbook's 46288 is 23 Sep 2026)", () => {
    expect(excelSerialToDate(46288).toISOString()).toBe("2026-09-23T00:00:00.000Z");
    expect(excelSerialToDate(0.3333333333).toISOString()).toBe("1899-12-30T08:00:00.000Z");
  });
});

describe("normaliseText", () => {
  it("trims, stringifies numbers, and treats blank or NULL as missing", () => {
    expect(normaliseText("  316 BALDWIN AV ")).toBe("316 BALDWIN AV");
    expect(normaliseText(125)).toBe("125");
    expect(normaliseText("NULL")).toBeNull();
    expect(normaliseText("null")).toBeNull();
    expect(normaliseText("   ")).toBeNull();
    expect(normaliseText(null)).toBeNull();
  });
});

describe("normaliseScheduleDate", () => {
  it("returns the date part with no note for a plain date", () => {
    expect(normaliseScheduleDate(utc("2026-09-23T00:00:00"))).toEqual({ date: "2026-09-23", note: null });
    expect(normaliseScheduleDate(46288)).toEqual({ date: "2026-09-23", note: null });
  });

  it("keeps the date but notes a time component instead of using it", () => {
    const result = normaliseScheduleDate(utc("2026-09-23T01:10:00"));
    expect(result.date).toBe("2026-09-23");
    expect(result.note).toMatch(/also contains a time \(01:10\)/);
  });

  it("leaves unrecognisable values unresolved with a note", () => {
    expect(normaliseScheduleDate("next Tuesday")).toEqual({
      date: null,
      note: expect.stringMatching(/not a recognisable date/),
    });
    expect(normaliseScheduleDate(null)).toEqual({ date: null, note: null });
  });
});

describe("normaliseStartTime", () => {
  it("accepts Excel time values and fractions", () => {
    expect(normaliseStartTime(utc("1899-12-30T08:00:00")).time).toBe("08:00");
    expect(normaliseStartTime(0.5625).time).toBe("13:30");
  });

  it("accepts unambiguous 24-hour and 12-hour strings", () => {
    expect(normaliseStartTime("9:05").time).toBe("09:05");
    expect(normaliseStartTime("08:00:00").time).toBe("08:00");
    expect(normaliseStartTime("10:00:00").time).toBe("10:00");
    // Seconds other than :00 would be dropped, so they are not guessed.
    expect(normaliseStartTime("08:00:30").time).toBeNull();
    expect(normaliseStartTime("1:10 PM").time).toBe("13:10");
    expect(normaliseStartTime("12:00 PM").time).toBe("12:00");
    expect(normaliseStartTime("12:15 AM").time).toBe("00:15");
  });

  it("does not guess mixed-clock values such as '13:10 PM'", () => {
    const result = normaliseStartTime("13:10 PM");
    expect(result.time).toBeNull();
    expect(result.note).toMatch(/"13:10 PM" is not an unambiguous time/);
  });

  it("rejects full dates and out-of-range numbers", () => {
    expect(normaliseStartTime(utc("2026-09-23T08:00:00")).time).toBeNull();
    expect(normaliseStartTime(46288).time).toBeNull();
  });

  it("treats a blank cell as no start time, without a note", () => {
    expect(normaliseStartTime(null)).toEqual({ time: null, note: null });
    expect(normaliseStartTime("NULL")).toEqual({ time: null, note: null });
  });
});

describe("normaliseInspections", () => {
  it("maps every column, keeps raw values, and cites the source row", () => {
    const [inspection] = normaliseInspections(
      inspectionSheet([inspectionRow({ ScheduledStartTime: utc("1899-12-30T10:00:00") })]),
    );
    expect(inspection).toEqual({
      id: "702666",
      sourceRef: { sheet: "Inspections Due", row: 2 },
      servProvCode: "MECKLENBURG",
      recordId: "RES-ALT-26-001673",
      recordType: "Building/Residential/Alteration/NA",
      recordTypeAlias: "Residential Alteration Permit",
      inspectionTeam: "Ren/Add/Garages 0 -40K Inspection Team",
      inspectionNo: "702666",
      inspectionType: "FI - Final Inspection",
      scheduleDate: "2026-09-23",
      scheduleDateRaw: "2026-09-23 00:00 (Excel date value)",
      scheduledStartTime: "10:00",
      scheduledStartTimeRaw: "10:00 (Excel time value)",
      currentInspectorName: "Jane Doe",
      siteAddress: "316 BALDWIN AV",
      siteCity: "CHARLOTTE",
      siteState: "NC",
      siteZip: "28204",
      parcelNumber: "12511409",
      inspectionDistrict: "125",
      normalisationNotes: [],
    });
  });

  it("leaves a missing district and NULL team as null — never derived from the parcel number", () => {
    const [inspection] = normaliseInspections(
      inspectionSheet([inspectionRow({ InspectionDistrict: null, "Inspection Team": "NULL" })]),
    );
    expect(inspection.inspectionDistrict).toBeNull();
    expect(inspection.inspectionTeam).toBeNull();
    expect(inspection.parcelNumber).toBe("12511409");
  });

  it("records normalisation notes for ambiguous date/time cells", () => {
    const [inspection] = normaliseInspections(
      inspectionSheet([
        inspectionRow({ ScheduleDate: utc("2026-09-23T01:10:00"), ScheduledStartTime: "13:10 PM" }),
      ]),
    );
    expect(inspection.scheduledStartTime).toBeNull();
    expect(inspection.scheduledStartTimeRaw).toBe("13:10 PM");
    expect(inspection.normalisationNotes).toHaveLength(2);
  });

  it("fails loudly on a missing column, blank InspectionNo, or duplicate InspectionNo", () => {
    expect(() => normaliseInspections(inspectionSheet([], INSPECTION_HEADER.slice(1)))).toThrow(/SERV_PROV_CODE/);
    expect(() => normaliseInspections(inspectionSheet([inspectionRow({ InspectionNo: null })]))).toThrow(/blank/);
    expect(() => normaliseInspections(inspectionSheet([inspectionRow(), inspectionRow()]))).toThrow(/duplicate/);
  });
});

describe("inspector sheets", () => {
  it("keeps one record per source row with its row reference", () => {
    const disciplines = normaliseInspectorDisciplines({
      name: "Inspector-Discipline",
      header: ["INSPECTOR_ID", "INSPECTOR_NAME", "INSP_DISCIPLINE"],
      rows: [
        { rowNumber: 2, cells: ["ABC", "Ann Bee", "Commercial - Building"] },
        { rowNumber: 3, cells: ["ABC", "Ann Bee", "Commercial - Electrical"] },
      ],
    });
    expect(disciplines).toEqual([
      { inspectorId: "ABC", inspectorName: "Ann Bee", discipline: "Commercial - Building", sourceRef: { sheet: "Inspector-Discipline", row: 2 } },
      { inspectorId: "ABC", inspectorName: "Ann Bee", discipline: "Commercial - Electrical", sourceRef: { sheet: "Inspector-Discipline", row: 3 } },
    ]);

    const districts = normaliseInspectorDistricts({
      name: "Inspector-District",
      header: ["INSPECTOR_ID", "INSPECTOR_NAME", "INSP_DISTRICT"],
      rows: [{ rowNumber: 2, cells: ["ABC", "Ann Bee", 125] }],
    });
    expect(districts[0].district).toBe("125");
  });
});

describe("summary and data checks", () => {
  const inspections = normaliseInspections(
    inspectionSheet([
      inspectionRow({ InspectionNo: 1 }),
      inspectionRow({ InspectionNo: 2, InspectionDistrict: null, InspectorName: "Jane Q Doe" }),
      inspectionRow({ InspectionNo: 3, InspectorName: null, ScheduledStartTime: "13:10 PM" }),
    ]),
  );
  const disciplines = normaliseInspectorDisciplines({
    name: "Inspector-Discipline",
    header: ["INSPECTOR_ID", "INSPECTOR_NAME", "INSP_DISCIPLINE"],
    rows: [
      { rowNumber: 2, cells: ["JD", "Jane Doe", "X"] },
      { rowNumber: 3, cells: ["NODIST", "No District", "X"] },
    ],
  });
  const districts = normaliseInspectorDistricts({
    name: "Inspector-District",
    header: ["INSPECTOR_ID", "INSPECTOR_NAME", "INSP_DISTRICT"],
    rows: [{ rowNumber: 2, cells: ["JD", "Jane Doe", 1] }],
  });
  const checks = Object.fromEntries(buildDataChecks(inspections, disciplines, districts).map((c) => [c.id, c]));

  it("counts inspections per schedule date", () => {
    expect(summariseScheduleDates(inspections)).toEqual([{ date: "2026-09-23", inspectionCount: 3 }]);
  });

  it("reports source gaps as plain counts with examples", () => {
    expect(checks["inspection-missing-district"].count).toBe(1);
    expect(checks["inspection-no-current-inspector"].count).toBe(1);
    expect(checks["inspection-start-time-unparsed"].count).toBe(1);
    expect(checks["current-name-not-in-discipline-sheet"].examples).toEqual(["Jane Q Doe"]);
    expect(checks["discipline-inspector-without-districts"].examples).toEqual(["NODIST (No District)"]);
    expect(checks["discipline-duplicate"].count).toBe(0);
  });
});
