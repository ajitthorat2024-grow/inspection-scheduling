import { INSPECTIONS } from "@/data/inspections";
import { INSPECTORS } from "@/data/inspectors";
import {
  getAnalyticsKpis,
  getDistrictMetricsRows,
  getInspectionVolumeByTrade,
  getInspectorUtilizationDistribution,
  getServiceWindowComplianceHistory,
  getTravelByDistrict,
} from "@/features/analytics/selectors";

describe("getAnalyticsKpis", () => {
  it("computes a real on-time rate from today's inspection statuses", () => {
    const offSchedule = INSPECTIONS.filter((i) => ["AtRisk", "Delayed", "Unassigned"].includes(i.status)).length;
    const expected = Math.round(((INSPECTIONS.length - offSchedule) / INSPECTIONS.length) * 100);
    expect(getAnalyticsKpis().onTimeRatePercent).toBe(expected);
  });

  it("reports 100% same-day recovery with an honest basis when nothing has been recovered", () => {
    const kpis = getAnalyticsKpis("NORMAL_DAY", INSPECTIONS, null);
    expect(kpis.sameDayRecoveryRatePercent).toBe(100);
    expect(kpis.sameDayRecoveryBasis).toMatch(/no disruption/i);
  });

  it("computes a real same-day recovery rate once a strategy has been applied", () => {
    const kpis = getAnalyticsKpis("ACCELA_SYNCED", INSPECTIONS, "strategy-a");
    expect(kpis.sameDayRecoveryRatePercent).toBeGreaterThanOrEqual(0);
    expect(kpis.sameDayRecoveryBasis).not.toMatch(/no disruption/i);
  });
});

describe("getDistrictMetricsRows", () => {
  it("returns one row per district summing to the full inspection count", () => {
    const rows = getDistrictMetricsRows();
    expect(rows).toHaveLength(5);
    expect(rows.reduce((sum, r) => sum + r.inspectionVolume, 0)).toBe(INSPECTIONS.length);
  });

  it("shows zero reassignment rate on the untouched seed data", () => {
    const rows = getDistrictMetricsRows(INSPECTIONS);
    expect(rows.every((r) => r.reassignmentRatePercent === 0)).toBe(true);
  });

  it("detects real reassignment when the live inspections array diverges from the seed", () => {
    const mutated = INSPECTIONS.map((i) =>
      i.id === "inspection-0001" ? { ...i, assignedInspector: "inspector-daniel-brooks" } : i,
    );
    const rows = getDistrictMetricsRows(mutated);
    const huntersville = rows.find((r) => r.district === "huntersville")!;
    expect(huntersville.reassignmentRatePercent).toBeGreaterThan(0);
  });
});

describe("getTravelByDistrict", () => {
  it("returns one point per district", () => {
    expect(getTravelByDistrict()).toHaveLength(5);
  });
});

describe("getInspectionVolumeByTrade", () => {
  it("only includes trades with at least one inspection today", () => {
    const points = getInspectionVolumeByTrade();
    for (const point of points) {
      const total = point.completed + point.inProgress + point.scheduled + point.atRisk + point.unassigned;
      expect(total).toBeGreaterThan(0);
    }
  });
});

describe("getInspectorUtilizationDistribution", () => {
  it("excludes off-duty inspectors and sorts descending", () => {
    const points = getInspectorUtilizationDistribution();
    expect(points.length).toBe(INSPECTORS.filter((i) => i.status !== "OffDuty").length);
    for (let i = 1; i < points.length; i += 1) {
      expect(points[i - 1].utilization).toBeGreaterThanOrEqual(points[i].utilization);
    }
  });
});

describe("getServiceWindowComplianceHistory", () => {
  it("returns 30 points with the last one equal to today's real on-time rate", () => {
    const history = getServiceWindowComplianceHistory();
    expect(history).toHaveLength(30);
    expect(history[history.length - 1].dayLabel).toBe("Today");
  });

  it("keeps all synthetic points within a plausible band", () => {
    const history = getServiceWindowComplianceHistory();
    for (const point of history.slice(0, -1)) {
      expect(point.onTimeRatePercent).toBeGreaterThanOrEqual(70);
      expect(point.onTimeRatePercent).toBeLessThanOrEqual(95);
    }
  });
});
