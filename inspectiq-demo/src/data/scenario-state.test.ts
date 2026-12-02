import { useScenarioStore } from "@/data/scenario-state";
import { INSPECTIONS } from "@/data/inspections";
import { getRecoveryStrategies } from "@/features/recovery/selectors";
import { EMERGENCY_INSPECTION_ID } from "@/features/scenarios/selectors";

describe("useScenarioStore", () => {
  beforeEach(() => {
    useScenarioStore.getState().reset();
  });

  it("starts at NORMAL_DAY with the seeded inspections and no audit events", () => {
    const state = useScenarioStore.getState();
    expect(state.stage).toBe("NORMAL_DAY");
    expect(state.inspections).toBe(INSPECTIONS);
    expect(state.auditEvents).toEqual([]);
  });

  it("applyRecoveryPlan reassigns inspections without mutating the original seeded array", () => {
    const [strategyA] = getRecoveryStrategies();
    const beforeSnapshot = JSON.stringify(INSPECTIONS);

    useScenarioStore.getState().applyRecoveryPlan(strategyA.assignments);

    expect(JSON.stringify(INSPECTIONS)).toBe(beforeSnapshot);

    const state = useScenarioStore.getState();
    expect(state.inspections).not.toBe(INSPECTIONS);
    expect(state.stage).toBe("ACCELA_SYNCED");

    for (const change of strategyA.assignments) {
      const updated = state.inspections.find((i) => i.id === change.inspectionId)!;
      expect(updated.assignedInspector).toBe(change.newInspectorId);
    }
  });

  it("records one audit event per resolved assignment plus a final sync event", () => {
    const [strategyA] = getRecoveryStrategies();
    useScenarioStore.getState().applyRecoveryPlan(strategyA.assignments);

    const events = useScenarioStore.getState().auditEvents;
    const resolvedCount = strategyA.assignments.filter((a) => a.newInspectorId).length;
    // +1 unresolved (still gets an "Unassigned inspection" event) +1 final sync event.
    expect(events.length).toBe(strategyA.assignments.length + 1);
    expect(events[events.length - 1].actor).toBe("Accela demo adapter");
    expect(resolvedCount).toBeGreaterThan(0);
  });

  it("audit event timestamps are fixed demo-narrative times, never real wall-clock time", () => {
    const before = Date.now();
    const [strategyA] = getRecoveryStrategies();
    useScenarioStore.getState().applyRecoveryPlan(strategyA.assignments);
    const events = useScenarioStore.getState().auditEvents;

    for (const event of events) {
      const eventTime = Date.parse(event.timestamp);
      // The fixed demo timestamp (Sept 18 2026) is nowhere near "now" (2026 test run or earlier).
      expect(Math.abs(eventTime - before)).toBeGreaterThan(1000 * 60 * 60 * 24);
    }
  });

  it("reset clears inspections, audit events, and selected strategy back to defaults", () => {
    const [strategyA] = getRecoveryStrategies();
    useScenarioStore.getState().selectStrategy("strategy-a");
    useScenarioStore.getState().applyRecoveryPlan(strategyA.assignments);

    useScenarioStore.getState().reset();

    const state = useScenarioStore.getState();
    expect(state.stage).toBe("NORMAL_DAY");
    expect(state.inspections).toBe(INSPECTIONS);
    expect(state.auditEvents).toEqual([]);
    expect(state.selectedStrategyId).toBeNull();
  });

  it("recordAuditEvent appends without needing a full plan application", () => {
    useScenarioStore.getState().recordAuditEvent({
      timestamp: "2026-09-18T07:05:02",
      actor: "Inspector availability feed",
      action: "Marked absent",
      objectType: "Inspector",
      objectId: "inspector-michael-rodriguez",
      before: "Available",
      after: "Absent",
      reason: "Reported sick.",
    });
    expect(useScenarioStore.getState().auditEvents).toHaveLength(1);
  });

  it("triggerEmergencyInspection appends the synthetic record without touching the seed count", () => {
    useScenarioStore.getState().triggerEmergencyInspection();
    const state = useScenarioStore.getState();
    expect(state.inspections).toHaveLength(INSPECTIONS.length + 1);
    expect(state.inspections.some((i) => i.id === EMERGENCY_INSPECTION_ID)).toBe(true);
    expect(INSPECTIONS).toHaveLength(42);
  });

  it("triggerEmergencyInspection is idempotent", () => {
    useScenarioStore.getState().triggerEmergencyInspection();
    useScenarioStore.getState().triggerEmergencyInspection();
    expect(useScenarioStore.getState().inspections).toHaveLength(INSPECTIONS.length + 1);
  });

  it("applyEmergencyInsertion assigns the emergency inspection and records an audit event", () => {
    useScenarioStore.getState().triggerEmergencyInspection();
    useScenarioStore.getState().applyEmergencyInsertion("inspector-daniel-brooks");

    const state = useScenarioStore.getState();
    const emergency = state.inspections.find((i) => i.id === EMERGENCY_INSPECTION_ID)!;
    expect(emergency.assignedInspector).toBe("inspector-daniel-brooks");
    expect(emergency.status).toBe("Scheduled");
    expect(state.auditEvents.some((e) => e.action === "Emergency inspection inserted")).toBe(true);
  });
});
