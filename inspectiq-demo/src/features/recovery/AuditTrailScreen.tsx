"use client";

import { useScenarioStore } from "@/data/scenario-state";

export function AuditTrailScreen() {
  const auditEvents = useScenarioStore((s) => s.auditEvents);

  return (
    <div>
      <h1 className="text-page-title text-text-primary">Audit trail</h1>
      <p className="text-body text-text-secondary">
        Every recommendation and decision recorded during this demo session.
      </p>

      {auditEvents.length === 0 ? (
        <div className="mt-6 rounded-lg border border-border bg-surface-subtle px-6 py-10 text-center">
          <p className="text-body text-text-secondary">
            No audit events recorded yet this session. Trigger a scenario and approve a recovery plan
            to see entries here.
          </p>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left">
            <thead className="bg-surface-subtle">
              <tr className="text-table-header text-text-muted">
                <th className="px-3 py-2">Timestamp</th>
                <th className="px-3 py-2">Actor</th>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Object</th>
                <th className="px-3 py-2">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {auditEvents.map((event) => (
                <tr key={event.id} className="text-table-cell text-text-primary">
                  <td className="px-3 py-2">
                    {new Date(event.timestamp).toLocaleTimeString("en-US", {
                      hour: "numeric",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </td>
                  <td className="px-3 py-2">{event.actor}</td>
                  <td className="px-3 py-2">{event.action}</td>
                  <td className="px-3 py-2">
                    {event.objectType} · {event.objectId}
                  </td>
                  <td className="px-3 py-2 text-text-secondary">{event.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
