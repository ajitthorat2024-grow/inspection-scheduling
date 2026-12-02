"use client";

import { useMemo, useState } from "react";
import { UtilizationBar } from "@/components/UtilizationBar";
import type { InspectorRailRow, RailSortGroup } from "@/features/operations/selectors";

const GROUP_ORDER: RailSortGroup[] = ["Needs attention", "Active", "Available", "Off duty"];

const STATUS_RING: Record<string, string> = {
  Available: "border-success",
  OnRoute: "border-primary",
  Inspecting: "border-primary",
  Break: "border-warning",
  Absent: "border-danger",
  OffDuty: "border-border-strong",
};

interface InspectorRailProps {
  rows: InspectorRailRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function InspectorRail({ rows, selectedId, onSelect }: InspectorRailProps) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? rows.filter((row) => row.name.toLowerCase().includes(q)) : rows;
  }, [rows, query]);

  const activeCount = rows.filter((r) => r.sortGroup !== "Off duty").length;

  const groups = GROUP_ORDER.map((group) => ({
    group,
    rows: filtered.filter((row) => row.sortGroup === group),
  })).filter((g) => g.rows.length > 0);

  return (
    <div className="flex h-full w-[300px] shrink-0 flex-col border-r border-border bg-surface">
      <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-border px-4">
        <span className="text-panel-title text-text-primary">Inspectors</span>
        <span className="text-label text-text-secondary">{activeCount} active</span>
      </div>

      <div className="px-3 py-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search inspector"
          aria-label="Search inspector"
          className="h-9 w-full rounded-md border border-border-strong px-3 text-[13px] text-text-primary placeholder:text-text-muted"
        />
      </div>

      <div className="flex-1 overflow-y-auto">
        {groups.map(({ group, rows: groupRows }) => (
          <div key={group}>
            <div className="px-4 py-1.5 text-table-header uppercase text-text-muted">
              {group}
            </div>
            {groupRows.map((row) => {
              const selected = row.id === selectedId;
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => onSelect(row.id)}
                  className={`flex h-[68px] w-full items-center gap-3 border-l-[3px] px-4 text-left transition-colors ${
                    selected
                      ? "border-l-primary bg-surface-selected"
                      : "border-l-transparent hover:bg-surface-subtle"
                  }`}
                >
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 bg-surface-selected text-[11px] font-[650] text-primary ${STATUS_RING[row.status] ?? "border-border-strong"}`}
                  >
                    {row.avatar}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-body-strong truncate text-text-primary">{row.name}</p>
                    <p className="text-metadata truncate text-text-muted">
                      {row.status} · {row.nextActivity}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-metadata text-text-secondary">
                      {row.assignedCount}
                    </span>
                    <UtilizationBar utilization={row.utilization} widthPx={40} />
                  </div>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
