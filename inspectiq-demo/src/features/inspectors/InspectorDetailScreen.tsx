"use client";

import { useMemo, useState } from "react";
import { notFound, useRouter } from "next/navigation";
import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import { StatusBadge, type StatusTone } from "@/components/StatusBadge";
import { FullCountyMap } from "@/features/map/FullCountyMap";
import { RemoveInspectorDialog } from "@/features/inspectors/RemoveInspectorDialog";
import { DISTRICT_LABELS } from "@/types";
import type { InspectorStatus, MapMarker } from "@/types";
import { useScenarioStore } from "@/data/scenario-state";
import { getInspectorDetail } from "@/features/inspectors/selectors";

const STATUS_TONE: Record<InspectorStatus, StatusTone> = {
  Available: "success",
  OnRoute: "info",
  Inspecting: "info",
  Break: "warning",
  Absent: "danger",
  OffDuty: "neutral",
};

interface InspectorDetailScreenProps {
  inspectorId: string;
}

export function InspectorDetailScreen({ inspectorId }: InspectorDetailScreenProps) {
  const router = useRouter();
  const stage = useScenarioStore((state) => state.stage);
  const inspections = useScenarioStore((state) => state.inspections);
  const inspectors = useScenarioStore((state) => state.inspectors);
  const removeInspector = useScenarioStore((state) => state.removeInspector);
  const [menuOpen, setMenuOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const detail = useMemo(
    () => getInspectorDetail(inspectorId, stage, inspections, inspectors),
    [inspectorId, stage, inspections, inspectors],
  );

  if (!detail) {
    notFound();
  }

  const { inspector, effectiveStatus, kpis, timeline, routeStops, routeFooterLabel, qualifications, availability } =
    detail;

  const markers: MapMarker[] = routeStops.map((stop) => ({
    id: stop.inspectionId,
    district: stop.district,
    kind: "inspection",
    relX: stop.relX,
    relY: stop.relY,
    colorToken: stop.isNext ? "primary" : "border-strong",
    shape: "circle",
    label: `Stop ${stop.sequence} · ${stop.permitNumber}`,
  }));

  return (
    <div className="mx-auto min-[1600px]:max-w-[1760px]">
      <header className="flex h-16 items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-neutral-bg text-[15px] font-[650] text-text-secondary">
            {inspector.avatar}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-page-title text-text-primary">{inspector.name}</h1>
              <StatusBadge label={effectiveStatus} tone={STATUS_TONE[effectiveStatus]} />
            </div>
            <p className="text-body text-text-secondary">
              {inspector.title} · {DISTRICT_LABELS[inspector.homeDistrict]}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/map"
            className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
          >
            View on live map
          </Link>
          <div className="relative">
            <button
              type="button"
              aria-label="More actions"
              onClick={() => setMenuOpen((v) => !v)}
              className="flex h-9 w-9 items-center justify-center rounded-md border border-border-strong text-text-secondary hover:bg-surface-subtle"
            >
              <MoreHorizontal size={16} strokeWidth={1.75} />
            </button>
            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-10 z-10 w-44 rounded-md border border-border bg-surface py-1 shadow-[var(--shadow-overlay)]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setRemoveOpen(true);
                  }}
                  className="block w-full px-3 py-1.5 text-left text-[13px] text-danger hover:bg-surface-subtle"
                >
                  Remove inspector
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Kpi label="Inspections" value={kpis.inspectionsCount} />
        <Kpi label="Inspection work" value={kpis.workLabel} />
        <Kpi label="Travel" value={kpis.travelLabel} />
        <Kpi label="Utilization" value={`${kpis.utilization}%`} />
        <Kpi label="Route efficiency" value={`${kpis.routeEfficiency}/100`} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[58%_42%]">
        <div className="rounded-lg border border-border bg-surface">
          <div className="border-b border-border px-4 py-3">
            <p className="text-panel-title text-text-primary">Daily timeline</p>
          </div>
          {timeline.length === 0 ? (
            <p className="px-4 py-6 text-body text-text-secondary">
              No inspections are assigned today.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {timeline.map((row) => (
                <li
                  key={row.id}
                  className={`flex items-start gap-3 px-4 py-3 ${
                    row.isReassigned ? "border-l-[3px] border-primary bg-info-bg/40" : ""
                  }`}
                >
                  <span className="w-16 shrink-0 text-body-strong text-text-primary">{row.time}</span>
                  <div className="min-w-0 flex-1">
                    {row.travelMinutesBefore !== null && (
                      <p className="text-metadata text-text-muted">
                        {row.travelMinutesBefore} min travel
                      </p>
                    )}
                    <p className="text-body-strong text-text-primary">
                      {row.inspectionTypeName} · {row.permitNumber}
                    </p>
                    <p className="text-body text-text-secondary">{row.address}</p>
                    <p className="text-metadata text-text-muted">{row.windowLabel}</p>
                    {row.isReassigned && (
                      <p className="mt-1 text-metadata font-[650] text-primary">
                        Added by recovery RP-0918-001
                      </p>
                    )}
                  </div>
                  <StatusBadge
                    label={row.status}
                    tone={
                      row.status === "Completed"
                        ? "success"
                        : row.status === "AtRisk" || row.status === "Delayed"
                          ? "warning"
                          : row.status === "Unassigned"
                            ? "danger"
                            : "neutral"
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-col rounded-lg border border-border bg-surface">
          <div className="border-b border-border px-4 py-3">
            <p className="text-panel-title text-text-primary">Route map</p>
          </div>
          <div className="min-h-[240px] flex-1">
            <FullCountyMap
              markers={markers}
              inspections={inspections}
              stage={stage}
              showLegend={false}
              showZoomControls={false}
              showNorthIndicator={false}
            />
          </div>
          <div className="border-t border-border px-4 py-2.5 text-metadata text-text-muted">
            {routeFooterLabel}
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-panel-title text-text-primary">Qualifications</p>
          <div className="mt-3">
            <p className="text-label text-text-secondary">Skills</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {qualifications.skills.map((skill) => (
                <span
                  key={skill}
                  className="inline-flex h-6 items-center rounded-full bg-neutral-bg px-2.5 text-[12px] font-[650] text-text-secondary"
                >
                  {skill}
                </span>
              ))}
            </div>
          </div>
          <div className="mt-3">
            <p className="text-label text-text-secondary">Certifications</p>
            {qualifications.certifications.length === 0 ? (
              <p className="mt-1 text-body text-text-secondary">None on file.</p>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {qualifications.certifications.map((cert) => (
                  <span
                    key={cert}
                    className="inline-flex h-6 items-center rounded-full bg-info-bg px-2.5 text-[12px] font-[650] text-info-text"
                  >
                    {cert}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="mt-3">
            <p className="text-label text-text-secondary">Allowed cities</p>
            <p className="mt-1 text-body text-text-secondary">
              {qualifications.allowedDistricts.map((d) => DISTRICT_LABELS[d]).join(", ")}
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-panel-title text-text-primary">Availability</p>
          <dl className="mt-3 grid grid-cols-2 gap-y-2 text-body">
            <dt className="text-text-secondary">Workday</dt>
            <dd className="text-text-primary">
              {availability.workStart} – {availability.workEnd}
            </dd>
            <dt className="text-text-secondary">Break</dt>
            <dd className="text-text-primary">{availability.breakMinutes} min</dd>
            <dt className="text-text-secondary">Maximum daily minutes</dt>
            <dd className="text-text-primary">{availability.maxDailyMinutes} min</dd>
            <dt className="text-text-secondary">Assigned minutes</dt>
            <dd className="text-text-primary">{availability.assignedMinutes} min</dd>
            <dt className="text-text-secondary">Remaining flexible capacity</dt>
            <dd className="text-text-primary">{availability.remainingLabel}</dd>
          </dl>
        </div>
      </div>

      <RemoveInspectorDialog
        open={removeOpen}
        inspectorName={inspector.name}
        affectedCount={kpis.inspectionsCount}
        error={removeError}
        onClose={() => setRemoveOpen(false)}
        onConfirm={async () => {
          setRemoveError(null);
          try {
            await removeInspector(inspector.id);
            router.push("/inspectors");
          } catch (err) {
            setRemoveError(err instanceof Error ? err.message : "Failed to remove the inspector from the database.");
          }
        }}
      />
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="h-[88px] rounded-lg border border-border bg-surface px-4 shadow-[var(--shadow-card)]">
      <div className="flex h-full flex-col justify-center">
        <span className="text-label text-text-secondary">{label}</span>
        <span className="text-page-title mt-1 text-text-primary">{value}</span>
      </div>
    </div>
  );
}
