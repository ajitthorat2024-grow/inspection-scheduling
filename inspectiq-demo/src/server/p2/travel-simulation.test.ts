/** @jest-environment node */
import { isRemoteInspection, movementKey, P2_TRAVEL_SIMULATION, simulatedMinutes, simulateTravel, type TravelMovement } from "@/server/p2/travel-simulation";

const move = (overrides: Partial<TravelMovement> = {}): TravelMovement => ({
  inspectorId: "BURKEMJ",
  scheduleDate: "2026-09-25",
  fromInspectionNo: "703595",
  toInspectionNo: "703741",
  fromParcelNumber: "22548119",
  toParcelNumber: "22548119",
  toIsRemote: false,
  ...overrides,
});

describe("POC travel-time simulator", () => {
  it("1. same inspector, same day, consecutive physical inspections at the same non-empty parcel: 0 minutes", () => {
    expect(simulateTravel(move())).toEqual({
      travelType: "same_parcel",
      travelMinutes: 0,
      reason: "Same parcel — no travel required",
      configVersion: P2_TRAVEL_SIMULATION.version,
    });
  });

  it("2. a remote / LRI inspection is always 0 minutes", () => {
    expect(simulateTravel(move({ toIsRemote: true, toParcelNumber: "999" }))).toMatchObject({ travelType: "remote_lri", travelMinutes: 0, reason: "Remote/LRI — no travel" });
    expect(isRemoteInspection({ inspectionType: "LRI - Remote Video Inspection", recordTypeAlias: null })).toBe(true);
    expect(isRemoteInspection({ inspectionType: "FI - Final Inspection", recordTypeAlias: "Residential Permit" })).toBe(false);
  });

  it("3. every other physical trip is 5–45 minutes inclusive, never 1–4, never negative, never above 45", () => {
    const values = Array.from({ length: 5000 }, (_, i) => simulatedMinutes(`movement-${i}`));
    expect(Math.min(...values)).toBeGreaterThanOrEqual(5);
    expect(Math.max(...values)).toBeLessThanOrEqual(45);
    expect(values.every((v) => Number.isInteger(v))).toBe(true);
    const other = simulateTravel(move({ toParcelNumber: "11111111" }));
    expect(other.travelType).toBe("simulated");
    expect(other.travelMinutes).toBeGreaterThanOrEqual(5);
    expect(other.travelMinutes).toBeLessThanOrEqual(45);
  });

  it("4. follows a normal distribution around the configured mean of 20 minutes", () => {
    const values = Array.from({ length: 20000 }, (_, i) => simulatedMinutes(`sample-${i}`));
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    // Truncating to 5–45 shifts a mean-20 normal slightly upward; it stays close to 20.
    expect(mean).toBeGreaterThan(19);
    expect(mean).toBeLessThan(22);
    const near = (lo: number, hi: number) => values.filter((v) => v >= lo && v <= hi).length;
    expect(near(17, 23)).toBeGreaterThan(near(5, 11));
    expect(near(17, 23)).toBeGreaterThan(near(39, 45) * 10);
    // The mode is near the mean.
    const counts = new Map<number, number>();
    for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
    const mode = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    expect(Math.abs(mode - 20)).toBeLessThanOrEqual(2);
  });

  it("is stable: the same movement always gets the same value; a different movement may not", () => {
    const m = move({ toParcelNumber: "11111111" });
    expect(simulateTravel(m).travelMinutes).toBe(simulateTravel({ ...m }).travelMinutes);
    expect(simulatedMinutes(movementKey(m))).toBe(simulateTravel(m).travelMinutes);
  });

  it("the first physical inspection of the day has no previous parcel and gets a stable 5–45 value", () => {
    const first = move({ fromInspectionNo: null, fromParcelNumber: null });
    const result = simulateTravel(first);
    expect(result.travelType).toBe("simulated");
    expect(result.travelMinutes).toBe(simulateTravel(first).travelMinutes);
    expect(result.travelMinutes).toBeGreaterThanOrEqual(5);
  });

  it("6. missing parcel numbers never count as the same parcel", () => {
    for (const [from, to] of [
      [null, null],
      ["", ""],
      ["  ", "  "],
      ["22548119", null],
      [null, "22548119"],
    ] as const) {
      const r = simulateTravel(move({ fromParcelNumber: from, toParcelNumber: to }));
      expect(r.travelType).toBe("simulated");
      expect(r.travelMinutes).toBeGreaterThanOrEqual(5);
    }
  });
});
