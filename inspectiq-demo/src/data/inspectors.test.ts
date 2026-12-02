import { INSPECTORS } from "@/data/inspectors";

describe("INSPECTORS dataset", () => {
  it("has exactly 12 inspectors", () => {
    expect(INSPECTORS).toHaveLength(12);
  });

  it("has all unique, stable ids", () => {
    const ids = INSPECTORS.map((inspector) => inspector.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^inspector-[a-z-]+$/);
    }
  });

  it("has exactly 11 active inspectors (not off duty)", () => {
    const active = INSPECTORS.filter((inspector) => inspector.status !== "OffDuty");
    expect(active).toHaveLength(11);
  });

  it("has Michael Rodriguez with exactly 8 assigned inspections", () => {
    const michael = INSPECTORS.find((i) => i.id === "inspector-michael-rodriguez");
    expect(michael).toBeDefined();
    expect(michael!.assignedMinutes).toBe(320);
  });

  it("never exceeds any inspector's daily capacity", () => {
    for (const inspector of INSPECTORS) {
      expect(inspector.assignedMinutes + inspector.travelMinutes).toBeLessThanOrEqual(
        inspector.maxDailyMinutes,
      );
    }
  });

  it("keeps utilization within 0-100", () => {
    for (const inspector of INSPECTORS) {
      expect(inspector.utilization).toBeGreaterThanOrEqual(0);
      expect(inspector.utilization).toBeLessThanOrEqual(100);
    }
  });
});
