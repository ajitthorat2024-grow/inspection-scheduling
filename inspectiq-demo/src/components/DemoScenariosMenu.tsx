"use client";

import { useState } from "react";
import { Dialog } from "@/components/Dialog";
import { useScenarioStore, type ScenarioStage } from "@/data/scenario-state";
import { EmergencyInsertionDrawer } from "@/features/scenarios/EmergencyInsertionDrawer";
import { RunningLateDialog } from "@/features/scenarios/RunningLateDialog";
import { EMERGENCY_INSPECTION_ID } from "@/features/scenarios/selectors";

const STAGE_CHIP_LABEL: Record<ScenarioStage, string> = {
  NORMAL_DAY: "Normal day",
  INSPECTOR_ABSENT: "Inspector absent",
  IMPACT_CALCULATED: "Impact calculated",
  RECOVERY_OPTIONS: "Recovery options",
  PLAN_APPROVED: "Plan approved",
  SCHEDULE_REBALANCED: "Schedule rebalanced",
  ACCELA_SYNCED: "Operations rebalanced",
};

const ABSENCE_IN_PROGRESS: ScenarioStage[] = [
  "INSPECTOR_ABSENT",
  "IMPACT_CALCULATED",
  "RECOVERY_OPTIONS",
  "PLAN_APPROVED",
];

export function DemoScenariosMenu() {
  const stage = useScenarioStore((s) => s.stage);
  const inspections = useScenarioStore((s) => s.inspections);
  const setStage = useScenarioStore((s) => s.setStage);
  const recordAuditEvent = useScenarioStore((s) => s.recordAuditEvent);
  const triggerEmergencyInspection = useScenarioStore((s) => s.triggerEmergencyInspection);
  const reset = useScenarioStore((s) => s.reset);

  const [open, setOpen] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [runningLateOpen, setRunningLateOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const absenceInProgress = ABSENCE_IN_PROGRESS.includes(stage);
  const emergencyAlreadyTriggered = inspections.some((i) => i.id === EMERGENCY_INSPECTION_ID);

  function handleAbsence() {
    setStage("INSPECTOR_ABSENT");
    recordAuditEvent({
      timestamp: "2026-09-18T07:05:02",
      actor: "Inspector availability feed",
      action: "Marked absent",
      objectType: "Inspector",
      objectId: "inspector-michael-rodriguez",
      before: "Available",
      after: "Absent",
      reason: "Reported sick.",
    });
    setOpen(false);
  }

  function handleEmergency() {
    triggerEmergencyInspection();
    setOpen(false);
    setEmergencyOpen(true);
  }

  function handleRunningLate() {
    setOpen(false);
    setRunningLateOpen(true);
  }

  function handleResetConfirm() {
    reset();
    setResetConfirmOpen(false);
    setOpen(false);
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="h-9 rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
      >
        Demo scenarios
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} role="presentation" />
          <div
            role="menu"
            className="absolute right-0 top-11 z-50 rounded-lg border border-border bg-surface py-2 shadow-[var(--shadow-overlay)]"
            style={{ width: 320 }}
          >
            <div className="px-3 pb-2">
              <p className="text-panel-title text-text-primary">Demo scenarios</p>
              <p className="text-metadata text-text-muted">
                Use deterministic events to demonstrate operational recovery.
              </p>
              <span className="mt-2 inline-flex h-5 items-center rounded-full bg-neutral-bg px-2 text-[11px] font-[650] text-text-secondary">
                {STAGE_CHIP_LABEL[stage]}
              </span>
            </div>
            <div className="border-t border-border pt-1">
              <MenuAction
                label="Simulate inspector absence"
                disabled={stage !== "NORMAL_DAY"}
                disabledReason="Already simulated this session — reset to run again."
                onClick={handleAbsence}
              />
              <MenuAction
                label="Add emergency inspection"
                disabled={absenceInProgress || emergencyAlreadyTriggered}
                disabledReason={
                  absenceInProgress
                    ? "Finish the current recovery decision first."
                    : "Already added this session — reset to run again."
                }
                onClick={handleEmergency}
              />
              <MenuAction
                label="Simulate 45-minute delay"
                disabled={absenceInProgress}
                disabledReason="Finish the current recovery decision first."
                onClick={handleRunningLate}
              />
            </div>
            <div className="my-1 border-t border-border" />
            <MenuAction label="Reset demo" onClick={() => setResetConfirmOpen(true)} />
          </div>
        </>
      )}

      <EmergencyInsertionDrawer open={emergencyOpen} onClose={() => setEmergencyOpen(false)} />
      <RunningLateDialog open={runningLateOpen} onClose={() => setRunningLateOpen(false)} />

      <Dialog
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        title="Reset demonstration?"
        footer={
          <>
            <button
              type="button"
              onClick={() => setResetConfirmOpen(false)}
              className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleResetConfirm}
              className="flex h-9 items-center rounded-md bg-danger px-3.5 text-[13px] font-semibold text-white hover:opacity-90"
            >
              Reset demo
            </button>
          </>
        }
      >
        <p className="text-body text-text-secondary">
          This returns all synthetic data, assignments, routes, events, and audit entries to the 6:45 AM normal-day
          state. This only affects in-memory demo state for this session.
        </p>
      </Dialog>
    </div>
  );
}

function MenuAction({
  label,
  disabled,
  disabledReason,
  onClick,
}: {
  label: string;
  disabled?: boolean;
  disabledReason?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      title={disabled ? disabledReason : undefined}
      onClick={onClick}
      className={`flex h-9 w-full items-center px-3 text-left text-[13px] font-semibold ${
        disabled ? "cursor-not-allowed text-text-muted" : "text-text-primary hover:bg-surface-subtle"
      }`}
    >
      {label}
    </button>
  );
}
