import { describeAssumptions } from "@/features/p2/AssumptionsPanel";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";

describe("POC travel settings in the assumptions", () => {
  it("lists the same settings with the other POC assumptions", () => {
    const rows = Object.fromEntries(describeAssumptions(P2_POC_ASSUMPTIONS).map((r) => [r.label, r.value]));
    expect(rows["Other physical travel"]).toBe("5–45 minutes");
    expect(rows).not.toHaveProperty("Physical travel");
  });
});
