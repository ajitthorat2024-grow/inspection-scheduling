import { render, screen } from "@testing-library/react";
import { AppShell } from "@/components/AppShell";

jest.mock("next/navigation", () => ({
  usePathname: () => "/overview",
}));

describe("AppShell", () => {
  it("renders the brand, all 8 navigation destinations, and page content", () => {
    render(
      <AppShell>
        <div>Test content</div>
      </AppShell>,
    );

    expect(screen.getByText("InspectIQ")).toBeInTheDocument();
    expect(screen.getByText("Test content")).toBeInTheDocument();

    const labels = [
      "Overview",
      "Live operations",
      "Schedule",
      "Map",
      "Inspectors",
      "Exceptions",
      "Analytics",
      "Integration status",
    ];
    for (const label of labels) {
      // The active destination's label also appears in the top bar's current-section
      // text, so a route's own label can legitimately render twice.
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
  });

  it("links to the separate P2 scheduling-agent POC", () => {
    render(
      <AppShell>
        <div />
      </AppShell>,
    );
    expect(screen.getByRole("link", { name: /P2 scheduling agent/ })).toHaveAttribute("href", "/p2");
  });
});
