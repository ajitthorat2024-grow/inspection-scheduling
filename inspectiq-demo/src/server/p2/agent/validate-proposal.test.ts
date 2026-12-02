import {
  checkComparisonSummary,
  validateAssignment,
  validateBatchSubmission,
  validateFinalSubmission,
} from "@/server/p2/agent/validate-proposal";

describe("checkComparisonSummary", () => {
  const items = (["same", "changed", "changed", "currently_unassigned", "not_comparable"] as const).map((c) => ({
    comparisonWithCurrentAssignment: c,
  }));

  it("accepts a summary that equals the count of per-item values", () => {
    expect(
      checkComparisonSummary(items, { sameInspector: 1, changedInspector: 2, newlyAssigned: 0, unassigned: 1, notComparable: 1 }),
    ).toEqual([]);
  });

  it("reports every mismatched field without changing anything", () => {
    const summary = { sameInspector: 2, changedInspector: 2, newlyAssigned: 0, unassigned: 1, notComparable: 0 };
    const before = JSON.stringify([items, summary]);
    const errors = checkComparisonSummary(items, summary);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/sameInspector is 2, but 1 .* "same"/);
    expect(errors[1]).toMatch(/notComparable is 0, but 1 .* "not_comparable"/);
    expect(JSON.stringify([items, summary])).toBe(before);
  });
});

/** A compact (v2) decision: structured fields only, no narrative. */
const assigned = {
  inspectionNo: "702666",
  result: "assigned",
  originalDate: "2026-09-25",
  proposedDate: "2026-09-25",
  changeNote: null,
  proposedInspectorId: "ABC",
  startTime: "08:30",
  endTime: "08:45",
  travelMinutesBefore: 30,
  requiredDiscipline: "Res Reno <40K - Building",
  reasonCode: "IN_DISTRICT_ASSIGNMENT",
  sourceRefs: ["INSP:702666", "DISC:ABC", "DISTRICT:125"],
  comparisonWithCurrentAssignment: "newly_assigned",
  changeFromPreviousProposal: null,
};

const unassigned = {
  ...assigned,
  proposedInspectorId: null,
  proposedDate: null,
  startTime: null,
  endTime: null,
  travelMinutesBefore: 0,
  result: "needs_clarification",
  requiredDiscipline: "unresolved",
  reasonCode: "NEEDS_SOURCE_CLARIFICATION",
  sourceRefs: ["INSP:702666"],
};

describe("validateAssignment", () => {
  it("accepts a well-formed item and returns its values unchanged", () => {
    expect(validateAssignment(assigned, "a")).toEqual({ ok: true, value: assigned });
    expect(validateAssignment(unassigned, "a")).toEqual({ ok: true, value: unassigned });
  });

  it("rejects wrong types, enums, and time formats", () => {
    const result = validateAssignment(
      { ...assigned, travelMinutesBefore: -5, result: "maybe", startTime: "8:30am", comparisonWithCurrentAssignment: "similar" },
      "a",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.join("\n")).toMatch(/travelMinutesBefore/);
      expect(result.errors.join("\n")).toMatch(/result must be one of/);
      expect(result.errors.join("\n")).toMatch(/startTime must be HH:MM/);
      expect(result.errors.join("\n")).toMatch(/comparisonWithCurrentAssignment/);
    }
  });

  it("requires source references and a controlled reason code, but no narrative", () => {
    expect(validateAssignment({ ...assigned, sourceRefs: [] }, "a").ok).toBe(false);
    expect(validateAssignment({ ...assigned, sourceRefs: ["Inspections Due row 2"] }, "a").ok).toBe(false);
    expect(validateAssignment({ ...assigned, reasonCode: "BECAUSE" }, "a").ok).toBe(false);
    expect("reason" in assigned || "evidence" in assigned).toBe(false);
    // A long-form narrative is not part of the contract and is not stored.
    const withNarrative = validateAssignment({ ...assigned, reason: "A long paragraph…", evidence: ["row 2"] }, "a");
    expect(withNarrative.ok && ("reason" in withNarrative.value || "evidence" in withNarrative.value)).toBe(false);
  });

  it("requires dates that match the result: proposedDate for bookings, null otherwise", () => {
    expect(validateAssignment({ ...assigned, proposedDate: null }, "a").ok).toBe(false);
    expect(validateAssignment({ ...assigned, originalDate: "25/09/2026" }, "a").ok).toBe(false);
    expect(validateAssignment({ ...unassigned, proposedDate: "2026-09-28" }, "a").ok).toBe(false);
    const rescheduled = {
      ...assigned,
      result: "rescheduled_next_available",
      proposedDate: "2026-09-28",
      reasonCode: "NEXT_AVAILABLE_BUSINESS_DAY",
      changeNote: "No safe slot on Fri; earliest Mon 08:30.",
      unassignedEvidence: { qualifiedInspectorsConsidered: ["ABC"], availableWindowsChecked: ["ABC Fri: full"] },
    };
    expect(validateAssignment(rescheduled, "a")).toEqual({ ok: true, value: rescheduled });
    expect(validateAssignment({ ...assigned, changeNote: "not allowed here" }, "a").ok).toBe(false);
  });

  it("requires the reason code to match the result, and keeps change notes to one short sentence", () => {
    expect(validateAssignment({ ...assigned, reasonCode: "UNASSIGNED_NO_SAFE_WINDOW" }, "a").ok).toBe(false);
    expect(validateAssignment({ ...unassigned, reasonCode: "QUALIFIED_FREE_WINDOW" }, "a").ok).toBe(false);
    expect(validateAssignment({ ...assigned, changeFromPreviousProposal: "x".repeat(241) }, "a").ok).toBe(false);
    expect(validateAssignment({ ...assigned, changeFromPreviousProposal: "Reassigned: MCCANPJ absent." }, "a").ok).toBe(true);
  });

  it("requires an assigned item to name an inspector and times, and a non-assigned item to name none", () => {
    expect(validateAssignment({ ...assigned, proposedInspectorId: null }, "a").ok).toBe(false);
    expect(validateAssignment({ ...assigned, endTime: "08:15" }, "a").ok).toBe(false);
    expect(validateAssignment({ ...unassigned, proposedInspectorId: "ABC" }, "a").ok).toBe(false);
  });
});

