"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import { StatusBadge, type StatusTone } from "@/components/StatusBadge";
import { UtilizationBar } from "@/components/UtilizationBar";
import { DISTRICT_LABELS } from "@/types";
import type { DistrictId, InspectorStatus, Skill } from "@/types";
import { useScenarioStore } from "@/data/scenario-state";
import { AddInspectorDialog } from "@/features/inspectors/AddInspectorDialog";
import { RemoveInspectorDialog } from "@/features/inspectors/RemoveInspectorDialog";
import {
  DEFAULT_INSPECTOR_FILTERS,
  filterInspectorRows,
  getInspectorDirectoryRows,
  type InspectorFilters,
} from "@/features/inspectors/selectors";

const STATUS_TONE: Record<InspectorStatus, StatusTone> = {
  Available: "success",
  OnRoute: "info",
  Inspecting: "info",
  Break: "warning",
  Absent: "danger",
  OffDuty: "neutral",
};

const ALL_DISTRICTS: DistrictId[] = ["huntersville", "charlotte", "matthews", "pineville", "steelecreek"];
const ALL_STATUSES: InspectorStatus[] = [
  "Available",
  "OnRoute",
  "Inspecting",
  "Break",
  "Absent",
  "OffDuty",
];

export function InspectorDirectoryScreen() {
  const stage = useScenarioStore((state) => state.stage);
  const inspections = useScenarioStore((state) => state.inspections);
  const inspectors = useScenarioStore((state) => state.inspectors);
  const addInspector = useScenarioStore((state) => state.addInspector);
  const removeInspector = useScenarioStore((state) => state.removeInspector);
  const [filters, setFilters] = useState<InspectorFilters>(DEFAULT_INSPECTOR_FILTERS);
  const [addOpen, setAddOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<{ id: string; name: string; assignedCount: number } | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const ALL_SKILLS = useMemo(
    () => Array.from(new Set(inspectors.flatMap((inspector) => inspector.skills))).sort() as Skill[],
    [inspectors],
  );

  const rows = useMemo(
    () => getInspectorDirectoryRows(stage, inspections, inspectors),
    [stage, inspections, inspectors],
  );
  const visibleRows = useMemo(() => filterInspectorRows(rows, filters), [rows, filters]);

  const filtersActive =
    JSON.stringify(filters) !== JSON.stringify(DEFAULT_INSPECTOR_FILTERS);

  function handleRemoveRequest(id: string, name: string) {
    const assignedCount = inspections.filter((i) => i.assignedInspector === id).length;
    setRemoveError(null);
    setRemoveTarget({ id, name, assignedCount });
  }

  async function handleConfirmRemove() {
    if (!removeTarget) return;
    setRemoveError(null);
    try {
      await removeInspector(removeTarget.id);
      setRemoveTarget(null);
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : "Failed to remove the inspector from the database.");
    }
  }

  return (
    <div className="mx-auto min-[1600px]:max-w-[1760px]">
      <header className="flex h-16 items-center justify-between">
        <div>
          <h1 className="text-page-title text-text-primary">Inspectors</h1>
          <p className="text-body text-text-secondary">
            Availability, skills, certifications, and today&apos;s assigned capacity.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-metadata text-text-muted">{inspectors.length} inspectors</p>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="flex h-9 items-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover"
          >
            Add inspector
          </button>
        </div>
      </header>

      <div className="flex h-[52px] flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-3">
        <input
          type="text"
          placeholder="Search inspectors"
          value={filters.search}
          onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
          className="h-8 w-48 rounded-md border border-border-strong px-2.5 text-[13px] text-text-primary outline-none focus:border-primary"
        />
        <FilterSelect
          value={filters.district}
          onChange={(value) => setFilters((f) => ({ ...f, district: value as InspectorFilters["district"] }))}
          options={[{ value: "all", label: "All cities" }, ...ALL_DISTRICTS.map((d) => ({ value: d, label: DISTRICT_LABELS[d] }))]}
        />
        <FilterSelect
          value={filters.skill}
          onChange={(value) => setFilters((f) => ({ ...f, skill: value as InspectorFilters["skill"] }))}
          options={[{ value: "all", label: "All skills" }, ...ALL_SKILLS.map((s) => ({ value: s, label: s }))]}
        />
        <FilterSelect
          value={filters.status}
          onChange={(value) => setFilters((f) => ({ ...f, status: value as InspectorFilters["status"] }))}
          options={[{ value: "all", label: "All statuses" }, ...ALL_STATUSES.map((s) => ({ value: s, label: s }))]}
        />
        <FilterSelect
          value={filters.utilizationRisk}
          onChange={(value) => setFilters((f) => ({ ...f, utilizationRisk: value as InspectorFilters["utilizationRisk"] }))}
          options={[
            { value: "all", label: "All utilization" },
            { value: "high", label: "High (≥85%)" },
            { value: "medium", label: "Medium (60–84%)" },
            { value: "low", label: "Low (<60%)" },
          ]}
        />
        {filtersActive && (
          <button
            type="button"
            onClick={() => setFilters(DEFAULT_INSPECTOR_FILTERS)}
            className="ml-auto text-[13px] font-semibold text-primary hover:underline"
          >
            Clear filters
          </button>
        )}
      </div>

      <div className="mt-3 overflow-x-auto rounded-lg border border-border bg-surface">
        {visibleRows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <p className="text-body-strong text-text-primary">No inspections match the current filters.</p>
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_INSPECTOR_FILTERS)}
              className="text-[13px] font-semibold text-primary hover:underline"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <table className="w-full min-w-[1080px] text-left">
            <thead>
              <tr className="h-9 border-b border-border text-metadata text-text-muted">
                <th className="w-[220px] px-3 font-semibold">Inspector</th>
                <th className="w-[104px] px-3 font-semibold">Status</th>
                <th className="w-[112px] px-3 font-semibold">Home city</th>
                <th className="min-w-[220px] px-3 font-semibold">Skills</th>
                <th className="w-[92px] px-3 text-right font-semibold">Inspections</th>
                <th className="w-[88px] px-3 text-right font-semibold">Work</th>
                <th className="w-[80px] px-3 text-right font-semibold">Travel</th>
                <th className="w-[150px] px-3 font-semibold">Utilization</th>
                <th className="w-[150px] px-3 font-semibold">Next activity</th>
                <th className="w-[56px] px-3" />
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <InspectorRow key={row.id} row={row} onRemove={() => handleRemoveRequest(row.id, row.name)} />
              ))}
            </tbody>
          </table>
        )}
      </div>

      <AddInspectorDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdd={async (inspector) => {
          await addInspector(inspector);
          setAddOpen(false);
        }}
        existingIds={new Set(inspectors.map((i) => i.id))}
      />

      <RemoveInspectorDialog
        open={Boolean(removeTarget)}
        inspectorName={removeTarget?.name ?? ""}
        affectedCount={removeTarget?.assignedCount ?? 0}
        error={removeError}
        onClose={() => setRemoveTarget(null)}
        onConfirm={handleConfirmRemove}
      />
    </div>
  );
}

