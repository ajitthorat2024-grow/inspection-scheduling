import { calculateStrategyImpact } from "@/lib/scheduling/calculate-strategy-impact";
import type { AssignmentChange } from "@/types";

function change(overrides: Partial<AssignmentChange>): AssignmentChange {
  return {
    inspectionId: "inspection-x",
    previousInspectorId: "inspector-absent",
    newInspectorId: "inspector-a",
    windowPreserved: true,
    addedTravelMinutes: 10,
    addedTravelMiles: 3,
    score: null,
    reasons: [],
    ...overrides,
  };
}

describe("calculateStrategyImpact — totals reconcile with the assignments given", () => {
  it("counts same-day completed as exactly the assignments with a new inspector", () => {
    const assignments = [
      change({ inspectionId: "i1", newInspectorId: "inspector-a" }),
      change({ inspectionId: "i2", newInspectorId: "inspector-b" }),
      change({ inspectionId: "i3", newInspectorId: null }),
    ];
    const impact = calculateStrategyImpact(assignments, []);
    expect(impact.sameDayCompleted).toBe(2);
    expect(impact.unresolved).toBe(1);
    expect(impact.totalAffected).toBe(3);
  });

  it("sums addedTravelMinutes exactly across all assignments", () => {
    const assignments = [
      change({ inspectionId: "i1", addedTravelMinutes: 12 }),
      change({ inspectionId: "i2", addedTravelMinutes: 30 }),
      change({ inspectionId: "i3", addedTravelMinutes: 0, newInspectorId: null }),
    ];
    const impact = calculateStrategyImpact(assignments, []);
    expect(impact.totalAddedTravelMinutes).toBe(42);
  });

  it("counts distinct inspectors changed, not total assignments", () => {
    const assignments = [
      change({ inspectionId: "i1", newInspectorId: "inspector-a" }),
      change({ inspectionId: "i2", newInspectorId: "inspector-a" }),
      change({ inspectionId: "i3", newInspectorId: "inspector-b" }),
    ];
    const impact = calculateStrategyImpact(assignments, []);
    expect(impact.inspectorsChanged).toBe(2);
  });

  it("counts windowsPreserved and rescheduled independently and correctly", () => {
    const assignments = [
      change({ inspectionId: "i1", windowPreserved: true }),
      change({ inspectionId: "i2", windowPreserved: false }),
      change({ inspectionId: "i3", newInspectorId: null, windowPreserved: false }),
    ];
    const impact = calculateStrategyImpact(assignments, []);
    expect(impact.windowsPreserved).toBe(1);
    expect(impact.rescheduled).toBe(1); // assigned but window not preserved
  });

  it("derives utilization-threshold and overtime counts from the load snapshots given", () => {
    const assignments = [change({ inspectionId: "i1" })];
    const impact = calculateStrategyImpact(assignments, [
      { inspectorId: "inspector-a", workingMinutes: 420, maxDailyMinutes: 480 }, // 87.5%
      { inspectorId: "inspector-b", workingMinutes: 200, maxDailyMinutes: 480 }, // 41.7%
      { inspectorId: "inspector-c", workingMinutes: 500, maxDailyMinutes: 480 }, // over max
    ]);
    expect(impact.inspectorsAboveUtilizationThreshold).toBe(2); // a and c
    expect(impact.overtimeRiskCount).toBe(1); // only c
  });
});
