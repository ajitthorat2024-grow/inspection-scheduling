import { INSPECTIONS } from "@/data/inspections";
import type { AuditEvent } from "@/types";

export interface IntegrationCard {
  id: string;
  name: string;
  statusLabel: string;
  lastSyncLabel: string | null;
  recordsSynchronized: number;
  pending: number;
  failed: number;
}

/**
 * The Accela card is backed by real scenario-store audit events (its sync
 * count and last-sync time genuinely change once a recovery plan or manual
 * schedule change is applied). GIS/Routing/Notifications have no adapters of
 * their own in this build — MASTER_BUILD_PROMPT.md's non-goals explicitly
 * exclude production GIS/SMS/email — so they're static "Connected" cards
 * rather than fabricated activity feeds.
 */
export function getIntegrationCards(auditEvents: AuditEvent[]): IntegrationCard[] {
  const accelaEvents = auditEvents.filter(
    (e) => e.actor === "Accela demo adapter" || e.actor === "InspectIQ" || e.action.includes("Manual schedule"),
  );
  const lastAccelaEvent = [...accelaEvents].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
  const recordsSynchronized = auditEvents.filter((e) => e.objectType === "Inspection").length;

  return [
    {
      id: "accela",
      name: "Accela Civic Platform",
      statusLabel: "Connected — Demo adapter",
      lastSyncLabel: lastAccelaEvent
        ? new Date(lastAccelaEvent.timestamp).toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
            second: "2-digit",
          })
        : null,
      recordsSynchronized,
      pending: 0,
      failed: 0,
    },
    {
      id: "gis",
      name: "GIS",
      statusLabel: "Connected — Synthetic GIS",
      lastSyncLabel: null,
      recordsSynchronized: INSPECTIONS.length,
      pending: 0,
      failed: 0,
    },
    {
      id: "routing",
      name: "Routing",
      statusLabel: "Connected — Deterministic demo engine",
      lastSyncLabel: null,
      recordsSynchronized: INSPECTIONS.length,
      pending: 0,
      failed: 0,
    },
    {
      id: "notifications",
      name: "Notifications",
      statusLabel: "Connected — Simulation",
      lastSyncLabel: null,
      recordsSynchronized: 0,
      pending: 0,
      failed: 0,
    },
  ];
}

export interface AccelaActivityRow {
  id: string;
  time: string;
  recordId: string;
  operation: string;
  direction: "Outbound" | "Inbound";
  status: "Success";
  durationLabel: string;
  correlationId: string;
  details: string;
}

/**
 * Deterministic per-row duration: derived from the audit sequence number
 * (never Math.random()), just enough variation to avoid every row reading
 * an identical, suspiciously-uniform value.
 */
function deterministicDurationMs(sequenceIndex: number): number {
  return 120 + ((sequenceIndex * 37) % 260);
}

export function getAccelaActivityRows(auditEvents: AuditEvent[]): AccelaActivityRow[] {
  return auditEvents
    .filter((e) => e.objectType === "Inspection" || e.objectType === "RecoveryPlan")
    .map((event, index) => ({
      id: event.id,
      time: new Date(event.timestamp).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" }),
      recordId: event.objectId,
      operation: event.action,
      direction: "Outbound" as const,
      status: "Success" as const,
      durationLabel: `${deterministicDurationMs(index)} ms`,
      correlationId: `corr-${event.id}`,
      details: `Simulated write — ${event.reason}`,
    }));
}
