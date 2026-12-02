import {
  getAffectedInspectionRows,
  getAffectedInspections,
  getApplicantImpactRows,
  getAssignmentChangeRows,
  getDisruptedInspector,
  getDistrictCapacityReductionPercent,
  getEligibleInspectorOptions,
  getImpactSummary,
  getNearestQualifiedInspectorNames,
  getRecoveryStrategies,
  getReviewSummary,
  getStrategyComparisonRows,
  getWorkloadImpactRows,
} from "@/features/recovery/selectors";
import { INSPECTIONS } from "@/data/inspections";

describe("getDisruptedInspector / getAffectedInspections", () => {
  it("is Michael Rodriguez with exactly 8 affected inspections", () => {
    expect(getDisruptedInspector().name).toBe("Michael Rodriguez");
    expect(getAffectedInspections()).toHaveLength(8);
  });
});

describe("getImpactSummary", () => {
  it("matches the real, tested dataset figures", () => {
    const summary = getImpactSummary();
    expect(summary.affectedCount).toBe(8);
    expect(summary.workRemainingMinutes).toBe(320);
    expect(summary.existingTravelMinutes).toBe(94);
    expect(summary.highPriorityCount).toBe(2);
    expect(summary.distinctTypeCount).toBe(4);
  });
});

describe("getAffectedInspectionRows", () => {
  it("returns one row per affected inspection with a real risk label", () => {
    const rows = getAffectedInspectionRows();
    expect(rows).toHaveLength(8);
    for (const row of rows) {
      expect(["At risk", "Unassigned", "On track"]).toContain(row.risk);
    }
  });
});

describe("getNearestQualifiedInspectorNames", () => {
  it("finds exactly Daniel Brooks and Lisa Patel (Sofia Ramirez was narrowed to Charlotte-only per user request, after a real Huntersville job was found assignable to her)", () => {
    expect(getNearestQualifiedInspectorNames()).toEqual([
      "Daniel Brooks",
      "Lisa Patel",
    ]);
  });
});

describe("getDistrictCapacityReductionPercent", () => {
  it("returns a real, non-fabricated percentage between 0 and 100", () => {
    const pct = getDistrictCapacityReductionPercent();
    expect(pct).toBeGreaterThan(0);
    expect(pct).toBeLessThanOrEqual(100);
  });
});

describe("getRecoveryStrategies + getStrategyComparisonRows", () => {
  it("comparison rows reconcile with the strategies' own impact numbers", () => {
    const strategies = getRecoveryStrategies();
    const rows = getStrategyComparisonRows(strategies);
    const travelRow = rows.find((r) => r.metric === "Total travel")!;
    expect(travelRow.rawValues).toEqual(strategies.map((s) => s.impact.totalAddedTravelMinutes));
  });

  it("is deterministic — same comparison rows across repeated calls", () => {
    const a = getStrategyComparisonRows(getRecoveryStrategies());
    const b = getStrategyComparisonRows(getRecoveryStrategies());
    expect(a).toEqual(b);
  });
});

describe("getAssignmentChangeRows", () => {
  it("every row's inspection actually belongs to the disrupted inspector's affected set", () => {
    const [strategyA] = getRecoveryStrategies();
    const rows = getAssignmentChangeRows(strategyA.assignments);
    const affectedIds = new Set(getAffectedInspections().map((i) => i.id));
    expect(rows).toHaveLength(8);
    for (const row of rows) {
      expect(affectedIds.has(row.inspectionId)).toBe(true);
      expect(row.previousInspectorName).toBe("Michael Rodriguez");
    }
  });

  it("labels an unresolved assignment honestly, never claiming a fake ETA", () => {
    const unresolvedChange = {
      inspectionId: getAffectedInspections()[0].id,
      previousInspectorId: "inspector-michael-rodriguez",
      newInspectorId: null,
      windowPreserved: false,
      addedTravelMinutes: 0,
      addedTravelMiles: 0,
      score: null,
      reasons: ["No eligible inspector was found."],
    };
    const [row] = getAssignmentChangeRows([unresolvedChange]);
    expect(row.newEtaLabel).toBe("Unresolved");
    expect(row.proposedInspectorName).toBe("Unresolved");
  });
});

describe("getWorkloadImpactRows", () => {
  it("only includes inspectors who actually received an assignment", () => {
    const [strategyA] = getRecoveryStrategies();
    const rows = getWorkloadImpactRows(strategyA.assignments);
    const resolvedInspectorIds = new Set(
      strategyA.assignments.filter((a) => a.newInspectorId).map((a) => a.newInspectorId),
    );
    expect(rows).toHaveLength(resolvedInspectorIds.size);
  });
});

describe("getApplicantImpactRows", () => {
  it("never claims a notification was sent before approval", () => {
    const [strategyA] = getRecoveryStrategies();
    const rows = getApplicantImpactRows(strategyA.assignments);
    for (const row of rows) {
      expect(["Will notify on approval", "None"]).toContain(row.notification);
    }
  });
});

describe("getReviewSummary", () => {
  it("Accela updates prepared always equals total affected (every affected record gets touched)", () => {
    const [strategyA] = getRecoveryStrategies();
    const summary = getReviewSummary(strategyA, strategyA.assignments);
    expect(summary.accelaUpdatesPrepared).toBe(8);
  });
});

describe("getEligibleInspectorOptions", () => {
  it("marks Michael Rodriguez's own replacement candidates correctly for his final-CO inspection", () => {
    const finalCo = INSPECTIONS.find(
      (i) => i.assignedInspector === "inspector-michael-rodriguez" && i.inspectionType === "final-co",
    )!;
    const track = new Map<string, typeof INSPECTIONS>();
    const options = getEligibleInspectorOptions(finalCo.id, track, false);

    const daniel = options.find((o) => o.name === "Daniel Brooks");
    const sofia = options.find((o) => o.name === "Sofia Ramirez");
    // Daniel lacks the "Final" skill, so he's ineligible for the Final CO job.
    expect(daniel?.eligible).toBe(false);
    // Sofia is Charlotte-only (narrowed from every district — see
    // getNearestQualifiedInspectorNames' test), so she's no longer eligible
    // for Michael Rodriguez's Huntersville final-CO job.
    expect(sofia?.eligible).toBe(false);
  });
});
