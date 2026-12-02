import { estimateArrivalIso } from "@/lib/scheduling/estimate-arrival-time";
import { getInspector } from "@/data/inspectors";
import { getInspection } from "@/data/inspections";

const inspector = getInspector("inspector-daniel-brooks")!;
const target = getInspection("inspection-0010")!; // 09:15–10:00, North

describe("estimateArrivalIso", () => {
  it("returns the promised start time when the inspector has no prior stop", () => {
    expect(estimateArrivalIso(inspector, target, [])).toBe(target.serviceWindowStart);
  });

  it("returns the promised start time when the prior stop leaves enough buffer", () => {
    const priorFarEnough = {
      ...target,
      id: "prior-fixture",
      serviceWindowStart: "2026-09-18T07:00:00",
      serviceWindowEnd: "2026-09-18T07:30:00",
    };
    expect(estimateArrivalIso(inspector, target, [priorFarEnough])).toBe(target.serviceWindowStart);
  });

  it("pushes the estimate later when the prior stop runs too close to the target window", () => {
    // Same location as target (0 travel miles, but the fixed per-stop
    // overhead still applies) and ends only 2 minutes before target starts —
    // less than the ~4 minute overhead, so arrival is genuinely pushed later.
    const priorRunsLate = {
      ...target,
      id: "prior-late-fixture",
      serviceWindowStart: "2026-09-18T08:30:00",
      serviceWindowEnd: "2026-09-18T09:13:00",
    };
    const estimate = estimateArrivalIso(inspector, target, [priorRunsLate]);
    expect(Date.parse(estimate)).toBeGreaterThan(Date.parse(target.serviceWindowStart));
  });

  it("is deterministic across repeated calls", () => {
    const prior = {
      ...target,
      id: "prior-fixture-2",
      serviceWindowStart: "2026-09-18T08:00:00",
      serviceWindowEnd: "2026-09-18T08:59:00",
    };
    expect(estimateArrivalIso(inspector, target, [prior])).toBe(
      estimateArrivalIso(inspector, target, [prior]),
    );
  });
});
