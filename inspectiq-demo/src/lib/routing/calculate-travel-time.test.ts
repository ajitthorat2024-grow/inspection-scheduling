import { calculateDistanceMiles, calculateTravelTime } from "@/lib/routing/calculate-travel-time";

describe("calculateTravelTime", () => {
  it("returns zero-ish travel for the same point (only the fixed overhead)", () => {
    const point = { latitude: 39.9, longitude: -82.99 };
    const result = calculateTravelTime(point, point);
    expect(result.miles).toBe(0);
    expect(result.minutes).toBeGreaterThan(0); // fixed per-stop overhead still applies
  });

  it("is symmetric (A to B equals B to A)", () => {
    const a = { latitude: 39.965, longitude: -82.985 };
    const b = { latitude: 39.845, longitude: -82.995 };
    expect(calculateTravelTime(a, b)).toEqual(calculateTravelTime(b, a));
  });

  it("is deterministic across repeated calls", () => {
    const a = { latitude: 39.965, longitude: -82.985 };
    const b = { latitude: 39.9, longitude: -82.91 };
    expect(calculateTravelTime(a, b)).toEqual(calculateTravelTime(a, b));
  });

  it("increases monotonically with distance", () => {
    const origin = { latitude: 39.9, longitude: -82.99 };
    const near = { latitude: 39.91, longitude: -82.99 };
    const far = { latitude: 39.99, longitude: -82.99 };
    expect(calculateTravelTime(origin, near).minutes).toBeLessThan(
      calculateTravelTime(origin, far).minutes,
    );
  });
});

describe("calculateDistanceMiles", () => {
  it("never returns a negative distance", () => {
    const a = { latitude: 39.965, longitude: -82.985 };
    const b = { latitude: 39.845, longitude: -83.075 };
    expect(calculateDistanceMiles(a, b)).toBeGreaterThan(0);
  });
});
