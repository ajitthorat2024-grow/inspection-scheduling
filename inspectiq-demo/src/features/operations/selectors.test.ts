import {
  getActiveInspectorCount,
  getEventLogEntries,
  getInspectorCapacityRows,
  getInspectorRailRows,
  getLiveMapMarkers,
  getNeedsAttentionAlerts,
  getOverviewKpis,
  getStatusSummary,
  getTodaysProgressSeries,
} from "@/features/operations/selectors";
import { INSPECTIONS } from "@/data/inspections";
import { INSPECTORS } from "@/data/inspectors";
import type { ScenarioStage } from "@/data/scenario-state";

describe("getOverviewKpis", () => {
  it("matches the real dataset counts exactly", () => {
    const kpis = getOverviewKpis();
    expect(kpis.inspectionsToday).toBe(42);
    expect(kpis.completed).toBe(11);
    expect(kpis.inProgress).toBe(5);
    expect(kpis.atRisk).toBe(3);
    expect(kpis.unassigned).toBe(6);
  });

  it("computes average utilization only across non-off-duty inspectors", () => {
    const active = INSPECTORS.filter((i) => i.status !== "OffDuty");
    const expected = Math.round(
      active.reduce((sum, i) => sum + i.utilization, 0) / active.length,
    );
    expect(getOverviewKpis().averageUtilization).toBe(expected);
  });
});

describe("getActiveInspectorCount", () => {
  it("excludes off-duty inspectors", () => {
    expect(getActiveInspectorCount()).toBe(11);
  });
});

describe("getStatusSummary", () => {
  it("returns real, derived copy for NORMAL_DAY", () => {
    const summary = getStatusSummary("NORMAL_DAY");
    expect(summary.tone).toBe("normal");
    expect(summary.detail).toContain("11 active inspectors");
  });

  it("returns real, derived disruption copy for INSPECTOR_ABSENT", () => {
    const summary = getStatusSummary("INSPECTOR_ABSENT");
    expect(summary.tone).toBe("disruption");
    expect(summary.headline).toContain("Huntersville");
    expect(summary.detail).toBe("Michael Rodriguez is unavailable; 8 inspections are affected.");
  });

  it("has real copy defined for every scenario stage (no stage throws)", () => {
    const stages: ScenarioStage[] = [
      "NORMAL_DAY",
      "INSPECTOR_ABSENT",
      "IMPACT_CALCULATED",
      "RECOVERY_OPTIONS",
      "PLAN_APPROVED",
      "SCHEDULE_REBALANCED",
      "ACCELA_SYNCED",
    ];
    for (const stage of stages) {
      expect(() => getStatusSummary(stage)).not.toThrow();
    }
  });

  it("shows a rebalanced, positive tone once the plan is applied and synced", () => {
    const summary = getStatusSummary("ACCELA_SYNCED");
    expect(summary.tone).toBe("normal");
    expect(summary.headline).toBe("Operations rebalanced");
  });
});

describe("getNeedsAttentionAlerts", () => {
  it("surfaces real alerts grounded in the dataset, not fabricated numbers", () => {
    const alerts = getNeedsAttentionAlerts();
    const titles = alerts.map((a) => a.title).join(" | ");
    expect(titles).toContain("2 inspections unassigned");
    expect(titles).toContain("3 inspections at risk");

    const capacityAlert = alerts.find((a) => a.id === "alert-capacity");
    expect(capacityAlert?.impact).toContain("Michael Rodriguez");
    expect(capacityAlert?.impact).toContain("86%");
  });
});

describe("getInspectorCapacityRows", () => {
  it("respects the limit and sorts off-duty inspectors last", () => {
    const rows = getInspectorCapacityRows(12);
    expect(rows).toHaveLength(12);
    expect(rows[rows.length - 1].status).toBe("OffDuty");
  });

  it("defaults to a maximum of 6 rows", () => {
    expect(getInspectorCapacityRows()).toHaveLength(6);
  });
});

