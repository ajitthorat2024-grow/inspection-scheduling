"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { DEMO_SUPERVISOR_NAME, useScenarioStore } from "@/data/scenario-state";
import { getRecoveryStrategies, getReviewSummary } from "@/features/recovery/selectors";

const STEP_LABELS = [
  "Update internal schedule",
  "Regenerate inspector routes",
  "Prepare and deliver notifications",
  "Synchronize Accela demo adapter",
] as const;

type StepState = "Pending" | "In progress" | "Complete";

export function ApplyProgressScreen() {
  const selectedStrategyId = useScenarioStore((s) => s.selectedStrategyId);
  const modifiedAssignments = useScenarioStore((s) => s.modifiedAssignments);
  const approvedAt = useScenarioStore((s) => s.approvedAt);

  const [stepStates, setStepStates] = useState<StepState[]>(["Pending", "Pending", "Pending", "Pending"]);
  const [done, setDone] = useState(false);

  const strategies = useMemo(() => getRecoveryStrategies(), []);
  const strategy = strategies.find((s) => s.id === selectedStrategyId) ?? strategies[0];
  const assignments = modifiedAssignments ?? strategy.assignments;
  const summary = getReviewSummary(strategy, assignments);
  const inspectorsChanged = new Set(
    assignments.filter((a) => a.newInspectorId).map((a) => a.newInspectorId),
  ).size;

  useEffect(() => {
    const stepDurationMs = 800;
    const timers: ReturnType<typeof setTimeout>[] = [];

    STEP_LABELS.forEach((_, index) => {
      timers.push(
        setTimeout(() => {
          setStepStates((prev) => {
            const next = [...prev];
            next[index] = "In progress";
            return next;
          });
        }, index * stepDurationMs),
      );
      timers.push(
        setTimeout(
          () => {
            setStepStates((prev) => {
              const next = [...prev];
              next[index] = "Complete";
              return next;
            });
          },
          index * stepDurationMs + stepDurationMs * 0.7,
        ),
      );
    });

    timers.push(setTimeout(() => setDone(true), STEP_LABELS.length * stepDurationMs));

    return () => timers.forEach(clearTimeout);
  }, []);

  const approvedAtLabel = approvedAt
    ? new Date(approvedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })
    : "";

  return (
    <div className="flex min-h-[calc(100vh-56px)] justify-center">
      <div className="mt-10 w-full max-w-[720px]">
        <div className="rounded-lg border border-border bg-surface p-6">
          {!done ? (
            <>
              <h1 className="text-page-title text-text-primary">Applying approved recovery plan</h1>
              <p className="text-body text-text-secondary">
                Approved by {DEMO_SUPERVISOR_NAME} at {approvedAtLabel}
              </p>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <CircleCheck size={24} strokeWidth={1.75} className="text-success" />
              <div>
                <h1 className="text-page-title text-text-primary">Operations rebalanced</h1>
                <p className="text-body text-text-secondary">
                  {strategy.label} was applied successfully. {summary.assignmentsChanged} of{" "}
                  {summary.assignmentsChanged + summary.unresolved} affected inspections remain
                  scheduled today.
                </p>
              </div>
            </div>
          )}

          <ul className="mt-5 flex flex-col gap-3">
            {STEP_LABELS.map((label, index) => (
              <li key={label} className="flex items-center gap-3">
                <StepIcon state={stepStates[index]} />
                <span className="text-body text-text-primary">{label}</span>
                <span className="ml-auto text-metadata text-text-muted">{stepStates[index]}</span>
              </li>
            ))}
          </ul>

          {done && (
            <>
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <OutcomeCard value={summary.assignmentsChanged} label="assignments updated" />
                <OutcomeCard value={inspectorsChanged} label="routes regenerated" />
                <OutcomeCard value={summary.notificationsPrepared} label="notifications delivered" />
                <OutcomeCard value={summary.accelaUpdatesPrepared} label="Accela records synchronized" />
              </div>

              <p className="mt-4 rounded-md bg-neutral-bg px-3 py-2 text-metadata text-text-secondary">
                Demonstration environment — notification and Accela updates were processed by simulation
                adapters.
              </p>

              <div className="mt-5 flex items-center gap-3">
                <Link
                  href="/operations"
                  className="flex h-9 items-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover"
                >
                  Return to live operations
                </Link>
                <Link
                  href="/audit"
                  className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
                >
                  View audit trail
                </Link>
                <Link href="/schedule" className="text-body-strong text-primary hover:underline">
                  Review updated schedule
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function StepIcon({ state }: { state: StepState }) {
  if (state === "Complete") {
    return (
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-success text-white">
        <CircleCheck size={14} strokeWidth={2.5} />
      </span>
    );
  }
  if (state === "In progress") {
    return (
      <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-primary border-t-transparent animate-spin" />
    );
  }
  return <span className="h-6 w-6 rounded-full bg-neutral-bg" />;
}

function OutcomeCard({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface-subtle px-3 py-3 text-center">
      <p className="text-page-title text-text-primary">{value}</p>
      <p className="text-metadata text-text-secondary">{label}</p>
    </div>
  );
}
