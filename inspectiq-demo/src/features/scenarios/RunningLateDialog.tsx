"use client";

import { useMemo, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { useScenarioStore } from "@/data/scenario-state";
import { evaluateRunningLateScenario } from "@/features/scenarios/selectors";

interface RunningLateDialogProps {
  open: boolean;
  onClose: () => void;
}

export function RunningLateDialog({ open, onClose }: RunningLateDialogProps) {
  const inspections = useScenarioStore((s) => s.inspections);
  const recordAuditEvent = useScenarioStore((s) => s.recordAuditEvent);
  const [sent, setSent] = useState(false);

  const evaluation = useMemo(() => evaluateRunningLateScenario(inspections), [inspections]);
  const [showAlternatives, setShowAlternatives] = useState(false);

  function handleSendUpdate() {
    recordAuditEvent({
      timestamp: "2026-09-18T09:05:00",
      actor: "Notification adapter",
      action: "Simulated ETA update delivered",
      objectType: "Inspection",
      objectId: evaluation.affectedFollowingIds[0] ?? evaluation.delayedInspectionId ?? "",
      before: null,
      after: null,
      reason: `${evaluation.inspector.name} is running ${evaluation.delayMinutes} minutes late.`,
    });
    setSent(true);
  }

  return (
    <Dialog open={open} onClose={onClose} title="Inspection duration exceeded estimate" width={560}>
      <div className="flex flex-col gap-4">
        <p className="text-body text-text-secondary">
          {evaluation.inspector.name} is running {evaluation.delayMinutes} minutes late at their current inspection.
        </p>
        <p className="text-body text-text-secondary">
          {evaluation.affectedFollowingIds.length} ETA{evaluation.affectedFollowingIds.length === 1 ? "" : "s"}{" "}
          changed; {evaluation.anyServiceWindowBreached ? "a promised service window is now at risk" : "no promised service window is currently breached"}.
        </p>

        <div className="rounded-lg border border-border bg-surface-subtle p-3">
          <p className="text-body-strong text-text-primary">
            {evaluation.recommendKeepRoute ? "Keep the current route." : "Reassign the affected inspection."}
          </p>
          <p className="mt-1 text-body text-text-secondary">
            {evaluation.recommendKeepRoute
              ? "Reassignment would add more travel than it saves and is not required to preserve appointment windows."
              : `A downstream appointment would miss its promised window by about ${evaluation.worstCaseDelayMinutes} minutes; reassigning would add ${evaluation.reassignmentAddedTravelMinutes} travel minutes but avoid the breach.`}
          </p>
          {evaluation.recommendKeepRoute && (
            <p className="mt-1 text-metadata text-text-muted">Suggested action: notify the next applicant of an updated ETA.</p>
          )}
        </div>

        {showAlternatives && (
          <div className="rounded-lg border border-border px-3 py-2">
            <p className="text-body-strong text-text-primary">Alternative: reassign the next inspection</p>
            <p className="mt-1 text-body text-text-secondary">
              Would add {evaluation.reassignmentAddedTravelMinutes} travel minutes to hand off the affected stop —
              more than the {evaluation.worstCaseDelayMinutes || 0} minutes of delay it would actually prevent, so
              it is not recommended here.
            </p>
          </div>
        )}

        {sent ? (
          <p className="rounded-md border border-success bg-success-bg px-3 py-2 text-body-strong text-success">
            Simulated ETA update delivered.
          </p>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSendUpdate}
              className="flex h-9 items-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover"
            >
              Send simulated ETA update
            </button>
            <button
              type="button"
              onClick={() => setShowAlternatives((v) => !v)}
              className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
            >
              {showAlternatives ? "Hide route alternatives" : "Review route alternatives"}
            </button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
