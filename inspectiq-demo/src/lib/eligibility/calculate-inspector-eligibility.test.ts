import { calculateInspectorEligibility } from "@/lib/eligibility/calculate-inspector-eligibility";
import { getInspector } from "@/data/inspectors";
import { getInspection } from "@/data/inspections";
import { getInspectionType } from "@/data/inspection-types";
import type { Inspection, Inspector } from "@/types";

// A baseline valid pairing from the real dataset: Daniel Brooks (Huntersville,
// Foundation skill) against inspection-0010 (Foundation, Huntersville). Each
// test below breaks exactly one hard constraint against this valid baseline.
const inspector = getInspector("inspector-daniel-brooks")!;
const inspection = getInspection("inspection-0010")!;
const inspectionType = getInspectionType(inspection.inspectionType);

describe("calculateInspectorEligibility — hard constraints (pass/fail, never overridden by score)", () => {
  it("passes for a real, valid pairing with no conflicting schedule", () => {
    const result = calculateInspectorEligibility(inspector, inspection, inspectionType, {
      currentAssignments: [],
    });
    expect(result.eligible).toBe(true);
    expect(result.reasons).toEqual([]);
  });

  it("blocks assignment when the inspector is absent", () => {
    const absentInspector: Inspector = { ...inspector, status: "Absent" };
    const result = calculateInspectorEligibility(absentInspector, inspection, inspectionType, {
      currentAssignments: [],
    });
    expect(result.eligible).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/is absent/i);
  });

  it("blocks assignment when a required skill is missing", () => {
    const unskilledInspector: Inspector = { ...inspector, skills: ["Electrical"] };
    const result = calculateInspectorEligibility(unskilledInspector, inspection, inspectionType, {
      currentAssignments: [],
    });
    expect(result.eligible).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/missing required skill/i);
  });

  it("blocks assignment when a required certification is missing", () => {
    // Rough Electrical requires ElectricalLicense.
    const electricalInspector = getInspector("inspector-emily-carter")!;
    const electricalInspection = getInspection("inspection-0011")!;
    const electricalType = getInspectionType(electricalInspection.inspectionType);
    const uncertified: Inspector = { ...electricalInspector, certifications: [] };

    const result = calculateInspectorEligibility(uncertified, electricalInspection, electricalType, {
      currentAssignments: [],
    });
    expect(result.eligible).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/missing required certification/i);
  });

  it("blocks assignment when the district is prohibited for that inspector", () => {
    const westInspection: Inspection = { ...inspection, district: "steelecreek" };
    const result = calculateInspectorEligibility(inspector, westInspection, inspectionType, {
      currentAssignments: [],
    });
    expect(result.eligible).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/not permitted to work/i);
  });

  it("blocks assignment when it would overlap an existing fixed appointment", () => {
    const overlapping: Inspection = {
      ...inspection,
      id: "inspection-overlap-fixture",
      serviceWindowStart: inspection.serviceWindowStart,
      serviceWindowEnd: inspection.serviceWindowEnd,
    };
    const result = calculateInspectorEligibility(inspector, inspection, inspectionType, {
      currentAssignments: [overlapping],
    });
    expect(result.eligible).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/already has an appointment/i);
  });

  it("does not block assignment for a back-to-back (non-overlapping) appointment", () => {
    const before: Inspection = {
      ...inspection,
      id: "inspection-before-fixture",
      serviceWindowStart: "2026-09-18T06:00:00",
      serviceWindowEnd: "2026-09-18T07:00:00",
    };
    const result = calculateInspectorEligibility(inspector, inspection, inspectionType, {
      currentAssignments: [before],
    });
    expect(result.eligible).toBe(true);
  });

  it("blocks assignment when it would violate the daily maximum", () => {
    const fullDay: Inspection = {
      ...inspection,
      id: "inspection-fullday-fixture",
      serviceWindowStart: "2026-09-18T06:00:00",
      serviceWindowEnd: "2026-09-18T06:01:00",
      estimatedDuration: inspector.maxDailyMinutes,
    };
    const result = calculateInspectorEligibility(inspector, inspection, inspectionType, {
      currentAssignments: [fullDay],
    });
    expect(result.eligible).toBe(false);
    expect(result.reasons.join(" ")).toMatch(/exceeding the .* daily maximum/i);
  });

  it("allows a daily-maximum violation only within an explicit overtime allowance", () => {
    const nearFullDay: Inspection = {
      ...inspection,
      id: "inspection-nearfull-fixture",
      serviceWindowStart: "2026-09-18T06:00:00",
      serviceWindowEnd: "2026-09-18T06:01:00",
      estimatedDuration: inspector.maxDailyMinutes - 10,
    };

    const withoutOvertime = calculateInspectorEligibility(inspector, inspection, inspectionType, {
      currentAssignments: [nearFullDay],
    });
    expect(withoutOvertime.eligible).toBe(false);

    const withOvertime = calculateInspectorEligibility(inspector, inspection, inspectionType, {
      currentAssignments: [nearFullDay],
      overtimeAllowanceMinutes: 60,
    });
    expect(withOvertime.eligible).toBe(true);
  });
});
