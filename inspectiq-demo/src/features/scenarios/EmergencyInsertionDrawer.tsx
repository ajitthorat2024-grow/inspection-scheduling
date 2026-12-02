"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Drawer } from "@/components/Drawer";
import { Dialog } from "@/components/Dialog";
import { formatDuration } from "@/lib/format";
import { INSPECTORS } from "@/data/inspectors";
import { useScenarioStore } from "@/data/scenario-state";
import { getEmergencyRecommendation } from "@/features/scenarios/selectors";

interface EmergencyInsertionDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function EmergencyInsertionDrawer({ open, onClose }: EmergencyInsertionDrawerProps) {
  const inspections = useScenarioStore((s) => s.inspections);
  const applyEmergencyInsertion = useScenarioStore((s) => s.applyEmergencyInsertion);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const recommendation = useMemo(() => getEmergencyRecommendation(inspections), [inspections]);
  const { emergency, eligibleCandidates, recommended, affectedAppointments, serviceWindowViolation, alreadyAssignedInspectorId } =
    recommendation;
  const assignedInspectorName = alreadyAssignedInspectorId
    ? INSPECTORS.find((i) => i.id === alreadyAssignedInspectorId)?.name
    : null;

  function handleApprove() {
    if (!recommended) return;
    applyEmergencyInsertion(recommended.inspector.id);
    setConfirmOpen(false);
  }

  return (
    <Drawer open={open} onClose={onClose} title="Emergency inspection insertion" width={520}>
      <div className="flex flex-col gap-4">
        <Section title="Request summary">
          <p className="text-body text-text-secondary">
            Emergency structural inspection requested
          </p>
          <p className="text-body-strong text-text-primary">{emergency.address} · Charlotte</p>
          <p className="text-body text-text-secondary">
            P1 · {emergency.estimatedDuration} minutes · Structural certification required
          </p>
        </Section>

        {assignedInspectorName ? (
          <p className="rounded-md border border-success bg-success-bg px-3 py-2 text-body-strong text-success">
            Inserted into {assignedInspectorName}&apos;s route and synchronized.
          </p>
        ) : (
          <>
            <Section title={`Eligible inspectors (${eligibleCandidates.length})`}>
              {eligibleCandidates.length === 0 ? (
                <p className="text-body text-text-secondary">No inspector satisfies all required constraints.</p>
              ) : (
                <ul className="space-y-1">
                  {eligibleCandidates.map((c) => (
                    <li key={c.inspector.id} className="text-body text-text-secondary">
                      {c.inspector.name} — score {c.scoreTotal}, +{c.addedTravelMinutes} min travel
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            {recommended && (
              <>
                <Section title="Recommended insertion">
                  <p className="text-body-strong text-text-primary">
                    Insert into {recommended.inspector.name}&apos;s route at {new Date(emergency.serviceWindowStart).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}.
                  </p>
                  <ul className="mt-1.5 space-y-1 text-body text-text-secondary">
                    <li>+{recommended.addedTravelMinutes} min travel</li>
                    <li>
                      {affectedAppointments.length === 0
                        ? "No existing appointments are affected."
                        : affectedAppointments
                            .map((a) => `${a.permitNumber} delayed about ${a.estimatedDelayMinutes} min`)
                            .join("; ")}
                    </li>
                    <li>{serviceWindowViolation ? "Service-window risk detected." : "No service-window violation."}</li>
                    <li>Utilization increases to {recommendation.projectedUtilizationPercent}%.</li>
                  </ul>
                </Section>

                <Section title="Reasoning">
                  <p className="text-body text-text-secondary">
                    {recommended.inspector.name} holds the required structural certification, is permitted to work in
                    Charlotte, and has the lowest combined travel and schedule impact of the{" "}
                    {eligibleCandidates.length} eligible inspector{eligibleCandidates.length === 1 ? "" : "s"} evaluated.
                  </p>
                </Section>

                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  className="flex h-9 items-center justify-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover"
                >
                  Review insertion
                </button>
              </>
            )}
          </>
        )}
      </div>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Approve emergency insertion?"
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
        {recommended && (
          <p className="text-body text-text-secondary">
            This will assign the emergency inspection to {recommended.inspector.name} and synchronize the change
            through the Accela demo adapter. Estimated added travel: {formatDuration(recommended.addedTravelMinutes)}.
          </p>
        )}
      </Dialog>
    </Drawer>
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
