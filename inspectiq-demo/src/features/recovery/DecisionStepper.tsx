"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { RECOVERY_PLAN_ID } from "@/data/scenario-state";

const STEPS = [
  { step: 1, label: "Impact", href: `/recovery/${RECOVERY_PLAN_ID}/impact` },
  { step: 2, label: "Recovery options", href: `/recovery/${RECOVERY_PLAN_ID}/options` },
  { step: 3, label: "Review changes", href: `/recovery/${RECOVERY_PLAN_ID}/review` },
  { step: 4, label: "Approval & sync", href: `/recovery/${RECOVERY_PLAN_ID}/apply` },
] as const;

interface DecisionStepperProps {
  currentStep: 1 | 2 | 3 | 4;
}

/** UX_SPECIFICATION.md §10.2 — completed steps are clickable, upcoming ones are not. */
export function DecisionStepper({ currentStep }: DecisionStepperProps) {
  return (
    <div className="flex h-12 items-center gap-2">
      {STEPS.map(({ step, label, href }, index) => {
        const isCompleted = step < currentStep;
        const isActive = step === currentStep;
        const isUpcoming = step > currentStep;

        const circle = (
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-[650] ${
              isCompleted
                ? "bg-success text-white"
                : isActive
                  ? "bg-primary text-white"
                  : "bg-neutral-bg text-text-muted"
            }`}
          >
            {isCompleted ? <Check size={12} strokeWidth={2.5} /> : step}
          </span>
        );

        const labelEl = (
          <span
            className={`text-[13px] font-semibold ${
              isActive ? "text-text-primary" : isCompleted ? "text-text-primary" : "text-text-muted"
            }`}
          >
            {label}
          </span>
        );

        return (
          <div key={step} className="flex items-center gap-2">
            {isUpcoming ? (
              <span className="flex cursor-not-allowed items-center gap-2 opacity-70">
                {circle}
                {labelEl}
              </span>
            ) : (
              <Link href={href} className="flex items-center gap-2">
                {circle}
                {labelEl}
              </Link>
            )}
            {index < STEPS.length - 1 && <span className="h-px w-8 bg-border" />}
          </div>
        );
      })}
    </div>
  );
}
