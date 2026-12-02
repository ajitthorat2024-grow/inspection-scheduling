"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { StickyFooterLayout } from "@/components/StickyFooterLayout";
import { AccordionSection } from "@/components/AccordionSection";
import { Checkbox } from "@/components/Checkbox";
import { Dialog } from "@/components/Dialog";
import { DecisionStepper } from "@/features/recovery/DecisionStepper";
import { DEMO_SUPERVISOR_NAME, RECOVERY_PLAN_ID, useScenarioStore } from "@/data/scenario-state";
import {
  getApplicantImpactRows,
  getAssignmentChangeRows,
  getRecoveryStrategies,
  getReviewSummary,
  getStrategyShortLabel,
} from "@/features/recovery/selectors";

export function ReviewApproveScreen() {
  const router = useRouter();
  const selectedStrategyId = useScenarioStore((s) => s.selectedStrategyId);
  const modifiedAssignments = useScenarioStore((s) => s.modifiedAssignments);
  const applyRecoveryPlan = useScenarioStore((s) => s.applyRecoveryPlan);
  const recordAuditEvent = useScenarioStore((s) => s.recordAuditEvent);

  const [acknowledged, setAcknowledged] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const strategies = useMemo(() => getRecoveryStrategies(), []);
  const strategy = strategies.find((s) => s.id === selectedStrategyId) ?? strategies[0];
  const strategyShortLabel = getStrategyShortLabel(strategy.id);
  const assignments = modifiedAssignments ?? strategy.assignments;

  const summary = getReviewSummary(strategy, assignments);
  const assignmentRows = getAssignmentChangeRows(assignments.filter((a) => a.newInspectorId));
  const scheduleChangeRows = getAssignmentChangeRows(
    assignments.filter((a) => a.newInspectorId && !a.windowPreserved),
  );
  const applicantRows = getApplicantImpactRows(assignments.filter((a) => a.newInspectorId));
  const accelaRows = assignments;

  function handleApprove() {
    useScenarioStore.getState().setStage("PLAN_APPROVED");
    recordAuditEvent({
      timestamp: "2026-09-18T07:12:33",
      actor: DEMO_SUPERVISOR_NAME,
      action: `${strategyShortLabel} approved`,
      objectType: "RecoveryPlan",
      objectId: RECOVERY_PLAN_ID,
      before: null,
      after: strategy.id,
      reason: `${summary.assignmentsChanged} assignments changed, ${summary.rescheduled} rescheduled.`,
    });
    applyRecoveryPlan(assignments);
    setConfirmOpen(false);
    router.push(`/recovery/${RECOVERY_PLAN_ID}/apply`);
  }

  return (
    <StickyFooterLayout
      footer={
        <>
          <button
            type="button"
            onClick={() => router.push(`/recovery/${RECOVERY_PLAN_ID}/options`)}
            className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
          >
            Back to recovery options
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
            >
              Save as draft
            </button>
            <button
              type="button"
              disabled={!acknowledged}
              onClick={() => setConfirmOpen(true)}
              className="flex h-9 items-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              Approve and apply plan
            </button>
          </div>
        </>
      }
    >
      <p className="text-metadata text-text-muted">Live operations / Recovery {RECOVERY_PLAN_ID}</p>
      <h1 className="text-page-title text-text-primary">Review recovery plan</h1>
      <p className="text-body text-text-secondary">
        No changes have been applied to Accela or applicant communications.
      </p>

      <div className="mt-3">
        <DecisionStepper currentStep={3} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-border bg-surface px-4 py-4">
        <p className="text-body-strong text-text-primary">{strategyShortLabel} — {summary.strategyLabel}</p>
        <SummaryStat label="Assignments changed" value={summary.assignmentsChanged} />
        <SummaryStat label="Rescheduled" value={summary.rescheduled} />
        <SummaryStat label="Notifications prepared" value={summary.notificationsPrepared} />
        <SummaryStat label="Accela updates prepared" value={summary.accelaUpdatesPrepared} />
        <span
          className={`inline-flex h-[22px] items-center rounded-full px-2 text-[11px] font-[650] ${
            summary.riskLabel === "Low"
              ? "bg-success-bg text-success"
              : summary.riskLabel === "Medium"
                ? "bg-warning-bg text-warning"
                : "bg-danger-bg text-danger"
          }`}
        >
          {summary.riskLabel} operational risk
        </span>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        <AccordionSection title="Assignment changes" count={assignmentRows.length}>
          <ul className="space-y-2">
            {assignmentRows.map((row) => (
              <li key={row.inspectionId} className="text-body text-text-secondary">
                <span className="font-semibold text-text-primary">{row.permitNumber}</span> —{" "}
                {row.previousInspectorName} → {row.proposedInspectorName} (ETA {row.newEtaLabel})
              </li>
            ))}
          </ul>
        </AccordionSection>

        <AccordionSection title="Schedule changes" count={scheduleChangeRows.length}>
          {scheduleChangeRows.length === 0 ? (
            <p className="text-body text-text-secondary">No original service windows were changed.</p>
          ) : (
            <ul className="space-y-2">
              {scheduleChangeRows.map((row) => (
                <li key={row.inspectionId} className="text-body text-text-secondary">
                  <span className="font-semibold text-text-primary">{row.permitNumber}</span> — window{" "}
                  {row.windowLabel}, now assigned to {row.proposedInspectorName}
                </li>
              ))}
            </ul>
          )}
        </AccordionSection>

        <AccordionSection title="Applicant communications" count={applicantRows.length}>
          <ul className="space-y-2">
            {applicantRows.map((row) => (
              <li key={row.inspectionId} className="text-body text-text-secondary">
                <span className="font-semibold text-text-primary">{row.applicant}</span> — {row.permitNumber}
                : {row.notification}
              </li>
            ))}
          </ul>
        </AccordionSection>

        <AccordionSection title="Accela updates" count={accelaRows.length}>
          <ul className="space-y-2">
            {accelaRows.map((change) => (
              <li key={change.inspectionId} className="text-body text-text-secondary">
                {change.inspectionId} —{" "}
                {change.newInspectorId ? "assignedInspector update prepared" : "cleared, remains unassigned"}
              </li>
            ))}
          </ul>
        </AccordionSection>
      </div>

      <div className="mt-4 rounded-lg border border-border bg-surface-subtle px-4 py-3">
        <Checkbox
          id="acknowledge"
          checked={acknowledged}
          onChange={setAcknowledged}
          label="I reviewed the assignment, schedule, communication, and Accela changes in this recovery plan."
        />
      </div>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={`Approve and apply ${strategyShortLabel}?`}
        width={680}
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApprove}
              className="flex h-9 items-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover"
            >
              Approve and apply
            </button>
          </>
        }
      >
        <p className="text-body text-text-secondary">
          This will update the demo schedule, regenerate affected routes, prepare applicant
          notifications, and synchronize changes through the Accela demo adapter.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Chip label={`${summary.assignmentsChanged} reassignments`} />
          <Chip label={`${summary.rescheduled} reschedule${summary.rescheduled === 1 ? "" : "s"}`} />
          <Chip label={`${summary.accelaUpdatesPrepared} record updates`} />
        </div>
        <p className="mt-3 text-metadata text-text-muted">
          All activity will be recorded in the audit trail.
        </p>
      </Dialog>
    </StickyFooterLayout>
  );
}

function SummaryStat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-metadata text-text-muted">{label}</p>
      <p className="text-body-strong text-text-primary">{value}</p>
    </div>
  );
}

function Chip({ label }: { label: string }) {
  return (
    <span className="inline-flex h-[22px] items-center rounded-full bg-neutral-bg px-2 text-[11px] font-[650] text-text-secondary">
      {label}
    </span>
  );
}
