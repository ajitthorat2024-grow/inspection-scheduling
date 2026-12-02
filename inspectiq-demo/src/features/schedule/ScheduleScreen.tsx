"use client";

import { useMemo, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { Tabs } from "@/components/Tabs";
import { useToast, ToastViewport } from "@/components/Toast";
import { useScenarioStore } from "@/data/scenario-state";
import { DISTRICT_LABELS } from "@/types";
import type { DistrictId, InspectionStatus, Trade } from "@/types";
import { ScheduleTimelineView } from "@/features/schedule/ScheduleTimelineView";
import { ScheduleListView } from "@/features/schedule/ScheduleListView";
import { TaskDetailDialog } from "@/features/schedule/TaskDetailDialog";
import {
  DEFAULT_SCHEDULE_FILTERS,
  SCHEDULE_TODAY_DATE,
  UNASSIGNED_LANE_ID,
  applyPendingOverrides,
  filterAppointmentsByDate,
  filterScheduleAppointments,
  formatScheduleDateHeading,
  getScheduleAppointments,
  getScheduleDays,
  getScheduleLanes,
  getScheduleListRows,
  validateReassignment,
  type PendingScheduleChange,
  type ReassignmentLevel,
  type ScheduleFilters,
} from "@/features/schedule/selectors";

const ALL_DISTRICTS: DistrictId[] = ["huntersville", "charlotte", "matthews", "pineville", "steelecreek"];
const ALL_TRADES: Trade[] = ["Building", "Electrical", "Plumbing", "Mechanical", "FireLifeSafety"];
const ALL_STATUSES: InspectionStatus[] = [
  "Scheduled",
  "Requested",
  "InProgress",
  "Completed",
  "AtRisk",
  "Delayed",
  "Unassigned",
];

export function ScheduleScreen() {
  const stage = useScenarioStore((state) => state.stage);
  const inspections = useScenarioStore((state) => state.inspections);
  const inspectors = useScenarioStore((state) => state.inspectors);
  const applyManualReassignment = useScenarioStore((state) => state.applyManualReassignment);

  function inspectorName(id: string | null): string {
    if (id === null || id === UNASSIGNED_LANE_ID) return "Unassigned";
    return inspectors.find((i) => i.id === id)?.name ?? id;
  }

  const [view, setView] = useState<"timeline" | "list">("timeline");
  const [selectedDate, setSelectedDate] = useState(() => getScheduleDays()[0].date);
  const [filters, setFilters] = useState<ScheduleFilters>(DEFAULT_SCHEDULE_FILTERS);
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);
  const [pendingChanges, setPendingChanges] = useState<PendingScheduleChange[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [applyingChanges, setApplyingChanges] = useState(false);
  const [selectedInspectionId, setSelectedInspectionId] = useState<string | null>(null);

  const [draggingInspectionId, setDraggingInspectionId] = useState<string | null>(null);
  const [draggingFromLaneId, setDraggingFromLaneId] = useState<string | null>(null);
  const [hoverLaneId, setHoverLaneId] = useState<string | null>(null);
  const [hoverLevel, setHoverLevel] = useState<ReassignmentLevel | null>(null);
  const [softRiskPrompt, setSoftRiskPrompt] = useState<{
    inspectionId: string;
    toLaneId: string;
    reasons: string[];
    addedTravelMinutes: number;
    projectedUtilization: number;
  } | null>(null);

  const { toast, showToast, dismiss } = useToast();

  const effectiveInspections = useMemo(
    () => applyPendingOverrides(inspections, pendingChanges),
    [inspections, pendingChanges],
  );

  const scheduleDays = useMemo(() => getScheduleDays(), []);

  const dayAppointments = useMemo(() => {
    const all = getScheduleAppointments(effectiveInspections);
    return filterAppointmentsByDate(all, selectedDate);
  }, [effectiveInspections, selectedDate]);

  const unassignedCount = useMemo(
    () => dayAppointments.filter((a) => a.inspectorId === null).length,
    [dayAppointments],
  );

  const appointments = useMemo(() => {
    const scoped = onlyUnassigned ? dayAppointments.filter((a) => a.inspectorId === null) : dayAppointments;
    return filterScheduleAppointments(scoped, filters);
  }, [dayAppointments, onlyUnassigned, filters]);

  const lanes = useMemo(() => getScheduleLanes(appointments, inspectors), [appointments, inspectors]);
  const listRows = useMemo(() => getScheduleListRows(appointments), [appointments]);
  const selectedInspection = effectiveInspections.find((i) => i.id === selectedInspectionId) ?? null;

  function handleDragStart(inspectionId: string, fromLaneId: string | null) {
    setDraggingInspectionId(inspectionId);
    setDraggingFromLaneId(fromLaneId);
  }

  function handleDragEnd() {
    setDraggingInspectionId(null);
    setDraggingFromLaneId(null);
    setHoverLaneId(null);
    setHoverLevel(null);
  }

  function handleLaneDragOver(laneId: string) {
    if (!draggingInspectionId || laneId === draggingFromLaneId) {
      setHoverLaneId(laneId);
      setHoverLevel(null);
      return;
    }
    if (laneId === UNASSIGNED_LANE_ID) {
      setHoverLaneId(laneId);
      setHoverLevel("valid");
      return;
    }
    const validation = validateReassignment(draggingInspectionId, laneId, effectiveInspections, stage, inspectors);
    setHoverLaneId(laneId);
    setHoverLevel(validation.level);
  }

  function handleLaneDrop(laneId: string) {
    const inspectionId = draggingInspectionId;
    const fromLaneId = draggingFromLaneId;
    handleDragEnd();

    if (!inspectionId || laneId === fromLaneId) return;

    if (laneId === UNASSIGNED_LANE_ID) {
      setPendingChanges((prev) => [
        ...prev.filter((c) => c.inspectionId !== inspectionId),
        {
          inspectionId,
          fromInspectorId: fromLaneId === UNASSIGNED_LANE_ID ? null : fromLaneId,
          toInspectorId: null,
          addedTravelMinutes: 0,
          projectedUtilization: 0,
        },
      ]);
      showToast("Marked unassigned — review changes to apply.");
      return;
    }

    const validation = validateReassignment(inspectionId, laneId, effectiveInspections, stage, inspectors);

    if (validation.level === "invalid") {
      showToast(validation.reasons[0] ?? "This assignment is not allowed.", "error");
      return;
    }

    if (validation.level === "soft-risk") {
      setSoftRiskPrompt({
        inspectionId,
        toLaneId: laneId,
        reasons: validation.reasons,
        addedTravelMinutes: validation.addedTravelMinutes,
        projectedUtilization: validation.projectedUtilization,
      });
      return;
    }

    setPendingChanges((prev) => [
      ...prev.filter((c) => c.inspectionId !== inspectionId),
      {
        inspectionId,
        fromInspectorId: fromLaneId === UNASSIGNED_LANE_ID ? null : fromLaneId,
        toInspectorId: laneId,
        addedTravelMinutes: validation.addedTravelMinutes,
        projectedUtilization: validation.projectedUtilization,
      },
    ]);
  }

  function confirmSoftRisk() {
    if (!softRiskPrompt) return;
    setPendingChanges((prev) => [
      ...prev.filter((c) => c.inspectionId !== softRiskPrompt.inspectionId),
      {
        inspectionId: softRiskPrompt.inspectionId,
        fromInspectorId: null,
        toInspectorId: softRiskPrompt.toLaneId,
        addedTravelMinutes: softRiskPrompt.addedTravelMinutes,
        projectedUtilization: softRiskPrompt.projectedUtilization,
      },
    ]);
    setSoftRiskPrompt(null);
  }

  async function handleApplyChanges() {
    setApplyingChanges(true);
    try {
      const { emailSent } = await applyManualReassignment(
        pendingChanges.map((c) => ({ inspectionId: c.inspectionId, newInspectorId: c.toInspectorId })),
      );
      setPendingChanges([]);
      setReviewOpen(false);
      showToast(
        emailSent
          ? "Schedule updated and synchronized. Notification email sent."
          : "Schedule updated and synchronized.",
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save the schedule changes.", "error");
    } finally {
      setApplyingChanges(false);
    }
  }

  function handleDiscardChanges() {
    setPendingChanges([]);
    setReviewOpen(false);
  }

  return (
    <div className="mx-auto min-[1600px]:max-w-[1760px]">
      <ToastViewport toast={toast} onDismiss={dismiss} />

      <header className="flex h-16 flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-page-title text-text-primary">Schedule</h1>
          <p className="text-body text-text-secondary">{formatScheduleDateHeading(selectedDate)}</p>
        </div>
        <div className="flex items-center gap-2">
          {pendingChanges.length > 0 && (
            <button
              type="button"
              onClick={() => setReviewOpen(true)}
              className="flex h-9 items-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover"
            >
              Review changes ({pendingChanges.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setOnlyUnassigned((v) => !v)}
            className={`flex h-9 items-center rounded-md border px-3.5 text-[13px] font-semibold ${
              onlyUnassigned
                ? "border-primary bg-surface-selected text-primary"
                : "border-border-strong text-text-primary hover:bg-surface-subtle"
            }`}
          >
            {onlyUnassigned ? "Show all" : `Unassigned (${unassignedCount})`}
          </button>
        </div>
      </header>

      <Tabs
        tabs={scheduleDays.map((day) => ({
          id: day.date,
          label: day.isToday ? `${day.label} · Today` : day.label,
        }))}
        activeId={selectedDate}
        onChange={setSelectedDate}
      />

      <div className="mt-3 flex h-[52px] flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-3">
        <div className="flex h-8 items-center rounded-md border border-border-strong p-0.5">
          <button
            type="button"
            onClick={() => setView("timeline")}
            className={`h-7 rounded px-3 text-[13px] font-semibold ${
              view === "timeline" ? "bg-primary text-white" : "text-text-secondary"
            }`}
          >
            Timeline
          </button>
          <button
            type="button"
            onClick={() => setView("list")}
            className={`h-7 rounded px-3 text-[13px] font-semibold ${
              view === "list" ? "bg-primary text-white" : "text-text-secondary"
            }`}
          >
            List
          </button>
        </div>
        <FilterSelect
          value={filters.district}
          onChange={(value) => setFilters((f) => ({ ...f, district: value as ScheduleFilters["district"] }))}
          options={[{ value: "all", label: "All cities" }, ...ALL_DISTRICTS.map((d) => ({ value: d, label: DISTRICT_LABELS[d] }))]}
        />
        <FilterSelect
          value={filters.trade}
          onChange={(value) => setFilters((f) => ({ ...f, trade: value as ScheduleFilters["trade"] }))}
          options={[{ value: "all", label: "All trades" }, ...ALL_TRADES.map((t) => ({ value: t, label: t }))]}
        />
        <FilterSelect
          value={filters.status}
          onChange={(value) => setFilters((f) => ({ ...f, status: value as ScheduleFilters["status"] }))}
          options={[{ value: "all", label: "All statuses" }, ...ALL_STATUSES.map((s) => ({ value: s, label: s }))]}
        />
      </div>

      <div className="mt-3">
        {view === "timeline" ? (
          <ScheduleTimelineView
            lanes={lanes}
            draggingInspectionId={draggingInspectionId}
            hoverLaneId={hoverLaneId}
            hoverLevel={hoverLevel}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onLaneDragOver={handleLaneDragOver}
            onLaneDrop={handleLaneDrop}
            onCardClick={setSelectedInspectionId}
            showCurrentTime={selectedDate === SCHEDULE_TODAY_DATE}
          />
        ) : (
          <ScheduleListView rows={listRows} onRowClick={setSelectedInspectionId} />
        )}
      </div>

      <TaskDetailDialog
        inspection={selectedInspection}
        inspectorName={selectedInspection ? inspectorName(selectedInspection.assignedInspector) : ""}
        onClose={() => setSelectedInspectionId(null)}
      />

      <Dialog
        open={Boolean(softRiskPrompt)}
        onClose={() => setSoftRiskPrompt(null)}
        title="Confirm schedule change?"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSoftRiskPrompt(null)}
              className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmSoftRisk}
              className="flex h-9 items-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover"
            >
              Confirm
            </button>
          </>
        }
      >
        {softRiskPrompt && <p className="text-body text-text-secondary">{softRiskPrompt.reasons[0]}</p>}
      </Dialog>

      <Dialog
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Review schedule changes"
        width={640}
        footer={
          <>
            <button
              type="button"
              onClick={handleDiscardChanges}
              disabled={applyingChanges}
              className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle disabled:opacity-50"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleApplyChanges}
              disabled={applyingChanges}
              className="flex h-9 items-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
            >
              {applyingChanges ? "Applying…" : "Apply changes"}
            </button>
          </>
        }
      >
        <ul className="space-y-2">
          {pendingChanges.map((change) => {
            const appointment = getScheduleAppointments(inspections).find(
              (a) => a.inspectionId === change.inspectionId,
            );
            return (
              <li key={change.inspectionId} className="rounded-md border border-border px-3 py-2">
                <p className="text-body-strong text-text-primary">{appointment?.permitNumber}</p>
                <p className="text-body text-text-secondary">
                  {inspectorName(change.fromInspectorId)} → {inspectorName(change.toInspectorId)}
                </p>
                {change.addedTravelMinutes > 0 && (
                  <p className="text-metadata text-text-muted">
                    +{change.addedTravelMinutes} travel min · {change.projectedUtilization}% utilization
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </Dialog>
    </div>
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
