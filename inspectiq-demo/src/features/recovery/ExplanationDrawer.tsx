import type { ReactNode } from "react";
import { Drawer } from "@/components/Drawer";
import { DEMO_SCHEDULING_POLICY } from "@/data/scheduling-policy";
import { getStrategyShortLabel } from "@/features/recovery/selectors";
import type { RecoveryStrategy } from "@/types";

interface ExplanationDrawerProps {
  open: boolean;
  onClose: () => void;
  strategies: [RecoveryStrategy, RecoveryStrategy, RecoveryStrategy];
}

export function ExplanationDrawer({ open, onClose, strategies }: ExplanationDrawerProps) {
  const [a, b, c] = strategies;
  const travelSavedVsB = b.impact.totalAddedTravelMinutes - a.impact.totalAddedTravelMinutes;
  const extraRescheduledVsB = b.impact.rescheduled - a.impact.rescheduled;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`Why ${getStrategyShortLabel(a.id)} is recommended`}
      width={520}
      footer={
        <button
          type="button"
          onClick={onClose}
          className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
        >
          Close explanation
        </button>
      }
    >
      <p className="text-body text-text-secondary">
        {a.label} provides the best balance of customer commitments, travel, and inspector workload
        under the configured demo policy.
      </p>

      <Section title="Hard constraints satisfied">
        <ul className="list-inside list-disc space-y-1 text-body text-text-secondary">
          <li>All assigned inspectors have the required trade skills.</li>
          <li>All required certifications are present.</li>
          <li>No fixed appointments overlap.</li>
          <li>No prohibited city assignment is created.</li>
        </ul>
      </Section>

      <Section title="Operational outcomes">
        <ul className="list-inside list-disc space-y-1 text-body text-text-secondary">
          <li>
            {a.impact.windowsPreserved} of {a.impact.totalAffected} service windows remain unchanged.
          </li>
          <li>No inspector exceeds the hard daily-time limit.</li>
          <li>
            {a.impact.inspectorsAboveUtilizationThreshold} inspector
            {a.impact.inspectorsAboveUtilizationThreshold === 1 ? "" : "s"} finish above the preferred
            85% threshold.
          </li>
        </ul>
      </Section>

      <Section title="Why not Strategy B?">
        <p className="text-body text-text-secondary">
          {travelSavedVsB > 0
            ? `Saves ${travelSavedVsB} travel minutes`
            : `Uses ${Math.abs(travelSavedVsB)} more travel minutes`}{" "}
          but {extraRescheduledVsB > 0 ? `reschedules ${extraRescheduledVsB} additional applicant${extraRescheduledVsB === 1 ? "" : "s"}` : "reschedules the same number of applicants"}.
        </p>
      </Section>

      <Section title="Why not Strategy C?">
        <p className="text-body text-text-secondary">
          Completes {c.impact.sameDayCompleted} of {c.impact.totalAffected} today but creates{" "}
          {c.impact.overtimeRiskCount} overtime risk{c.impact.overtimeRiskCount === 1 ? "" : "s"} and a
          less balanced workload ({c.impact.inspectorsAboveUtilizationThreshold} inspectors above 85%
          utilization, versus {a.impact.inspectorsAboveUtilizationThreshold} for {a.label}).
        </p>
      </Section>

      <Section title="Policy disclosure">
        <p className="text-metadata text-text-muted">
          {DEMO_SCHEDULING_POLICY.label} {DEMO_SCHEDULING_POLICY.version} — not official county policy.
        </p>
        <ul className="mt-2 space-y-1 text-body text-text-secondary">
          {Object.entries(DEMO_SCHEDULING_POLICY.weights).map(([key, weight]) => (
            <li key={key} className="flex justify-between">
              <span className="capitalize">{key.replace(/([A-Z])/g, " $1")}</span>
              <span className="font-semibold text-text-primary">{weight}</span>
            </li>
          ))}
        </ul>
      </Section>
    </Drawer>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-5">
      <h3 className="text-section-title text-text-primary">{title}</h3>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}