describe("batch and final submissions", () => {
  it("collects every error in a batch rather than stopping at the first", () => {
    const result = validateBatchSubmission({
      runId: "r1",
      assignments: [{ ...assigned, result: "x" }, { ...assigned, sourceRefs: "INSP:1" }],
      unresolvedItems: [{ inspectionNo: null, issue: "", requiredClientInput: "x" }],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.length).toBeGreaterThanOrEqual(3);
  });

  it("validates the final summary parts of the contract", () => {
    const final = {
      runId: "r1",
      status: "needs_clarification",
      assumptionsUsed: ["Shift 08:00–15:00"],
      absenceInputs: [{ inspectorId: "ABC", inspectorName: "Ann Bee", date: "2026-09-23", note: null }],
      inspectorSummary: [
        {
          inspectorId: "ABC",
          inspectorName: "Ann Bee",
          assignedInspectionCount: 1,
          plannedWorkMinutes: 15,
          plannedTravelMinutes: 30,
          totalPlannedMinutes: 45,
          withinShift: true,
        },
      ],
      unresolvedItems: [],
      comparisonSummary: { sameInspector: 0, changedInspector: 0, newlyAssigned: 1, unassigned: 0, notComparable: 0 },
    };
    expect(validateFinalSubmission(final).ok).toBe(true);
    expect(validateFinalSubmission({ ...final, status: "approved" }).ok).toBe(false);
    expect(validateFinalSubmission({ ...final, assumptionsUsed: [] }).ok).toBe(false);
    expect(validateFinalSubmission({ ...final, comparisonSummary: { sameInspector: 1 } }).ok).toBe(false);
  });
});

describe("unassignedEvidence", () => {
  const unassigned = {
    ...assigned,
    proposedInspectorId: null,
    proposedDate: null,
    startTime: null,
    endTime: null,
    travelMinutesBefore: 0,
    result: "unassigned",
    reasonCode: "UNASSIGNED_NO_SAFE_WINDOW",
  };

  it("requires the qualified inspectors considered and the windows checked for an unassigned item", () => {
    expect(validateAssignment({ ...unassigned, unassignedEvidence: null }, "a").ok).toBe(false);
    expect(validateAssignment({ ...unassigned, unassignedEvidence: { qualifiedInspectorsConsidered: [], availableWindowsChecked: ["x"] } }, "a").ok).toBe(false);
    expect(validateAssignment({ ...unassigned, unassignedEvidence: { qualifiedInspectorsConsidered: ["ABC"], availableWindowsChecked: [] } }, "a").ok).toBe(false);
    const ok = { ...unassigned, unassignedEvidence: { qualifiedInspectorsConsidered: ["ABC"], availableWindowsChecked: ["ABC 14:00-14:30: taken"] } };
    expect(validateAssignment(ok, "a")).toEqual({ ok: true, value: ok });
  });

  it("rejects evidence on anything other than an unassigned item", () => {
    const withEvidence = { ...assigned, unassignedEvidence: { qualifiedInspectorsConsidered: ["ABC"], availableWindowsChecked: ["x"] } };
    expect(validateAssignment(withEvidence, "a").ok).toBe(false);
    expect(validateAssignment({ ...assigned, unassignedEvidence: null }, "a").ok).toBe(true);
  });
});
