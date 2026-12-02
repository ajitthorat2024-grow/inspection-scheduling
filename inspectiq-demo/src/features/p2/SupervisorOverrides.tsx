import { ShieldAlert, UserCog } from "lucide-react";
import {
  SUPERVISOR_EXCEPTION_LABEL,
  SUPERVISOR_OVERRIDE_LABEL,
  describeIntervention,
  type InterventionItem,
} from "@/features/p2/interventions";

/**
 * The supervisor's recorded actions on a proposal, shown apart from the
 * agent's decisions: each with the agent's original result, and supervisor
 * exceptions marked distinctly. Display only.
 */
export function SupervisorOverrides({ items, approved }: { items: InterventionItem[]; approved: boolean }) {
  const acted = items.filter((i) => i.lastAction);
  if (acted.length === 0) return null;
  return (
    <section aria-label="Supervisor overrides" className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
      <h2 className="flex items-center gap-2 text-section-title text-text-primary">
        <UserCog size={17} /> Supervisor actions on this proposal
      </h2>
      <p className="mt-0.5 text-metadata text-text-muted">
        Human overrides recorded beside the agent&apos;s proposal — {approved ? "approved with the proposal" : "pending until the proposal is approved"}. Not sent to Accela.
      </p>
      <ul className="mt-3 flex flex-col gap-2">
        {acted.map((i) => {
          const x = i.lastAction!;
          return (
            <li
              key={i.inspectionNo}
              data-exception={x.exception || undefined}
              className={`rounded-md px-3 py-2 text-table-cell ${x.exception ? "border border-danger/50 bg-danger-bg" : "border border-warning/40 bg-warning-bg"}`}
            >
              <p className={`flex flex-wrap items-center gap-2 font-semibold ${x.exception ? "text-danger" : "text-text-primary"}`}>
                {x.exception ? <ShieldAlert size={14} /> : <UserCog size={14} />}
                {x.exception ? SUPERVISOR_EXCEPTION_LABEL : SUPERVISOR_OVERRIDE_LABEL} · <span className="font-mono">{i.inspectionNo}</span> · {describeIntervention(x)}
              </p>
              <p className="text-text-secondary">
                {x.supervisor}: {x.reason}
                {x.exceptionReason ? ` · Exception reason: ${x.exceptionReason}` : ""}
              </p>
              <p className="text-metadata text-text-muted">
                Agent&apos;s original result (kept): {x.originalDecision ? `${x.originalDecision.result}${x.originalDecision.proposedInspectorId ? ` · ${x.originalDecision.proposedInspectorId} ${x.originalDecision.proposedDate ?? ""} ${x.originalDecision.startTime ?? ""}–${x.originalDecision.endTime ?? ""}` : ""} (${x.originalDecision.reasonCode})` : "—"}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
