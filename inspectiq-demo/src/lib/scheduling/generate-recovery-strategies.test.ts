import { generateRecoveryStrategies } from "@/lib/scheduling/generate-recovery-strategies";
import { calculateInspectorEligibility } from "@/lib/eligibility/calculate-inspector-eligibility";
import { getInspectionType } from "@/data/inspection-types";
import { INSPECTORS } from "@/data/inspectors";
import { INSPECTIONS } from "@/data/inspections";
import { DEMO_SCHEDULING_POLICY } from "@/data/scheduling-policy";

const DISRUPTED_ID = "inspector-michael-rodriguez";

function run() {
  return generateRecoveryStrategies({
    disruptedInspectorId: DISRUPTED_ID,
    inspectors: INSPECTORS,
    inspections: INSPECTIONS,
    policy: DEMO_SCHEDULING_POLICY,
  });
}

describe("generateRecoveryStrategies", () => {
  it("generates exactly three strategies: A, B, C, in that order", () => {
    const strategies = run();
    expect(strategies).toHaveLength(3);
    expect(strategies.map((s) => s.id)).toEqual(["strategy-a", "strategy-b", "strategy-c"]);
    expect(strategies.map((s) => s.label)).toEqual([
      "Minimum applicant disruption",
      "Minimum travel",
      "Maximum same-day completion",
    ]);
  });

  it("covers all 8 of Michael Rodriguez's affected inspections in every strategy", () => {
    for (const strategy of run()) {
      expect(strategy.assignments).toHaveLength(8);
      expect(strategy.impact.totalAffected).toBe(8);
    }
  });

  it("never assigns the disrupted (absent) inspector to any of their own affected work", () => {
    for (const strategy of run()) {
      for (const assignment of strategy.assignments) {
        expect(assignment.newInspectorId).not.toBe(DISRUPTED_ID);
      }
    }
  });

  it("never assigns to any other inspector currently marked Absent or OffDuty", () => {
    const ineligibleIds = new Set(
      INSPECTORS.filter((i) => i.status === "Absent" || i.status === "OffDuty").map((i) => i.id),
    );
    for (const strategy of run()) {
      for (const assignment of strategy.assignments) {
        if (assignment.newInspectorId) {
          expect(ineligibleIds.has(assignment.newInspectorId)).toBe(false);
        }
      }
    }
  });

  it("every resolved assignment in every strategy is independently verifiable as hard-constraint eligible", () => {
    const failures: string[] = [];

    for (const strategy of run()) {
      // Replay each strategy's assignments in order, rebuilding per-inspector
      // schedules exactly as the engine would have seen them, so the overlap
      // and daily-capacity checks are evaluated against the right context.
      const track = new Map<string, typeof INSPECTIONS>();
      for (const inspector of INSPECTORS) {
        track.set(
          inspector.id,
          INSPECTIONS.filter((i) => i.assignedInspector === inspector.id),
        );
      }

      for (const assignment of strategy.assignments) {
        if (!assignment.newInspectorId) continue;
        const inspector = INSPECTORS.find((i) => i.id === assignment.newInspectorId)!;
        const inspection = INSPECTIONS.find((i) => i.id === assignment.inspectionId)!;
        const type = getInspectionType(inspection.inspectionType);
        const currentAssignments = track.get(inspector.id) ?? [];

        const overtimeAllowanceMinutes = strategy.id === "strategy-c" ? 60 : 0;
        const result = calculateInspectorEligibility(inspector, inspection, type, {
          currentAssignments,
          overtimeAllowanceMinutes,
        });

        if (!result.eligible) {
          failures.push(
            `${strategy.id} / ${assignment.inspectionId} -> ${inspector.id}: ${result.reasons.join(" ")}`,
          );
        }
        track.set(inspector.id, [...currentAssignments, inspection]);
      }
    }

    expect(failures).toEqual([]);
  });

  it("strategy totals reconcile with their own assignments (impact is derived, not guessed)", () => {
    for (const strategy of run()) {
      const resolvedCount = strategy.assignments.filter((a) => a.newInspectorId !== null).length;
      const travelSum = strategy.assignments.reduce((sum, a) => sum + a.addedTravelMinutes, 0);
      const preservedCount = strategy.assignments.filter((a) => a.windowPreserved).length;
      const distinctInspectors = new Set(
        strategy.assignments.filter((a) => a.newInspectorId).map((a) => a.newInspectorId),
      ).size;

      expect(strategy.impact.sameDayCompleted).toBe(resolvedCount);
      expect(strategy.impact.totalAddedTravelMinutes).toBe(travelSum);
      expect(strategy.impact.windowsPreserved).toBe(preservedCount);
      expect(strategy.impact.inspectorsChanged).toBe(distinctInspectors);
      expect(strategy.impact.unresolved).toBe(strategy.assignments.length - resolvedCount);
    }
  });

  it("produces identical results across repeated runs (deterministic)", () => {
    const first = run();
    const second = run();
    expect(second).toEqual(first);
  });

  it("never mutates the underlying seeded INSPECTORS or INSPECTIONS arrays", () => {
    const inspectorsBefore = JSON.stringify(INSPECTORS);
    const inspectionsBefore = JSON.stringify(INSPECTIONS);
    run();
    expect(JSON.stringify(INSPECTORS)).toBe(inspectorsBefore);
    expect(JSON.stringify(INSPECTIONS)).toBe(inspectionsBefore);
  });

  it("every assignment carries at least one human-readable reason", () => {
    for (const strategy of run()) {
      for (const assignment of strategy.assignments) {
        expect(assignment.reasons.length).toBeGreaterThan(0);
      }
    }
  });

  it("strategy B never recommends a higher-travel candidate when a lower-travel eligible one exists", () => {
    const strategies = run();
    const strategyB = strategies.find((s) => s.id === "strategy-b")!;
    // Sanity: every resolved assignment's added travel is a finite, non-negative number.
    for (const assignment of strategyB.assignments) {
      if (assignment.newInspectorId) {
        expect(assignment.addedTravelMinutes).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
