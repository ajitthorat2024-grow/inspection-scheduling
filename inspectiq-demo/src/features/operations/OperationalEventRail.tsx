"use client";

import { useMemo, useState } from "react";
import type { EventLogEntry } from "@/features/operations/selectors";

const SEVERITY_DOT: Record<EventLogEntry["severity"], string> = {
  critical: "bg-danger",
  warning: "bg-warning",
  info: "bg-border-strong",
};

interface OperationalEventRailProps {
  events: EventLogEntry[];
  selectedInspectorId: string | null;
  onSelectInspector: (id: string) => void;
  onClearInspectorFilter: () => void;
}

export function OperationalEventRail({
  events,
  selectedInspectorId,
  onSelectInspector,
  onClearInspectorFilter,
}: OperationalEventRailProps) {
  const [showActionRequiredOnly, setShowActionRequiredOnly] = useState(false);

  const visible = useMemo(() => {
    let list = events;
    if (showActionRequiredOnly) list = list.filter((e) => e.actionRequired);
    if (selectedInspectorId) list = list.filter((e) => e.relatedInspectorId === selectedInspectorId);
    return list;
  }, [events, showActionRequiredOnly, selectedInspectorId]);

  return (
    <div className="flex h-full w-[336px] shrink-0 flex-col border-l border-border bg-surface">
      <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-border px-4">
        <span className="text-panel-title text-text-primary">Operational events</span>
        <div className="flex overflow-hidden rounded-md border border-border-strong text-[12px]">
          <button
            type="button"
            onClick={() => setShowActionRequiredOnly(false)}
            className={`px-2 py-1 ${!showActionRequiredOnly ? "bg-surface-selected text-primary" : "text-text-secondary"}`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setShowActionRequiredOnly(true)}
            className={`px-2 py-1 ${showActionRequiredOnly ? "bg-surface-selected text-primary" : "text-text-secondary"}`}
          >
            Action required
          </button>
        </div>
      </div>

      {selectedInspectorId && (
        <div className="flex items-center justify-between border-b border-border bg-surface-subtle px-4 py-2">
          <span className="text-metadata text-text-secondary">Filtered to selected inspector</span>
          <button
            type="button"
            onClick={onClearInspectorFilter}
            className="text-metadata text-primary hover:underline"
          >
            Clear inspector filter
          </button>
        </div>
      )}

      <ul className="flex-1 overflow-y-auto border-l border-border pl-4 pr-4 py-3">
        {visible.map((event) => (
          <li key={event.id} className="relative flex gap-3 pb-4 last:pb-0">
            <span
              className={`absolute -left-[21px] top-1.5 h-2 w-2 rounded-full ring-2 ring-surface ${SEVERITY_DOT[event.severity]}`}
            />
            <div className="min-w-0">
              <p className="text-metadata text-text-muted">{event.time}</p>
              {event.relatedInspectorId ? (
                <button
                  type="button"
                  onClick={() => onSelectInspector(event.relatedInspectorId!)}
                  className="text-body text-left text-text-primary hover:text-primary hover:underline"
                >
                  {event.text}
                </button>
              ) : (
                <p className="text-body text-text-primary">{event.text}</p>
              )}
            </div>
          </li>
        ))}
        {visible.length === 0 && (
          <li className="text-body text-text-secondary">No matching events.</li>
        )}
      </ul>
    </div>
  );
}
