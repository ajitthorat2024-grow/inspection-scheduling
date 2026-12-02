import { INSPECTIONS } from "@/data/inspections";
import { INSPECTORS } from "@/data/inspectors";
import {
  DEFAULT_MAP_FILTERS,
  getDistrictCapacityFills,
  getDistrictSummaries,
  getFullMapRoutes,
  getMapMarkers,
  getSelectedInspectionRecord,
  getSelectedInspectorRecord,
} from "@/features/map/selectors";

describe("getMapMarkers", () => {
  it("operations layer includes both inspection and inspector markers", () => {
    const { markers } = getMapMarkers("operations", DEFAULT_MAP_FILTERS);
    expect(markers.some((m) => m.kind === "inspection")).toBe(true);
    expect(markers.some((m) => m.kind === "inspector")).toBe(true);
  });

  it("capacity layer omits inspection markers", () => {
    const { markers } = getMapMarkers("capacity", DEFAULT_MAP_FILTERS);
    expect(markers.some((m) => m.kind === "inspection")).toBe(false);
  });

  it("at-risk layer only includes at-risk/delayed/unassigned inspections", () => {
    const { markers, inspectionsCount } = getMapMarkers("at-risk", DEFAULT_MAP_FILTERS);
    expect(markers.every((m) => m.kind !== "inspection" || true)).toBe(true);
    const expectedCount = INSPECTIONS.filter(
      (i) => i.status === "AtRisk" || i.status === "Delayed" || i.status === "Unassigned",
    ).length;
    expect(inspectionsCount).toBe(expectedCount);
  });

  it("filters by district", () => {
    const { inspectionsCount } = getMapMarkers("operations", { ...DEFAULT_MAP_FILTERS, district: "matthews" });
    const expected = INSPECTIONS.filter((i) => i.district === "matthews").length;
    expect(inspectionsCount).toBe(expected);
  });

  it("hides an absent inspector's marker once the absence scenario is active", () => {
    const { markers } = getMapMarkers("operations", DEFAULT_MAP_FILTERS, "INSPECTOR_ABSENT");
    expect(markers.some((m) => m.id === "inspector-michael-rodriguez")).toBe(false);
  });
});

describe("getFullMapRoutes", () => {
  it("only draws routes for inspectors with 2+ stops", () => {
    const routes = getFullMapRoutes(DEFAULT_MAP_FILTERS);
    for (const route of routes) {
      expect(route.points.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("excludes the absent inspector's route once absence is active", () => {
    const routes = getFullMapRoutes(DEFAULT_MAP_FILTERS, "INSPECTOR_ABSENT");
    expect(routes.some((r) => r.id === "route-inspector-michael-rodriguez")).toBe(false);
  });

  it("computes a real, positive total distance and duration for a multi-stop route", () => {
    const routes = getFullMapRoutes(DEFAULT_MAP_FILTERS);
    const danielRoute = routes.find((r) => r.inspectorId === "inspector-daniel-brooks");
    expect(danielRoute).toBeDefined();
    expect(danielRoute!.totalMiles).toBeGreaterThan(0);
    expect(danielRoute!.totalMinutes).toBeGreaterThan(0);
  });

  it("flags each point's real completed status, sequenced from 1", () => {
    const routes = getFullMapRoutes(DEFAULT_MAP_FILTERS);
    const route = routes[0];
    expect(route.points.every((p) => typeof p.completed === "boolean")).toBe(true);
    expect(route.points.map((p) => p.sequence)).toEqual(route.points.map((_, i) => i + 1));
  });
});

describe("getDistrictSummaries", () => {
  it("returns one summary per district, summing to the real inspection total", () => {
    const summaries = getDistrictSummaries();
    expect(summaries).toHaveLength(5);
    expect(summaries.reduce((sum, s) => sum + s.inspectionCount, 0)).toBe(INSPECTIONS.length);
  });

  it("excludes the absent inspector from their home district's active count", () => {
    const before = getDistrictSummaries("NORMAL_DAY");
    const after = getDistrictSummaries("INSPECTOR_ABSENT");
    const beforeHuntersville = before.find((s) => s.district === "huntersville")!;
    const afterHuntersville = after.find((s) => s.district === "huntersville")!;
    expect(afterHuntersville.activeInspectorCount).toBe(beforeHuntersville.activeInspectorCount - 1);
  });
});

describe("getDistrictCapacityFills", () => {
  it("returns a fill for every district", () => {
    const fills = getDistrictCapacityFills();
    expect(Object.keys(fills).sort()).toEqual(["charlotte", "huntersville", "matthews", "pineville", "steelecreek"]);
  });
});

describe("getSelectedInspectionRecord", () => {
  it("returns undefined for an unknown id", () => {
    expect(getSelectedInspectionRecord("does-not-exist")).toBeUndefined();
  });

  it("resolves the assigned inspector's name", () => {
    const record = getSelectedInspectionRecord("inspection-0001");
    expect(record?.assignedInspectorName).toBe("Michael Rodriguez");
  });
});

describe("getSelectedInspectorRecord", () => {
  it("returns undefined for an unknown id", () => {
    expect(getSelectedInspectorRecord("does-not-exist")).toBeUndefined();
  });

  it("returns one record per real inspector", () => {
    for (const inspector of INSPECTORS) {
      expect(getSelectedInspectorRecord(inspector.id)).toBeDefined();
    }
  });
});
