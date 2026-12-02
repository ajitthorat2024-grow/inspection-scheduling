"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Tabs, type TabItem } from "@/components/Tabs";
import { Drawer } from "@/components/Drawer";
import { StatusBadge, type StatusTone } from "@/components/StatusBadge";
import { useScenarioStore } from "@/data/scenario-state";
import { DISTRICT_LABELS } from "@/types";
import type { AuditEvent } from "@/types";
import { ExceptionsExplainer } from "@/features/exceptions/ExceptionsExplainer";
import {
  getExceptionCounts,
  getExceptionEventHistory,
  getExceptionRows,
  type ExceptionRow,
  type ExceptionSeverity,
  type ExceptionTab,
} from "@/features/exceptions/selectors";

const SEVERITY_TONE: Record<ExceptionSeverity, StatusTone> = {
  Critical: "danger",
  High: "danger",
  Medium: "warning",
  Low: "neutral",
};

export function ExceptionCenterScreen() {
  const stage = useScenarioStore((state) => state.stage);
  const inspections = useScenarioStore((state) => state.inspections);
  const auditEvents = useScenarioStore((state) => state.auditEvents);

  const [activeTab, setActiveTab] = useState<ExceptionTab>("action-required");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const rows = useMemo(() => getExceptionRows(stage, inspections), [stage, inspections]);
  const counts = useMemo(() => getExceptionCounts(rows), [rows]);
  const visibleRows = rows.filter((r) => r.tab === activeTab);
  const selected = rows.find((r) => r.id === selectedId) ?? null;

  const tabs: TabItem[] = [
    { id: "action-required", label: `Action required (${counts.actionRequired})` },
    { id: "monitoring", label: `Monitoring (${counts.monitoring})` },
    { id: "resolved-today", label: `Resolved today (${counts.resolvedToday})` },
  ];

  return (
    <div className="mx-auto min-[1600px]:max-w-[1760px]">
      <header className="flex h-16 items-center justify-between">
        <div>
          <h1 className="text-page-title text-text-primary">Exceptions</h1>
          <p className="text-body text-text-secondary">
            Operational conditions requiring review, action, or monitoring.
          </p>
        </div>
        <p className="text-metadata text-text-muted">
          {counts.actionRequired} action required · {counts.monitoring} monitoring
        </p>
      </header>

      <div className="mt-4">
        <Tabs tabs={tabs} activeId={activeTab} onChange={(id) => setActiveTab(id as ExceptionTab)} />
      </div>

      <div className="mt-3 overflow-x-auto rounded-lg border border-border bg-surface">
        {visibleRows.length === 0 ? (
          <div className="flex flex-col items-center gap-1 px-6 py-10 text-center">
            <p className="text-body-strong text-text-primary">Nothing here right now.</p>
            <p className="text-body text-text-secondary">
              No operational conditions currently fall into this category.
            </p>
          </div>
        ) : (
          <table className="w-full min-w-[1080px] text-left">
            <thead>
              <tr className="h-9 border-b border-border text-metadata text-text-muted">
                <th className="w-[88px] px-3 font-semibold">Severity</th>
                <th className="min-w-[220px] px-3 font-semibold">Exception</th>
                <th className="w-[110px] px-3 text-right font-semibold">Affected</th>
                <th className="w-[96px] px-3 font-semibold">City</th>
                <th className="min-w-[220px] px-3 font-semibold">Recommended action</th>
                <th className="w-[140px] px-3 font-semibold">Owner</th>
                <th className="w-[96px] px-3 font-semibold">Detected</th>
                <th className="w-[112px] px-3 font-semibold">Status</th>
                <th className="w-[120px] px-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr
                  key={row.id}
                  className="h-14 cursor-pointer border-b border-border last:border-b-0 hover:bg-surface-subtle"
                  onClick={() => setSelectedId(row.id)}
                >
                  <td className="px-3">
                    <StatusBadge label={row.severity} tone={SEVERITY_TONE[row.severity]} />
                  </td>
                  <td className="px-3">
                    <p className="text-body-strong text-text-primary">{row.title}</p>
                    <p className="truncate text-metadata text-text-muted">{row.description}</p>
                  </td>
                  <td className="px-3 text-right text-body text-text-secondary">{row.affectedCount}</td>
                  <td className="px-3 text-body text-text-secondary">
                    {row.district ? DISTRICT_LABELS[row.district] : "Multiple"}
                  </td>
                  <td className="px-3 text-body text-text-secondary">{row.recommendedAction}</td>
                  <td className="px-3 text-body text-text-secondary">{row.owner}</td>
                  <td className="px-3 text-body text-text-secondary">{row.detectedAt}</td>
                  <td className="px-3">
                    <StatusBadge label={row.status} tone={row.status === "Resolved" ? "success" : "neutral"} />
                  </td>
                  <td className="px-3" onClick={(e) => e.stopPropagation()}>
                    <Link
                      href={row.actionHref}
                      className="text-[13px] font-semibold text-primary hover:underline"
                    >
                      {row.actionLabel}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <ExceptionsExplainer rows={rows} />

      <Drawer open={Boolean(selected)} onClose={() => setSelectedId(null)} title={selected?.title ?? ""} width={520}>
        {selected && (
          <ExceptionDetail row={selected} auditEvents={auditEvents} />
        )}
      </Drawer>
    </div>
  );
}

function ExceptionDetail({ row, auditEvents }: { row: ExceptionRow; auditEvents: AuditEvent[] }) {
  const history = getExceptionEventHistory(row, auditEvents);

  return (
    <div className="flex flex-col gap-4">
      <Section title="What happened">
        <p className="text-body text-text-secondary">{row.description}</p>
      </Section>
      <Section title="Operational impact">
        <p className="text-body text-text-secondary">
          {row.affectedCount} record{row.affectedCount === 1 ? "" : "s"} affected
          {row.district ? ` in ${DISTRICT_LABELS[row.district]}` : ""}.
        </p>
      </Section>
      <Section title="Recommended action">
        <p className="text-body text-text-secondary">{row.recommendedAction}</p>
      </Section>
      <Section title="Affected records">
        {row.relatedInspectionIds.length === 0 ? (
          <p className="text-body text-text-secondary">No individual inspection records are tied to this item.</p>
        ) : (
          <ul className="list-inside list-disc text-body text-text-secondary">
            {row.relatedInspectionIds.map((id) => (
              <li key={id}>{id}</li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Owner and status">
        <p className="text-body text-text-secondary">
          {row.owner} · {row.status}
        </p>
      </Section>
      <Section title="Event history">
        {history.length === 0 ? (
          <p className="text-body text-text-secondary">Detected at {row.detectedAt}.</p>
        ) : (
          <ul className="space-y-1.5">
            {history.map((event) => (
              <li key={event.id} className="text-body text-text-secondary">
                <span className="text-metadata text-text-muted">
                  {new Date(event.timestamp).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                </span>{" "}
                — {event.actor}: {event.action}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Link
        href={row.actionHref}
        className="mt-2 flex h-9 items-center justify-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover"
      >
        {row.actionLabel}
      </Link>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-label text-text-secondary">{title}</p>
      <div className="mt-1">{children}</div>
    </div>
  );
}
