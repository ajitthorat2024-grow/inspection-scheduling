import { createMockAccelaAdapter } from "@/adapters/accela-adapter";
import { INSPECTORS } from "@/data/inspectors";
import { INSPECTIONS } from "@/data/inspections";

function freshAdapter() {
  // Deep-clone so mutation tests never touch the shared dataset.
  const inspectors = INSPECTORS.map((i) => ({ ...i }));
  const inspections = INSPECTIONS.map((i) => ({ ...i }));
  return createMockAccelaAdapter(inspectors, inspections);
}

describe("createMockAccelaAdapter", () => {
  it("reads an inspection by id", () => {
    const adapter = freshAdapter();
    expect(adapter.getInspection("inspection-0001")?.permitNumber).toBeDefined();
    expect(adapter.getInspection("does-not-exist")).toBeUndefined();
  });

  it("derives a permit view from an inspection", () => {
    const adapter = freshAdapter();
    const inspection = adapter.getInspection("inspection-0001")!;
    const permit = adapter.getPermit(inspection.permitNumber);
    expect(permit).toBeDefined();
    expect(permit!.applicant).toBe(inspection.applicant);
  });

  it("returns the full inspector list", () => {
    const adapter = freshAdapter();
    expect(adapter.getInspectors()).toHaveLength(12);
  });

  it("filters the schedule by date", () => {
    const adapter = freshAdapter();
    expect(adapter.getInspectionSchedule("2026-09-18")).toHaveLength(42);
    expect(adapter.getInspectionSchedule("2099-01-01")).toHaveLength(0);
  });

  it("updates an inspection's assignment", () => {
    const adapter = freshAdapter();
    const updated = adapter.updateInspectionAssignment(
      "inspection-0018",
      "inspector-emily-carter",
    );
    expect(updated.assignedInspector).toBe("inspector-emily-carter");
  });

  it("updates an inspection's status", () => {
    const adapter = freshAdapter();
    const updated = adapter.updateInspectionStatus("inspection-0001", "Completed");
    expect(updated.status).toBe("Completed");
  });

  it("creates deterministic, unique inspection results", () => {
    const adapter = freshAdapter();
    const first = adapter.createInspectionResult("inspection-0001", "Pass", "Looks good");
    const second = adapter.createInspectionResult("inspection-0001", "Pass", "Follow-up");
    expect(first.id).not.toBe(second.id);
    expect(first.recordedAt).not.toBe(second.recordedAt);
  });

  it("records a comment against an inspection", () => {
    const adapter = freshAdapter();
    const comment = adapter.addInspectionComment(
      "inspection-0001",
      "Sarah Mitchell",
      "Confirmed with applicant.",
    );
    expect(comment.inspectionId).toBe("inspection-0001");
  });

  it("throws for unknown inspection ids on mutating methods", () => {
    const adapter = freshAdapter();
    expect(() => adapter.updateInspectionStatus("nope", "Completed")).toThrow();
  });
});
