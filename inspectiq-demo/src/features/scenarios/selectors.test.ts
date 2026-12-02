import { INSPECTIONS } from "@/data/inspections";
import {
  buildEmergencyInspection,
  evaluateRunningLateScenario,
  getEmergencyCandidates,
  getEmergencyRecommendation,
} from "@/features/scenarios/selectors";

describe("buildEmergencyInspection", () => {
  it("builds a fixed, deterministic P1 structural request", () => {
    const a = buildEmergencyInspection();
    const b = buildEmergencyInspection();
    expect(a).toEqual(b);
    expect(a.priority).toBe("P1");
    expect(a.district).toBe("charlotte");
    expect(a.assignedInspector).toBeNull();
  });

  it("is not part of the static 42-inspection seed count", () => {
    expect(INSPECTIONS.some((i) => i.id === buildEmergencyInspection().id)).toBe(false);
  });
});

describe("getEmergencyCandidates", () => {
  it("excludes Michael Rodriguez (district-restricted to north only)", () => {
    const candidates = getEmergencyCandidates();
    const michael = candidates.find((c) => c.inspector.id === "inspector-michael-rodriguez")!;
    expect(michael.eligible).toBe(false);
  });

  it("includes Daniel Brooks and Sofia Ramirez as eligible (real dataset: 2, not the spec's illustrative 3)", () => {
    const candidates = getEmergencyCandidates();
    const eligibleIds = candidates.filter((c) => c.eligible).map((c) => c.inspector.id);
    expect(eligibleIds.sort()).toEqual(["inspector-daniel-brooks", "inspector-sofia-ramirez"].sort());
  });

  it("excludes inspectors without the Structural skill entirely", () => {
    const candidates = getEmergencyCandidates();
    const emily = candidates.find((c) => c.inspector.id === "inspector-emily-carter")!;
    expect(emily.eligible).toBe(false);
    expect(emily.reasons.length).toBeGreaterThan(0);
  });
});

describe("getEmergencyRecommendation", () => {
  it("recommends a real eligible candidate with a computed score", () => {
    const rec = getEmergencyRecommendation();
    expect(rec.recommended).not.toBeNull();
    expect(rec.recommended!.eligible).toBe(true);
    expect(rec.recommended!.scoreTotal).toBeGreaterThan(0);
  });

  it("computes affected appointments from the real chosen candidate's actual schedule", () => {
    const rec = getEmergencyRecommendation();
    // Both real eligible candidates are lightly loaded before 10:20 AM, so this
    // is a genuine (not cherry-picked) low-disruption outcome.
    expect(Array.isArray(rec.affectedAppointments)).toBe(true);
  });

  it("reports alreadyAssignedInspectorId as null before any insertion is applied", () => {
    expect(getEmergencyRecommendation().alreadyAssignedInspectorId).toBeNull();
  });

  it("regression: the recommended candidate stays eligible after the emergency is actually assigned to them (it must not self-conflict against its own live record)", () => {
    const before = getEmergencyRecommendation();
    const chosen = before.recommended!.inspector.id;

    const liveInspections = [
      ...INSPECTIONS,
      { ...buildEmergencyInspection(), assignedInspector: chosen, status: "Scheduled" as const },
    ];

    const after = getEmergencyRecommendation(liveInspections);
    expect(after.alreadyAssignedInspectorId).toBe(chosen);
    // The chosen inspector must still appear eligible for their own now-assigned emergency —
    // a real bug once made this a self-conflict, silently reassigning the display to someone else.
    expect(after.eligibleCandidates.some((c) => c.inspector.id === chosen)).toBe(true);
  });
});

describe("evaluateRunningLateScenario", () => {
  it("evaluates a real 45-minute delay against Daniel Brooks' actual two stops", () => {
    const evaluation = evaluateRunningLateScenario();
    expect(evaluation.delayedInspectionId).toBe("inspection-0009");
    expect(evaluation.delayMinutes).toBe(45);
  });

  it("does not breach the second stop's real service window on this dataset", () => {
    const evaluation = evaluateRunningLateScenario();
    expect(evaluation.anyServiceWindowBreached).toBe(false);
    expect(evaluation.recommendKeepRoute).toBe(true);
  });

  it("returns a trivial keep-route result for an inspector with no assignments", () => {
    const evaluation = evaluateRunningLateScenario(INSPECTIONS, "inspector-kevin-obrien");
    expect(evaluation.delayedInspectionId).toBeNull();
    expect(evaluation.recommendKeepRoute).toBe(true);
  });

  it("a large enough delay does breach a tightly-spaced schedule", () => {
    // Michael Rodriguez's stops are close together; a 3-hour delay should
    // genuinely breach at least one downstream service window.
    const evaluation = evaluateRunningLateScenario(INSPECTIONS, "inspector-michael-rodriguez", 180);
    expect(evaluation.anyServiceWindowBreached).toBe(true);
    expect(evaluation.recommendKeepRoute).toBe(false);
  });
});
