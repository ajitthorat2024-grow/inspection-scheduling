import { optimizeRoute } from "@/lib/routing/optimize-route";

describe("optimizeRoute", () => {
  const start = { latitude: 39.9, longitude: -82.99 };
  const stops = [
    { id: "far", location: { latitude: 39.99, longitude: -82.99 } },
    { id: "near", location: { latitude: 39.905, longitude: -82.99 } },
    { id: "mid", location: { latitude: 39.94, longitude: -82.99 } },
  ];

  it("visits the nearest unvisited stop first, deterministically", () => {
    const result = optimizeRoute(start, stops);
    expect(result.orderedStopIds).toEqual(["near", "mid", "far"]);
  });

  it("includes every stop exactly once", () => {
    const result = optimizeRoute(start, stops);
    expect(result.orderedStopIds.sort()).toEqual(["far", "mid", "near"].sort());
  });

  it("is deterministic across repeated calls", () => {
    expect(optimizeRoute(start, stops)).toEqual(optimizeRoute(start, stops));
  });

  it("returns an empty route for no stops", () => {
    const result = optimizeRoute(start, []);
    expect(result.orderedStopIds).toEqual([]);
    expect(result.totalMiles).toBe(0);
    expect(result.totalMinutes).toBe(0);
  });

  it("breaks distance ties using the original input order", () => {
    const equidistant = [
      { id: "b", location: { latitude: 39.91, longitude: -82.99 } },
      { id: "a", location: { latitude: 39.89, longitude: -82.99 } },
    ];
    const result = optimizeRoute(start, equidistant);
    expect(result.orderedStopIds[0]).toBe("b");
  });
});