function InspectorRow({
  row,
  onRemove,
}: {
  row: ReturnType<typeof getInspectorDirectoryRows>[number];
  onRemove: () => void;
}) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const visibleSkills = row.skills.slice(0, 3);
  const extraSkillCount = row.skills.length - visibleSkills.length;

  return (
    <tr
      className="h-14 cursor-pointer border-b border-border last:border-b-0 hover:bg-surface-subtle"
      onClick={() => router.push(`/inspectors/${row.id}`)}
    >
      <td className="px-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-bg text-[11px] font-[650] text-text-secondary">
            {row.avatar}
          </div>
          <div className="min-w-0">
            <p className="truncate text-body-strong text-text-primary">{row.name}</p>
            <p className="truncate text-metadata text-text-muted">{row.title}</p>
          </div>
        </div>
      </td>
      <td className="px-3">
        <StatusBadge label={row.status} tone={STATUS_TONE[row.status]} />
      </td>
      <td className="px-3 text-body text-text-secondary">{DISTRICT_LABELS[row.homeDistrict]}</td>
      <td className="px-3">
        <div className="flex flex-wrap items-center gap-1">
          {visibleSkills.map((skill) => (
            <span
              key={skill}
              className="inline-flex h-5 items-center rounded-full bg-neutral-bg px-2 text-[11px] font-[650] text-text-secondary"
            >
              {skill}
            </span>
          ))}
          {extraSkillCount > 0 && (
            <span className="text-metadata text-text-muted">+{extraSkillCount}</span>
          )}
        </div>
      </td>
      <td className="px-3 text-right text-body text-text-secondary">{row.inspectionsCount}</td>
      <td className="px-3 text-right text-body text-text-secondary">{row.workMinutes}m</td>
      <td className="px-3 text-right text-body text-text-secondary">{row.travelMinutes}m</td>
      <td className="px-3">
        {row.status === "Absent" ? (
          <span className="text-body-strong text-danger">Unavailable</span>
        ) : (
          <div className="flex items-center gap-2">
            <UtilizationBar utilization={row.utilization} />
            <span className="text-metadata text-text-muted">{row.utilization}%</span>
          </div>
        )}
      </td>
      <td className="px-3 text-body text-text-secondary">{row.nextActivity}</td>
      <td className="relative px-3" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label={`Actions for ${row.name}`}
          className="flex h-7 w-7 items-center justify-center rounded-md text-text-secondary hover:bg-surface-subtle"
        >
          <MoreHorizontal size={16} strokeWidth={1.75} />
        </button>
        {menuOpen && (
          <div
            role="menu"
            className="absolute right-3 top-8 z-10 w-44 rounded-md border border-border bg-surface py-1 shadow-[var(--shadow-overlay)]"
          >
            <Link
              href={`/inspectors/${row.id}`}
              role="menuitem"
              className="block px-3 py-1.5 text-[13px] text-text-primary hover:bg-surface-subtle"
              onClick={() => setMenuOpen(false)}
            >
              View inspector detail
            </Link>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onRemove();
              }}
              className="block w-full px-3 py-1.5 text-left text-[13px] text-danger hover:bg-surface-subtle"
            >
              Remove inspector
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}

function FilterSelect({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-8 rounded-md border border-border-strong bg-surface px-2 text-[13px] text-text-primary outline-none focus:border-primary"
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
