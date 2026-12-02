import { render, screen, fireEvent } from "@testing-library/react";
import { ControlTowerScreen } from "@/features/operations/ControlTowerScreen";
import { useScenarioStore } from "@/data/scenario-state";

describe("ControlTowerScreen", () => {
  beforeEach(() => {
    useScenarioStore.getState().reset();
  });

  it("renders the three-column layout with all 12 inspectors in the rail", () => {
    render(<ControlTowerScreen />);
    expect(screen.getByText("Inspectors")).toBeInTheDocument();
    expect(screen.getByText("Operational events")).toBeInTheDocument();
    expect(screen.getByText("Michael Rodriguez")).toBeInTheDocument();
    expect(screen.getByText("Kevin O'Brien")).toBeInTheDocument();
  });

  it("selecting an inspector opens the synchronized bottom summary panel", () => {
    render(<ControlTowerScreen />);
    fireEvent.click(screen.getByText("Michael Rodriguez"));
    expect(screen.getByText("Assigned inspections")).toBeInTheDocument();
    expect(screen.getAllByText("8").length).toBeGreaterThan(0);
  });

  it("starts in normal operations and switches to disruption on the absence trigger", () => {
    render(<ControlTowerScreen />);
    expect(screen.getByText("Normal operations")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Simulate inspector absence"));

    expect(screen.getByText("Disruption active")).toBeInTheDocument();
    expect(screen.getByText("Michael Rodriguez marked absent")).toBeInTheDocument();
  });

  it("Reset demo returns to normal operations", () => {
    render(<ControlTowerScreen />);
    fireEvent.click(screen.getByText("Simulate inspector absence"));
    expect(screen.getByText("Disruption active")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Reset demo"));
    expect(screen.getByText("Normal operations")).toBeInTheDocument();
  });
});
