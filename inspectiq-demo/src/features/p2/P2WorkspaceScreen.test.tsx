import { render, screen } from "@testing-library/react";
import { P2WorkspaceScreen } from "@/features/p2/P2WorkspaceScreen";
import type { P2SourceSummary } from "@/server/p2/repository";

const summary: P2SourceSummary = {
  manifest: {
    workbookFileName: "Inspection_Data_I2I_High_Load_20pct.xlsx",
    workbookSha256: "e604af45c5d2aaaaaaaa",
    importedAt: "2026-09-24T09:33:38.963Z",
    sheets: [
      { name: "Inspections Due", dataRows: 487 },
      { name: "Inspector-Discipline", dataRows: 281 },
      { name: "Inspector-District", dataRows: 2537 },
    ],
    scheduleDates: [{ date: "2026-09-23", inspectionCount: 487 }],
    dataChecks: [],
  },
  inspectorIdCount: 107,
  disciplineCount: 40,
  districtCount: 120,
  inspectionTeamCount: 9,
  assignmentLogicReference: { available: false, fileName: "Current Inspector Assignment Logic.js" },
};

describe("P2WorkspaceScreen", () => {
  it("shows the Supervisor Dashboard without the source data section", () => {
    render(<P2WorkspaceScreen summary={summary} scopeCards={<p>cards</p>} />);
    expect(screen.getByRole("heading", { name: "Supervisor Dashboard" })).toBeInTheDocument();
    expect(screen.getByText("cards")).toBeInTheDocument();
    expect(screen.queryByText("Source data")).not.toBeInTheDocument();
    expect(screen.queryByText("2026-09-23 (487)")).not.toBeInTheDocument();
  });

  it("explains how to import when no source data exists, without inventing any", () => {
    render(<P2WorkspaceScreen summary={null} />);
    expect(screen.getByText("Source data not imported")).toBeInTheDocument();
  });
});