describe("getLiveMapMarkers", () => {
  it("produces one marker per inspection plus one per active/non-absent inspector", () => {
    const markers = getLiveMapMarkers();
    const inspectionMarkers = markers.filter((m) => m.kind === "inspection");
    const inspectorMarkers = markers.filter((m) => m.kind === "inspector");
    expect(inspectionMarkers).toHaveLength(INSPECTIONS.length);
    expect(inspectorMarkers).toHaveLength(
      INSPECTORS.filter((i) => i.status !== "OffDuty" && i.status !== "Absent").length,
    );
  });

  it("keeps every marker position within the normalized 0-1 range", () => {
    for (const marker of getLiveMapMarkers()) {
      expect(marker.relX).toBeGreaterThanOrEqual(0);
      expect(marker.relX).toBeLessThanOrEqual(1);
      expect(marker.relY).toBeGreaterThanOrEqual(0);
      expect(marker.relY).toBeLessThanOrEqual(1);
    }
  });
});

describe("getTodaysProgressSeries", () => {
  it("buckets all 42 inspections across the 10 working hours", () => {
    const buckets = getTodaysProgressSeries();
    expect(buckets).toHaveLength(10);
    const total = buckets.reduce((sum, b) => sum + b.completed + b.remaining, 0);
    expect(total).toBe(42);
  });

  it("is deterministic across repeated calls", () => {
    expect(getTodaysProgressSeries()).toEqual(getTodaysProgressSeries());
  });
});

describe("stage-aware absence visualization (Control Tower)", () => {
  it("does not affect Michael Rodriguez's status in NORMAL_DAY", () => {
    const rows = getInspectorCapacityRows(12, "NORMAL_DAY");
    const michael = rows.find((r) => r.id === "inspector-michael-rodriguez");
    expect(michael?.status).toBe("Available");
  });

  it("marks Michael Rodriguez Absent once INSPECTOR_ABSENT is active, everywhere", () => {
    const capacityRows = getInspectorCapacityRows(12, "INSPECTOR_ABSENT");
    const railRows = getInspectorRailRows("INSPECTOR_ABSENT");
    const markers = getLiveMapMarkers("INSPECTOR_ABSENT");

    expect(capacityRows.find((r) => r.id === "inspector-michael-rodriguez")?.status).toBe(
      "Absent",
    );
    expect(railRows.find((r) => r.id === "inspector-michael-rodriguez")?.status).toBe("Absent");
    expect(markers.some((m) => m.id === "inspector-michael-rodriguez")).toBe(false);
  });

  it("never mutates the underlying seeded dataset", () => {
    getLiveMapMarkers("INSPECTOR_ABSENT");
    getInspectorRailRows("INSPECTOR_ABSENT");
    const railRowsAfter = getInspectorRailRows("NORMAL_DAY");
    expect(railRowsAfter.find((r) => r.id === "inspector-michael-rodriguez")?.status).toBe(
      "Available",
    );
  });
});

describe("getInspectorRailRows", () => {
  it("returns one row per inspector, grouped Needs attention/Active/Available/Off duty", () => {
    const rows = getInspectorRailRows("INSPECTOR_ABSENT");
    expect(rows).toHaveLength(12);
    expect(rows[0].sortGroup).toBe("Needs attention");
    expect(rows[0].id).toBe("inspector-michael-rodriguez");
    expect(rows[rows.length - 1].sortGroup).toBe("Off duty");
  });

  it("gives the absent inspector an honest 'needs reassignment' activity label, not a false-completed claim", () => {
    const rows = getInspectorRailRows("INSPECTOR_ABSENT");
    const michael = rows.find((r) => r.id === "inspector-michael-rodriguez");
    expect(michael?.nextActivity).toBe("8 inspections need reassignment");
  });
});

describe("getEventLogEntries", () => {
  it("is deterministic and grows by exactly two entries once absence triggers", () => {
    const normal = getEventLogEntries("NORMAL_DAY");
    const absent = getEventLogEntries("INSPECTOR_ABSENT");
    expect(absent.length).toBe(normal.length + 2);
    expect(getEventLogEntries("NORMAL_DAY")).toEqual(normal);
  });

  it("never claims recovery/impact was calculated", () => {
    const text = getEventLogEntries("INSPECTOR_ABSENT")
      .map((e) => e.text)
      .join(" ");
    expect(text.toLowerCase()).not.toContain("recovery plan");
    expect(text.toLowerCase()).not.toContain("reassigned");
  });
});
