import { calculateAssignmentScore } from "@/lib/scoring/calculate-assignment-score";
import { DEMO_SCHEDULING_POLICY } from "@/data/scheduling-policy";
import { getInspector } from "@/data/inspectors";
import { getInspection } from "@/data/inspections";
import { getInspectionType } from "@/data/inspection-types";

const inspector = getInspector("inspector-daniel-brooks")!;
const inspection = getInspection("inspection-0010")!;
const inspectionType = getInspectionType(inspection.inspectionType);

describe("calculateAssignmentScore", () => {
  it("never exceeds the sum of the policy weights", () => {
    const breakdown = calculateAssignmentScore(
      inspector,
      inspection,
      inspectionType,
      { currentAssignments: [] },
      DEMO_SCHEDULING_POLICY,
    );
    const maxPossible = Object.values(DEMO_SCHEDULING_POLICY.weights).reduce((a, b) => a + b, 0);
    expect(breakdown.total).toBeLessThanOrEqual(maxPossible);
    expect(breakdown.total).toBeGreaterThanOrEqual(0);
  });

  it("total equals the sum of its own sub-scores (internal reconciliation)", () => {
    const breakdown = calculateAssignmentScore(
      inspector,
      inspection,
      inspectionType,
      { currentAssignments: [] },
      DEMO_SCHEDULING_POLICY,
    );
    const sum =
      breakdown.skillCompatibility +
      breakdown.districtPreference +
      breakdown.availableCapacity +
      breakdown.travelProximity +
      breakdown.serviceWindowCompatibility +
      breakdown.continuity;
    expect(breakdown.total).toBe(sum);
  });

  it("weights are genuinely configurable — changing one changes the resulting score", () => {
    const defaultBreakdown = calculateAssignmentScore(
      inspector,
      inspection,
      inspectionType,
      { currentAssignments: [] },
      DEMO_SCHEDULING_POLICY,
    );

    const customPolicy = {
      ...DEMO_SCHEDULING_POLICY,
      weights: { ...DEMO_SCHEDULING_POLICY.weights, districtPreference: 0 },
    };
    const customBreakdown = calculateAssignmentScore(
      inspector,
      inspection,
      inspectionType,
      { currentAssignments: [] },
      customPolicy,
    );

    expect(customBreakdown.districtPreference).toBe(0);
    expect(customBreakdown.total).toBeLessThan(defaultBreakdown.total);
  });

  it("is deterministic across repeated calls", () => {
    const a = calculateAssignmentScore(
      inspector,
      inspection,
      inspectionType,
      { currentAssignments: [] },
      DEMO_SCHEDULING_POLICY,
    );
    const b = calculateAssignmentScore(
      inspector,
      inspection,
      inspectionType,
      { currentAssignments: [] },
      DEMO_SCHEDULING_POLICY,
    );
    expect(a).toEqual(b);
  });
});
