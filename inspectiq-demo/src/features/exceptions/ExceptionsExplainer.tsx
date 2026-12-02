"use client";

import { AlertOctagon, AlertTriangle, Info, ShieldAlert, BookOpen } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { StatusBadge, type StatusTone } from "@/components/StatusBadge";
import type { ExceptionRow, ExceptionSeverity } from "@/features/exceptions/selectors";

const SEVERITY_LEGEND: {
  severity: ExceptionSeverity;
  icon: typeof AlertOctagon;
  color: string;
  meaning: string;
}[] = [
  {
    severity: "Critical",
    icon: AlertOctagon,
    color: "var(--danger)",
    meaning: "Work is at genuine risk of not happening today — needs a decision now.",
  },
  {
    severity: "High",
    icon: ShieldAlert,
    color: "var(--danger)",
    meaning: "No inspector is assigned yet; the supervisor must act before the window closes.",
  },
  {
    severity: "Medium",
    icon: AlertTriangle,
    color: "var(--warning)",
    meaning: "Still on track, but worth reviewing — a schedule slip could turn this critical.",
  },
  {
    severity: "Low",
    icon: Info,
    color: "var(--text-muted)",
    meaning: "Informational — no action needed, kept here for visibility.",
  },
];

/** The eight exception types the spec defines. Not all of them have a seeded
 *  trigger in this demo's data — shown honestly rather than faked; see
 *  features/exceptions/selectors.ts and README "Milestone 8". */
interface CatalogEntry {
  title: string;
  description: string;
}

const CATALOG: CatalogEntry[] = [
  { title: "Inspector unavailable", description: "An inspector calls out sick or goes on leave; every inspection already assigned to them needs a home." },
  { title: "Unassigned inspection", description: "A request came in with no inspector who can currently take it — the most common exception in this demo." },
  { title: "Appointments at risk", description: "One or more inspections may miss their promised service window given current travel and workload." },
  { title: "Travel delay", description: "An inspector is running behind their planned route and later stops are slipping." },
  { title: "Capacity exceeded", description: "An inspector's utilization has crossed the safe threshold for the day." },
  { title: "Certification mismatch", description: "A permit requires a license or certification none of the eligible inspectors currently hold." },
  { title: "Applicant unavailable", description: "The applicant can't be reached to confirm or reschedule an inspection window." },
  { title: "Emergency inspection", description: "A same-day emergency request needs to be slotted into an already-committed schedule." },
];

function ExceptionSeverityChart({ rows }: { rows: ExceptionRow[] }) {
  const counts: Record<ExceptionSeverity, number> = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  for (const row of rows) counts[row.severity] += 1;
  const data = SEVERITY_LEGEND.map((entry) => ({
    severity: entry.severity,
    count: counts[entry.severity],
    color: entry.color,
  }));

  return (
    <div className="h-[160px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 0 }}>
          <CartesianGrid stroke="var(--border)" horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "var(--text-muted)" }} axisLine={{ stroke: "var(--border)" }} tickLine={false} />
          <YAxis
            type="category"
            dataKey="severity"
            width={64}
            tick={{ fontSize: 11, fill: "var(--text-secondary)" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            formatter={(value) => [`${value} exception${value === 1 ? "" : "s"}`, ""]}
            contentStyle={{ fontSize: 12, borderColor: "var(--border)" }}
          />
          <Bar dataKey="count" radius={[0, 3, 3, 0]} barSize={16}>
            {data.map((entry) => (
              <Cell key={entry.severity} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ExceptionsExplainer({ rows }: { rows: ExceptionRow[] }) {
  const liveTitles = new Set(rows.map((r) => r.title));
  const modeledTitles = new Set([
    "Inspector unavailable",
    "Unassigned inspection",
    "Appointments at risk",
    "Travel delay",
    "Capacity exceeded",
  ]);

  return (
    <div className="mt-6 rounded-lg border border-dashed border-warning/40 bg-warning-bg/50 p-4">
      <div className="mb-3 flex items-center gap-1.5 text-metadata font-[650] uppercase tracking-wide text-warning">
        <BookOpen size={14} strokeWidth={2} />
        Explainer — not live data, for reference only
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-panel-title text-text-primary">What counts as an exception?</p>
          <p className="mt-1 text-body text-text-secondary">
            InspectIQ continuously checks the live schedule against real assignment, capacity, and
            eligibility rules. Anything that breaks those rules — or is at risk of breaking them —
            becomes an exception here, sorted by how urgently it needs a person to look at it.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {SEVERITY_LEGEND.map((entry) => (
              <div key={entry.severity} className="flex items-start gap-2">
                <entry.icon size={16} strokeWidth={1.75} style={{ color: entry.color }} className="mt-0.5 shrink-0" />
                <div>
                  <p className="text-body-strong text-text-primary">{entry.severity}</p>
                  <p className="text-metadata text-text-muted">{entry.meaning}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-panel-title text-text-primary">Today, by severity</p>
          <ExceptionSeverityChart rows={rows} />
        </div>

        <div className="rounded-lg border border-border bg-surface p-4 lg:col-span-2">
          <p className="text-panel-title text-text-primary">Exception types InspectIQ detects</p>
          <p className="mt-1 text-metadata text-text-muted">
            The full catalog this system is designed to surface. Only some are triggered by today&apos;s
            scenario data — shown as-is rather than faked.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {CATALOG.map((entry) => {
              const isLive = liveTitles.has(entry.title);
              const isModeled = modeledTitles.has(entry.title);
              const tone: StatusTone = isLive ? "danger" : "neutral";
              const label = isLive ? "Active now" : isModeled ? "Not triggered today" : "Not modeled in this demo";
              return (
                <div key={entry.title} className="rounded-md border border-border p-3">
                  <p className="text-body-strong text-text-primary">{entry.title}</p>
                  <p className="mt-1 text-metadata text-text-muted">{entry.description}</p>
                  <div className="mt-2">
                    <StatusBadge label={label} tone={tone} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
