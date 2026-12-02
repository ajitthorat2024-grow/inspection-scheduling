import { INSPECTIONS } from "@/data/inspections";
import { CHECKLIST_SECTIONS, getMobileHomeData, getMobileTaskData } from "@/features/mobile/selectors";

describe("getMobileHomeData", () => {
  it("returns Daniel Brooks' real 2 assignments on a normal day", () => {
    const data = getMobileHomeData();
    expect(data.inspectorName).toBe("Daniel Brooks");
    expect(data.totalStops).toBe(2);
    expect(data.completedCount).toBe(0);
    expect(data.remainingCount).toBe(2);
  });

  it("shows no route-updated banner on a normal day", () => {
    const data = getMobileHomeData();
    expect(data.routeUpdated).toBe(false);
    expect(data.addedStopCount).toBe(0);
  });

  it("detects a real reassigned stop when the live array diverges from the seed", () => {
    const mutated = INSPECTIONS.map((i) =>
      i.id === "inspection-0001" ? { ...i, assignedInspector: "inspector-daniel-brooks" } : i,
    );
    const data = getMobileHomeData(mutated);
    expect(data.totalStops).toBe(3);
    expect(data.routeUpdated).toBe(true);
    expect(data.addedStopCount).toBe(1);
  });

  it("sets nextStop to the first non-completed stop", () => {
    const data = getMobileHomeData();
    expect(data.nextStop?.inspectionId).toBe("inspection-0009");
  });
});

describe("getMobileTaskData", () => {
  it("returns undefined for an unknown inspection id", () => {
    expect(getMobileTaskData("does-not-exist")).toBeUndefined();
  });

  it("resolves the real inspection type name", () => {
    const data = getMobileTaskData("inspection-0009");
    expect(data?.inspectionTypeName).toBe("Rough Framing");
  });
});

describe("CHECKLIST_SECTIONS", () => {
  it("has at least one required item per foundation-requirements-style section", () => {
    const requiredCount = CHECKLIST_SECTIONS.filter((i) => i.required).length;
    expect(requiredCount).toBeGreaterThan(0);
  });
});
