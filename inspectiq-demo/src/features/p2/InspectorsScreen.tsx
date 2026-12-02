import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { KpiCard } from "@/components/KpiCard";
import { StatusBadge } from "@/components/StatusBadge";
import type { InspectorOverviewRow } from "@/features/p2/inspectors-view";

const MAX_CHIPS = 3;

function Chips({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) return <span className="text-text-muted">{empty}</span>;
  const shown = items.slice(0, MAX_CHIPS);
  return (
    <details className="text-metadata">
      <summary className="flex cursor-pointer flex-wrap gap-1 [&::-webkit-details-marker]:hidden">
        {shown.map((d) => (
          <span key={d} className="rounded-full bg-neutral-bg px-2 py-0.5 text-text-primary">
            {d}
          </span>
        ))}
        {items.length > MAX_CHIPS && <span className="rounded-full px-2 py-0.5 text-primary">+{items.length - MAX_CHIPS} more</span>}
      </summary>
      {items.length > MAX_CHIPS && <p className="mt-1 text-text-secondary">{items.join(", ")}</p>}
    </details>
  );
}

function UtilizationBar({ percent }: { percent: number }) {
  const tone = percent >= 95 ? "bg-danger" : percent >= 75 ? "bg-warning" : "bg-success";
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-neutral-bg">
        <div className={`h-full ${tone}`} style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
      <span className="tabular-nums">{percent}%</span>
    </div>
  );
}

const hours = (m: number) => (m === 0 ? "0h" : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`);

export function InspectorsScreen({
  rows,
  scheduleDate,
  runId,
  query,
}: {
  rows: InspectorOverviewRow[];
  scheduleDate: string | null;
  runId: string | null;
  query: string;
}) {
  const q = query.trim().toLowerCase();
  const visible = rows
    .filter(
      (r) =>
        !q ||
        r.inspectorName.toLowerCase().includes(q) ||
        r.inspectorId.toLowerCase().includes(q) ||
        r.disciplines.some((d) => d.toLowerCase().includes(q)) ||
        r.districts.some((d) => d.toLowerCase() === q),
    )
    .sort((a, b) => b.utilizationPercent - a.utilizationPercent || a.inspectorName.localeCompare(b.inspectorName));
  const booked = rows.filter((r) => r.inspections > 0);
  const avg = booked.length ? Math.round(booked.reduce((n, r) => n + r.utilizationPercent, 0) / booked.length) : 0;
  const absent = rows.filter((r) => r.absentOnScheduleDate);

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-5">
      <h1 className="text-page-title text-text-primary">Inspectors</h1>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Inspectors in source" value={rows.length} />
        <KpiCard label="With inspections today" value={booked.length} />
        <KpiCard label="Average utilization (booked)" value={`${avg}%`} />
        <KpiCard label="Absent today" value={absent.length} />
      </div>

      <form method="get" action="/p2/inspectors" className="flex flex-wrap items-center gap-2">
        {scheduleDate && <input type="hidden" name="date" value={scheduleDate} />}
        {runId && <input type="hidden" name="run" value={runId} />}
        <label htmlFor="inspector-search" className="sr-only">
          Search inspectors
        </label>
        <input
          id="inspector-search"
          name="q"
          defaultValue={query}
          placeholder="Search name, ID, discipline, or district"
          className="h-9 w-80 rounded-md border border-border-strong bg-surface px-2.5 text-[13px] text-text-primary"
        />
        <button type="submit" className="flex h-9 items-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover">
          Search
        </button>
        {q && (
          <Link href={`/p2/inspectors${scheduleDate ? `?date=${scheduleDate}${runId ? `&run=${runId}` : ""}` : ""}`} className="text-table-cell text-primary hover:underline">
            Clear
          </Link>
        )}
        <span className="text-metadata text-text-muted">
          Utilization = inspection + travel minutes on {scheduleDate ?? "the schedule date"} ÷ the 8:00 AM–5:00 PM shift, from the current proposal.
        </span>
      </form>

      <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-[var(--shadow-card)]">
        <table className="w-full text-left">
          <thead className="bg-surface-subtle">
            <tr className="text-table-header text-text-muted">
              <th className="px-3 py-2">Inspector</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Disciplines</th>
              <th className="px-3 py-2">Districts</th>
              <th className="px-3 py-2">Inspections today</th>
              <th className="px-3 py-2">Work · travel</th>
              <th className="px-3 py-2">Day span</th>
              <th className="px-3 py-2">Utilization</th>
              <th className="px-3 py-2">Later days</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visible.map((r) => (
              <tr key={r.inspectorId} className={`align-top text-table-cell text-text-primary ${r.absentOnScheduleDate && r.inspections > 0 ? "bg-danger-bg" : ""}`}>
                <td className="px-3 py-2">
                  <div className="font-semibold">{r.inspectorName}</div>
                  <div className="font-mono text-metadata text-text-muted">{r.inspectorId}</div>
                </td>
                <td className="whitespace-nowrap px-3 py-2">
                  {r.absentOnScheduleDate ? (
                    <span className="inline-flex items-center gap-1">
                      <StatusBadge label="Absent" tone="danger" />
                      {r.inspections > 0 && <AlertTriangle size={14} className="text-danger" aria-label={`${r.inspections} inspections need reassignment`} />}
                    </span>
                  ) : r.absentDates.length > 0 ? (
                    <StatusBadge label={`Absent ${r.absentDates.join(", ")}`} tone="warning" />
                  ) : (
                    <StatusBadge label="Available" tone="success" />
                  )}
                </td>
                <td className="min-w-[220px] px-3 py-2">
                  <Chips items={r.disciplines} empty="No discipline in source" />
                </td>
                <td className="min-w-[160px] px-3 py-2">
                  <Chips items={r.districts} empty="No district rows" />
                  {r.districts.length > 0 && <div className="mt-0.5 text-metadata text-text-muted">{r.districts.length} districts</div>}
                </td>
                <td className="px-3 py-2 tabular-nums">{r.inspections}</td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                  {hours(r.workMinutes)} · {hours(r.travelMinutes)}
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">{r.firstStart ? `${r.firstStart}–${r.lastEnd}` : "—"}</td>
                <td className="px-3 py-2">
                  <UtilizationBar percent={r.utilizationPercent} />
                </td>
                <td className="px-3 py-2 tabular-nums">{r.laterDayBookings || "—"}</td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-text-muted">
                  No inspectors match “{query}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
