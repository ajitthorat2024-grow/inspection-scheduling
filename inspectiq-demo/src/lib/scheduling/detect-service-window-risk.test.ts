import { detectServiceWindowRisk } from "@/lib/scheduling/detect-service-window-risk";
import { getInspection } from "@/data/inspections";

const inspection = getInspection("inspection-0001")!; // 07:45–08:15

describe("detectServiceWindowRisk", () => {
  it("is not at risk when the proposed arrival falls inside the window", () => {
    const result = detectServiceWindowRisk(inspection, "2026-09-18T08:00:00");
    expect(result.atRisk).toBe(false);
    expect(result.reason).toBeNull();
  });

  it("flags risk when the proposed arrival is after the window ends", () => {
    const result = detectServiceWindowRisk(inspection, "2026-09-18T08:30:00");
    expect(result.atRisk).toBe(true);
    expect(result.minutesLate).toBe(15);
  });

  it("flags risk when the proposed arrival is before the window opens", () => {
    const result = detectServiceWindowRisk(inspection, "2026-09-18T07:30:00");
    expect(result.atRisk).toBe(true);
    expect(result.minutesLate).toBe(-15);
  });
});
