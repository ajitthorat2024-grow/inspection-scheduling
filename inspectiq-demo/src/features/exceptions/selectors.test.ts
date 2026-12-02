import { INSPECTIONS } from "@/data/inspections";
import { getExceptionCounts, getExceptionEventHistory, getExceptionRows } from "@/features/exceptions/selectors";

describe("getExceptionRows", () => {
  it("shows no inspector-absence row on a normal day", () => {
    const rows = getExceptionRows("NORMAL_DAY");
    expect(rows.some((r) => r.id === "exception-absence")).toBe(false);
  });

  it("shows an open, action-required absence row once the scenario is active", () => {
    const rows = getExceptionRows("INSPECTOR_ABSENT");
    const absence = rows.find((r) => r.id === "exception-absence");
    expect(absence?.tab).toBe("action-required");
    expect(absence?.status).toBe("Open");
    expect(absence?.affectedCount).toBe(8);
  });

  it("moves the absence row to resolved-today once synced", () => {
    const rows = getExceptionRows("ACCELA_SYNCED");
    const absence = rows.find((r) => r.id === "exception-absence");
    expect(absence?.tab).toBe("resolved-today");
    expect(absence?.status).toBe("Resolved");
  });

  it("creates one row per unassigned inspection in the real dataset", () => {
    const rows = getExceptionRows();
    const unassignedRows = rows.filter((r) => r.id.startsWith("exception-unassigned-"));
    const expected = INSPECTIONS.filter((i) => i.status === "Unassigned").length;
    expect(unassignedRows).toHaveLength(expected);
  });

  it("real assignment via applyPendingOverrides-style mutation clears the unassigned row", () => {
    const mutated = INSPECTIONS.map((i) =>
      i.status === "Unassigned" ? { ...i, status: "Scheduled" as const, assignedInspector: "inspector-sofia-ramirez" } : i,
    );
    const rows = getExceptionRows("NORMAL_DAY", mutated);
    expect(rows.some((r) => r.id.startsWith("exception-unassigned-"))).toBe(false);
  });

  it("groups at-risk inspections into a single monitoring row", () => {
    const rows = getExceptionRows();
    const atRisk = rows.find((r) => r.id === "exception-at-risk");
    expect(atRisk?.tab).toBe("monitoring");
    expect(atRisk?.affectedCount).toBe(INSPECTIONS.filter((i) => i.status === "AtRisk").length);
  });

  it("never fabricates a Certification mismatch or Applicant unavailable row", () => {
    const rows = getExceptionRows();
    expect(rows.some((r) => r.title === "Certification mismatch")).toBe(false);
    expect(rows.some((r) => r.title === "Applicant unavailable")).toBe(false);
  });
});

describe("getExceptionCounts", () => {
  it("tallies rows per tab", () => {
    const rows = getExceptionRows("INSPECTOR_ABSENT");
    const counts = getExceptionCounts(rows);
    expect(counts.actionRequired + counts.monitoring + counts.resolvedToday).toBe(rows.length);
  });
});

describe("getExceptionEventHistory", () => {
  it("returns an empty list when no audit events relate to the row", () => {
    const rows = getExceptionRows("INSPECTOR_ABSENT");
    const absence = rows.find((r) => r.id === "exception-absence")!;
    expect(getExceptionEventHistory(absence, [])).toEqual([]);
  });
});
