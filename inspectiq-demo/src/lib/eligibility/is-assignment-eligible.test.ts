import { isAssignmentEligible } from "@/lib/eligibility/is-assignment-eligible";
import { getInspector } from "@/data/inspectors";
import { getInspection } from "@/data/inspections";
import { getInspectionType } from "@/data/inspection-types";
import type { Inspection, InspectionType, Inspector } from "@/types";

describe("isAssignmentEligible", () => {
  it("passes for a real, valid assignment in the dataset", () => {
    const inspector = getInspector("inspector-michael-rodriguez")!;
    const inspection = getInspection("inspection-0001")!;
    const type = getInspectionType(inspection.inspectionType);

    const result = isAssignmentEligible(inspector, inspection, type);
    expect(result.eligible).toBe(true);
    expect(result.reasons).toEqual([]);
  });

  it("fails when the inspector is missing a required skill", () => {
    const inspector: Inspector = {
      ...getInspector("inspector-david-kim")!,
      skills: [],
    };
    const inspection = getInspection("inspection-0020")!;
    const type: InspectionType = getInspectionType(inspection.inspectionType);

    const result = isAssignmentEligible(inspector, inspection, type);
    expect(result.eligible).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/missing required skill/i);
  });

  it("fails when the inspector is missing a required certification", () => {
    const inspector: Inspector = {
      ...getInspector("inspector-emily-carter")!,
      certifications: [],
    };
    const inspection: Inspection = getInspection("inspection-0011")!;
    const type = getInspectionType(inspection.inspectionType);

    const result = isAssignmentEligible(inspector, inspection, type);
    expect(result.eligible).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/missing required certification/i);
  });

  it("fails when the inspector is absent", () => {
    const inspector: Inspector = {
      ...getInspector("inspector-michael-rodriguez")!,
      status: "Absent",
    };
    const inspection = getInspection("inspection-0001")!;
    const type = getInspectionType(inspection.inspectionType);

    const result = isAssignmentEligible(inspector, inspection, type);
    expect(result.eligible).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/is absent/i);
  });

  it("fails when the district is not in the inspector's allowed districts", () => {
    const inspector: Inspector = getInspector("inspector-emily-carter")!;
    const inspection: Inspection = { ...getInspection("inspection-0011")!, district: "steelecreek" };
    const type = getInspectionType(inspection.inspectionType);

    const result = isAssignmentEligible(inspector, inspection, type);
    expect(result.eligible).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/not permitted to work/i);
  });
});
