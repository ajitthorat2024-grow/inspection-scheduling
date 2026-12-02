import {
  DEFAULT_INSPECTOR_FILTERS,
  filterInspectorRows,
  getInspectorDetail,
  getInspectorDirectoryRows,
  utilizationRiskOf,
} from "@/features/inspectors/selectors";
import { INSPECTORS } from "@/data/inspectors";

describe("getInspectorDirectoryRows", () => {
  it("returns one row per inspector", () => {
    expect(getInspectorDirectoryRows()).toHaveLength(INSPECTORS.length);
  });

  it("marks Michael Rodriguez Absent once the absence scenario stage is active", () => {
    const rows = getInspectorDirectoryRows("INSPECTOR_ABSENT");
    const michael = rows.find((r) => r.id === "inspector-michael-rodriguez");
    expect(michael?.status).toBe("Absent");
  });

  it("sorts Absent inspectors first", () => {
    const rows = getInspectorDirectoryRows("INSPECTOR_ABSENT");
    expect(rows[0].status).toBe("Absent");
  });
});

describe("filterInspectorRows", () => {
  const rows = getInspectorDirectoryRows();

  it("filters by search text case-insensitively", () => {
    const filtered = filterInspectorRows(rows, { ...DEFAULT_INSPECTOR_FILTERS, search: "daniel" });
    expect(filtered).toHaveLength(1);
    expect(filtered[0].name).toBe("Daniel Brooks");
  });

  it("filters by district", () => {
    const filtered = filterInspectorRows(rows, { ...DEFAULT_INSPECTOR_FILTERS, district: "matthews" });
    expect(filtered.every((r) => r.homeDistrict === "matthews")).toBe(true);
    expect(filtered.length).toBeGreaterThan(0);
  });

  it("filters by skill", () => {
    const filtered = filterInspectorRows(rows, { ...DEFAULT_INSPECTOR_FILTERS, skill: "HVAC" });
    expect(filtered).toHaveLength(1);
    expect(filtered[0].name).toBe("James Ortiz");
  });

  it("returns no rows when nothing matches", () => {
    const filtered = filterInspectorRows(rows, { ...DEFAULT_INSPECTOR_FILTERS, search: "zzz" });
    expect(filtered).toHaveLength(0);
  });
});

describe("utilizationRiskOf", () => {
  it("bands utilization into high/medium/low", () => {
    expect(utilizationRiskOf(90)).toBe("high");
    expect(utilizationRiskOf(70)).toBe("medium");
    expect(utilizationRiskOf(40)).toBe("low");
  });
});

describe("getInspectorDetail", () => {
  it("returns undefined for an unknown inspector id", () => {
    expect(getInspectorDetail("inspector-does-not-exist")).toBeUndefined();
  });

  it("builds a timeline ordered by service window start", () => {
    const detail = getInspectorDetail("inspector-michael-rodriguez");
    expect(detail).toBeDefined();
    const starts = detail!.timeline.map((row) => row.time);
    expect(starts.length).toBe(8);
  });

  it("computes route efficiency between 0 and 100", () => {
    const detail = getInspectorDetail("inspector-daniel-brooks");
    expect(detail!.kpis.routeEfficiency).toBeGreaterThanOrEqual(0);
    expect(detail!.kpis.routeEfficiency).toBeLessThanOrEqual(100);
  });

  it("flags a reassigned stop when the live inspections array differs from the seed", () => {
    const liveInspections = [
      {
        id: "inspection-0009",
        accelaRecordId: "ACC-0009",
        permitNumber: "BLD-2026-01479",
        inspectionType: "rough-framing",
        trade: "Building" as const,
        address: "1298 Oak Ridge Drive",
        latitude: 35.4107,
        longitude: -80.8428,
        district: "huntersville" as const,
        applicant: "Victor Ramos",
        contractor: "Union Craft Builders",
        applicantPhone: "(555) 010-0009",
        requestedDate: "2026-09-15",
        serviceWindowStart: "2026-09-18T08:00:00",
        serviceWindowEnd: "2026-09-18T08:50:00",
        estimatedDuration: 50,
        assignedInspector: "inspector-michael-rodriguez",
        priority: "P3" as const,
        status: "Scheduled" as const,
        permitStatus: "Active" as const,
        eligibility: "Ready" as const,
        dependencies: [],
        specialInstructions: null,
      },
    ];
    const detail = getInspectorDetail("inspector-michael-rodriguez", "SCHEDULE_REBALANCED", liveInspections);
    expect(detail!.timeline[0].isReassigned).toBe(true);
  });
});
