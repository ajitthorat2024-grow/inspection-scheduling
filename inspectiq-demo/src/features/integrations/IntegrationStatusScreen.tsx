"use client";

import { useMemo } from "react";
import { useScenarioStore } from "@/data/scenario-state";
import { getAccelaActivityRows, getIntegrationCards } from "@/features/integrations/selectors";

export function IntegrationStatusScreen() {
  const auditEvents = useScenarioStore((state) => state.auditEvents);
  const cards = useMemo(() => getIntegrationCards(auditEvents), [auditEvents]);
  const activityRows = useMemo(() => getAccelaActivityRows(auditEvents), [auditEvents]);

  return (
    <div className="mx-auto min-[1600px]:max-w-[1760px]">
      <header className="flex h-16 items-center justify-between">
        <div>
          <h1 className="text-page-title text-text-primary">Integration status</h1>
          <p className="text-body text-text-secondary">
            Demo adapters simulate external systems; no production systems are connected.
          </p>
        </div>
        <span className="inline-flex h-[26px] items-center rounded-full bg-neutral-bg px-2.5 text-[12px] font-[650] text-text-secondary">
          DEMONSTRATION ENVIRONMENT
        </span>
      </header>

      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
        {cards.map((card) => (
          <div key={card.id} className="flex h-[104px] items-center justify-between rounded-lg border border-border bg-surface px-4">
            <div>
              <p className="text-body-strong text-text-primary">{card.name}</p>
              <p className="text-body text-success">{card.statusLabel}</p>
              {card.lastSyncLabel && (
                <p className="text-metadata text-text-muted">Last sync: {card.lastSyncLabel}</p>
              )}
            </div>
            <div className="flex items-center gap-4 text-right">
              <Stat label="Synced" value={card.recordsSynchronized} />
              <Stat label="Pending" value={card.pending} />
              <Stat label="Failed" value={card.failed} />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4">
        <p className="text-panel-title text-text-primary">Accela activity</p>
        <div className="mt-2 overflow-x-auto rounded-lg border border-border bg-surface">
          {activityRows.length === 0 ? (
            <p className="px-4 py-6 text-body text-text-secondary">
              No records have been synchronized yet this session.
            </p>
          ) : (
            <table className="w-full min-w-[960px] text-left">
              <thead>
                <tr className="h-9 border-b border-border text-metadata text-text-muted">
                  <th className="px-3 font-semibold">Time</th>
                  <th className="px-3 font-semibold">Record ID</th>
                  <th className="px-3 font-semibold">Operation</th>
                  <th className="px-3 font-semibold">Direction</th>
                  <th className="px-3 font-semibold">Status</th>
                  <th className="px-3 font-semibold">Duration</th>
                  <th className="px-3 font-semibold">Correlation ID</th>
                  <th className="px-3 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody>
                {activityRows.map((row) => (
                  <tr key={row.id} className="h-11 border-b border-border last:border-b-0">
                    <td className="px-3 text-body text-text-secondary">{row.time}</td>
                    <td className="px-3 text-body text-text-secondary">{row.recordId}</td>
                    <td className="px-3 text-body text-text-secondary">{row.operation}</td>
                    <td className="px-3 text-body text-text-secondary">{row.direction}</td>
                    <td className="px-3 text-body text-success">{row.status}</td>
                    <td className="px-3 text-body text-text-secondary">{row.durationLabel}</td>
                    <td className="px-3 text-metadata text-text-muted">{row.correlationId}</td>
                    <td className="px-3 text-body text-text-secondary">{row.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-border bg-surface p-4">
        <p className="text-panel-title text-text-primary">Architecture boundary</p>
        <p className="mt-2 text-body text-text-secondary">
          Accela demo adapter → InspectIQ operational services → Supervisor-approved updates
        </p>
        <p className="mt-2 text-metadata text-text-muted">
          In production, adapter contracts can be implemented against approved Accela REST APIs and agency integration controls.
        </p>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-metadata text-text-muted">{label}</p>
      <p className="text-body-strong text-text-primary">{value}</p>
    </div>
  );
}
