import { DEMO_SCHEDULING_POLICY, getPolicyWeightTotal } from "@/data/scheduling-policy";

describe("DEMO_SCHEDULING_POLICY", () => {
  it("sums its weights to 100", () => {
    expect(getPolicyWeightTotal(DEMO_SCHEDULING_POLICY)).toBe(100);
  });

  it("is clearly labeled as a demo policy, not official county policy", () => {
    expect(DEMO_SCHEDULING_POLICY.label.toLowerCase()).toContain("demo");
  });
});
