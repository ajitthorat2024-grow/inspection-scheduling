import { INSPECTIONS } from "@/data/inspections";
import { INSPECTORS } from "@/data/inspectors";
import { getInspectionType } from "@/data/inspection-types";
import { isAssignmentEligible } from "@/lib/eligibility/is-assignment-eligible";
import { findOverlappingAssignments } from "@/lib/scheduling/schedule-conflicts";
import type { DistrictId } from "@/types";

describe("INSPECTIONS dataset", () => {
  it("has exactly 42 inspections", () => {
    expect(INSPECTIONS).toHaveLength(42);
  });

  it("has all unique, stable ids", () => {
    const ids = INSPECTIONS.map((inspection) => inspection.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^inspection-\d{4}$/);
    }
  });

  it("matches the district distribution from the master build prompt", () => {
    const expected: Record<DistrictId, number> = {
      huntersville: 10,
      charlotte: 9,
      matthews: 8,
      pineville: 8,
      steelecreek: 7,
    };
    for (const [district, count] of Object.entries(expected)) {
      expect(
        INSPECTIONS.filter((i) => i.district === district).length,
      ).toBe(count);
    }
  });

  it("includes a realistic combination of statuses", () => {
    const counts = INSPECTIONS.reduce<Record<string, number>>((acc, i) => {
      acc[i.status] = (acc[i.status] ?? 0) + 1;
      return acc;
    }, {});
    expect(counts).toEqual({
      Completed: 11,
      InProgress: 5,
      AtRisk: 3,
      Unassigned: 2,
      Delayed: 3,
      Scheduled: 14,
      Requested: 4,
    });
  });

  it("gives Michael Rodriguez exactly 8 assigned inspections", () => {
    const michaelsInspections = INSPECTIONS.filter(
      (i) => i.assignedInspector === "inspector-michael-rodriguez",
    );
    expect(michaelsInspections).toHaveLength(8);
  });

  it("sums Michael Rodriguez's 8 inspections to 320 minutes across 4 inspection types with 2 high-priority and 1 final-occupancy job", () => {
    const michaelsInspections = INSPECTIONS.filter(
      (i) => i.assignedInspector === "inspector-michael-rodriguez",
    );
    const totalMinutes = michaelsInspections.reduce(
      (sum, i) => sum + i.estimatedDuration,
      0,
    );
    expect(totalMinutes).toBe(320);

    const distinctTypes = new Set(michaelsInspections.map((i) => i.inspectionType));
    expect(distinctTypes.size).toBe(4);

    const highPriorityCount = michaelsInspections.filter(
      (i) => i.priority === "P1" || i.priority === "P2",
    ).length;
    expect(highPriorityCount).toBe(2);

    const finalOccupancyCount = michaelsInspections.filter(
      (i) => i.inspectionType === "final-co",
    ).length;
    expect(finalOccupancyCount).toBe(1);

    // None of Michael's inspections are already Completed/InProgress, so all
    // 8 remain legitimately "impacted" once he becomes unavailable.
    for (const inspection of michaelsInspections) {
      expect(["Completed", "InProgress"]).not.toContain(inspection.status);
    }
  });

  it("only assigns inspections to inspectors that actually exist", () => {
    const inspectorIds = new Set(INSPECTORS.map((i) => i.id));
    for (const inspection of INSPECTIONS) {
      if (inspection.assignedInspector !== null) {
        expect(inspectorIds.has(inspection.assignedInspector)).toBe(true);
      }
    }
  });

  it("never assigns an inspector to an inspection they are ineligible for", () => {
    const failures: string[] = [];
    for (const inspection of INSPECTIONS) {
      if (inspection.assignedInspector === null) continue;
      const inspector = INSPECTORS.find(
        (i) => i.id === inspection.assignedInspector,
      );
      const type = getInspectionType(inspection.inspectionType);
      const result = isAssignmentEligible(inspector!, inspection, type);
      if (!result.eligible) {
        failures.push(`${inspection.id}: ${result.reasons.join(" ")}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("never double-books an inspector with overlapping service windows", () => {
    const failures: string[] = [];
    for (const inspector of INSPECTORS) {
      const conflicts = findOverlappingAssignments(inspector.id, INSPECTIONS);
      if (conflicts.length > 0) {
        failures.push(
          `${inspector.id}: ${conflicts
            .map((c) => `${c.inspectionA.id} vs ${c.inspectionB.id}`)
            .join(", ")}`,
        );
      }
    }
    expect(failures).toEqual([]);
  });

  it("gives Unassigned/Requested inspections no assigned inspector", () => {
    for (const inspection of INSPECTIONS) {
      if (inspection.status === "Unassigned" || inspection.status === "Requested") {
        expect(inspection.assignedInspector).toBeNull();
      }
    }
  });
});
