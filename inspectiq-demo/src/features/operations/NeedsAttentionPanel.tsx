import { ChevronRight, CircleCheck, OctagonAlert, TriangleAlert } from "lucide-react";
import type { AttentionAlert } from "@/features/operations/selectors";

interface NeedsAttentionPanelProps {
  alerts: AttentionAlert[];
}

const SEVERITY_STYLES = {
  critical: { bar: "bg-danger", icon: OctagonAlert, iconColor: "text-danger" },
  warning: { bar: "bg-warning", icon: TriangleAlert, iconColor: "text-warning" },
  info: { bar: "bg-primary", icon: TriangleAlert, iconColor: "text-primary" },
} as const;

export function NeedsAttentionPanel({ alerts }: NeedsAttentionPanelProps) {
  return (
    <div className="flex min-h-[300px] flex-col rounded-lg border border-border bg-surface">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <span className="text-panel-title text-text-primary">Needs attention</span>
        {alerts.length > 0 && (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-neutral-bg px-1.5 text-[11px] font-[650] text-text-secondary">
            {alerts.length}
          </span>
        )}
      </div>

      {alerts.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
          <CircleCheck size={20} strokeWidth={1.75} className="text-success" />
          <p className="text-body text-text-secondary">
            No operational exceptions require review.
          </p>
        </div>
      ) : (
        <ul className="flex-1 divide-y divide-border overflow-y-auto">
          {alerts.map((alert) => {
            const style = SEVERITY_STYLES[alert.severity];
            const Icon = style.icon;
            return (
              <li key={alert.id} className="flex min-h-[72px] items-start gap-3 px-4 py-3">
                <span className={`mt-0.5 h-full w-[3px] shrink-0 self-stretch rounded-full ${style.bar}`} />
                <Icon size={16} strokeWidth={1.75} className={`mt-0.5 shrink-0 ${style.iconColor}`} />
                <div className="min-w-0 flex-1">
                  <p className="text-body-strong text-text-primary">{alert.title}</p>
                  <p className="text-body text-text-secondary">{alert.impact}</p>
                  <p className="text-metadata text-text-muted">{alert.detectedAt}</p>
                </div>
                <ChevronRight size={16} strokeWidth={1.75} className="mt-1 shrink-0 text-text-muted" />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
