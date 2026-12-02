import { getAccelaActivityRows, getIntegrationCards } from "@/features/integrations/selectors";
import type { AuditEvent } from "@/types";

const SAMPLE_EVENTS: AuditEvent[] = [
  {
    id: "audit-1",
    timestamp: "2026-09-18T07:12:41",
    actor: "InspectIQ",
    action: "Reassigned inspection",
    objectType: "Inspection",
    objectId: "inspection-0001",
    before: "inspector-michael-rodriguez",
    after: "inspector-daniel-brooks",
    reason: "Recovery plan applied.",
  },
  {
    id: "audit-2",
    timestamp: "2026-09-18T07:13:42",
    actor: "Accela demo adapter",
    action: "1 simulated record update synchronized",
    objectType: "RecoveryPlan",
    objectId: "RP-0918-001",
    before: null,
    after: null,
    reason: "Recovery plan approved and applied.",
  },
];

describe("getIntegrationCards", () => {
  it("shows zero records synchronized with no audit events", () => {
    const cards = getIntegrationCards([]);
    const accela = cards.find((c) => c.id === "accela")!;
    expect(accela.recordsSynchronized).toBe(0);
    expect(accela.lastSyncLabel).toBeNull();
  });

  it("reflects real audit events once a plan has been applied", () => {
    const cards = getIntegrationCards(SAMPLE_EVENTS);
    const accela = cards.find((c) => c.id === "accela")!;
    expect(accela.recordsSynchronized).toBe(1);
    expect(accela.lastSyncLabel).not.toBeNull();
  });

  it("always returns exactly four cards", () => {
    expect(getIntegrationCards([])).toHaveLength(4);
  });
});

describe("getAccelaActivityRows", () => {
  it("returns one row per Inspection/RecoveryPlan audit event", () => {
    const rows = getAccelaActivityRows(SAMPLE_EVENTS);
    expect(rows).toHaveLength(2);
    expect(rows[0].recordId).toBe("inspection-0001");
  });

  it("labels details as simulated, never implying a production transaction", () => {
    const rows = getAccelaActivityRows(SAMPLE_EVENTS);
    expect(rows.every((r) => r.details.startsWith("Simulated write"))).toBe(true);
  });
});
