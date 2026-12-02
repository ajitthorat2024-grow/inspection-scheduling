"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { StickyFooterLayout } from "@/components/StickyFooterLayout";
import { Tabs, type TabItem } from "@/components/Tabs";
import { useToast, ToastViewport } from "@/components/Toast";
import { DecisionStepper } from "@/features/recovery/DecisionStepper";
import { StrategyCard } from "@/features/recovery/StrategyCard";
import { StrategyComparisonTable } from "@/features/recovery/StrategyComparisonTable";
import { AssignmentChangesTable } from "@/features/recovery/AssignmentChangesTable";
import { RouteImpactTab } from "@/features/recovery/RouteImpactTab";
import { WorkloadImpactTab } from "@/features/recovery/WorkloadImpactTab";
import { ApplicantImpactTab } from "@/features/recovery/ApplicantImpactTab";
import { ExplanationDrawer } from "@/features/recovery/ExplanationDrawer";
import { ModifyAssignmentsTable } from "@/features/recovery/ModifyAssignmentsTable";
import { RECOVERY_PLAN_ID, useScenarioStore } from "@/data/scenario-state";
import { DEMO_SCHEDULING_POLICY } from "@/data/scheduling-policy";
import {
  calculateStrategyImpact,
  getApplicantImpactRows,
  getAssignmentChangeRows,
  getDisruptedInspector,
  getImpactSummary,
  getRecoveryStrategies,
  getStrategyComparisonRows,
  getStrategyShortLabel,
  getWorkloadImpactRows,
} from "@/features/recovery/selectors";
import type { AssignmentChange, RecoveryStrategyId } from "@/types";

const TABS: TabItem[] = [
  { id: "assignments", label: "Assignment changes" },
  { id: "route", label: "Route impact" },
  { id: "workload", label: "Workload impact" },
  { id: "applicant", label: "Applicant impact" },
];

const STRATEGY_FOOTER_NOTES: Record<RecoveryStrategyId, string> = {
  "strategy-a": "Best overall balance",
  "strategy-b": "Lowest added travel",
  "strategy-c": "Highest workload pressure",
};

export function RecoveryWorkspaceScreen() {
  const router = useRouter();
  const selectedStrategyId = useScenarioStore((s) => s.selectedStrategyId);
  const selectStrategy = useScenarioStore((s) => s.selectStrategy);
  const modifiedAssignments = useScenarioStore((s) => s.modifiedAssignments);
  const setModifiedAssignments = useScenarioStore((s) => s.setModifiedAssignments);

  const [activeTab, setActiveTab] = useState("assignments");
  const [showComparison, setShowComparison] = useState(false);
  const [explanationOpen, setExplanationOpen] = useState(false);
  const [modifyMode, setModifyMode] = useState(false);
  const [draftAssignments, setDraftAssignments] = useState<AssignmentChange[] | null>(null);
  const { toast, showToast, dismiss } = useToast();

  const strategies = useMemo(() => getRecoveryStrategies(), []);
  const inspector = getDisruptedInspector();
  const impactSummary = getImpactSummary();
  const comparisonRows = useMemo(() => getStrategyComparisonRows(strategies), [strategies]);

  useEffect(() => {
    if (selectedStrategyId) return;
    const timer = setTimeout(() => selectStrategy("strategy-a"), 300);
    return () => clearTimeout(timer);
  }, [selectedStrategyId, selectStrategy]);

  const selectedStrategy = strategies.find((s) => s.id === selectedStrategyId) ?? strategies[0];
  const strategyShortLabel = getStrategyShortLabel(selectedStrategy.id);
  const baseAssignments = modifiedAssignments ?? selectedStrategy.assignments;
  const effectiveAssignments = modifyMode && draftAssignments ? draftAssignments : baseAssignments;

  const effectiveImpact = useMemo(() => {
    if (!modifyMode || !draftAssignments) return selectedStrategy.impact;
    // Recomputed from real per-inspector load snapshots, not guessed.
    const loadByInspector = new Map<string, number>();
    for (const change of draftAssignments) {
      if (!change.newInspectorId) continue;
      loadByInspector.set(
        change.newInspectorId,
        (loadByInspector.get(change.newInspectorId) ?? 0) + change.addedTravelMinutes,
      );
    }
    return calculateStrategyImpact(
      draftAssignments,
      Array.from(loadByInspector.entries()).map(([inspectorId, minutes]) => ({
        inspectorId,
        workingMinutes: minutes,
        maxDailyMinutes: 480,
      })),
    );
  }, [modifyMode, draftAssignments, selectedStrategy]);

  const assignmentRows = useMemo(() => getAssignmentChangeRows(effectiveAssignments), [effectiveAssignments]);
  const workloadRows = useMemo(() => getWorkloadImpactRows(effectiveAssignments), [effectiveAssignments]);
  const applicantRows = useMemo(() => getApplicantImpactRows(effectiveAssignments), [effectiveAssignments]);

  function handleEnterModify() {
    setDraftAssignments(baseAssignments.map((a) => ({ ...a })));
    setModifyMode(true);
  }

  function handleDiscard() {
    setDraftAssignments(null);
    setModifyMode(false);
  }

  function handleValidate() {
    if (draftAssignments) {
      setModifiedAssignments(draftAssignments);
    }
    setModifyMode(false);
    showToast("Plan updated with your changes.");
  }

  function handleSaveDraft() {
    showToast("Draft saved.");
  }

  function handleReview() {
    router.push(`/recovery/${RECOVERY_PLAN_ID}/review`);
  }

  return (
    <StickyFooterLayout
      footer={
        modifyMode ? (
          <>
            <p className="text-body text-text-secondary">Modifying {strategyShortLabel}</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDiscard}
                className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
              >
                Discard changes
              </button>
              <button
                type="button"
                onClick={handleValidate}
                className="flex h-9 items-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover"
              >
                Validate changes
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-body-strong text-text-primary">
              {strategyShortLabel} · {effectiveImpact.sameDayCompleted}/{effectiveImpact.totalAffected}{" "}
              same-day · {effectiveImpact.rescheduled} rescheduled ·{" "}
              {effectiveImpact.unresolved === 0 ? "Low" : "Elevated"} risk
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleEnterModify}
                className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
              >
                Modify assignments
              </button>
              <button
                type="button"
                onClick={handleSaveDraft}
                className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
              >
                Save as draft
              </button>
              <button
                type="button"
                onClick={handleReview}
                className="flex h-9 items-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover"
              >
                Review recovery plan
              </button>
            </div>
          </>
        )
      }
    >
      <ToastViewport toast={toast} onDismiss={dismiss} />

      <p className="text-metadata text-text-muted">Live operations / Recovery {RECOVERY_PLAN_ID}</p>
      <h1 className="text-page-title text-text-primary">
        {modifyMode ? `Modify ${strategyShortLabel}` : "Choose a recovery strategy"}
      </h1>
      {!modifyMode && (
        <p className="text-body text-text-secondary">
          All options satisfy required skills, certifications, availability, and city rules.
        </p>
      )}

      <div className="mt-3">
        <DecisionStepper currentStep={2} />
      </div>

      <div className="mt-3 flex items-center justify-between rounded-lg border border-border bg-surface px-4 py-2.5">
        <p className="text-body text-text-secondary">
          <span className="font-semibold text-danger">{inspector.name} unavailable</span> ·{" "}
          {impactSummary.affectedCount} inspections · {impactSummary.workRemainingLabel} work ·{" "}
          {impactSummary.windowsAtRiskCount} windows at risk
        </p>
        <p className="text-metadata text-text-muted">
          Policy: {DEMO_SCHEDULING_POLICY.label} {DEMO_SCHEDULING_POLICY.version}
        </p>
      </div>

      {modifyMode ? (
        <div className="mt-3 flex items-center justify-between rounded-lg border-2 border-primary bg-surface-selected px-4 py-2.5">
          <span className="text-body-strong text-text-primary">{strategyShortLabel}</span>
          <span className="text-body text-text-secondary">
            {effectiveImpact.sameDayCompleted}/{effectiveImpact.totalAffected} same-day
          </span>
        </div>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3" role="radiogroup" aria-label="Recovery strategies">
            {strategies.map((strategy) => (
              <StrategyCard
                key={strategy.id}
                strategy={strategy}
                selected={strategy.id === selectedStrategyId}
                recommended={strategy.id === "strategy-a"}
                footerNote={STRATEGY_FOOTER_NOTES[strategy.id]}
                onSelect={() => selectStrategy(strategy.id)}
                onWhyRecommended={() => setExplanationOpen(true)}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowComparison((v) => !v)}
            className="mt-3 text-body-strong text-primary hover:underline"
          >
            {showComparison ? "Hide metric comparison" : "Compare all metrics"}
          </button>
          {showComparison && (
            <div className="mt-2">
              <StrategyComparisonTable rows={comparisonRows} />
            </div>
          )}
        </>
      )}

      <div className="mt-4">
        {modifyMode ? (
          <ModifyAssignmentsTable
            assignments={draftAssignments ?? []}
            onChange={setDraftAssignments}
          />
        ) : (
          <>
            <Tabs tabs={TABS} activeId={activeTab} onChange={setActiveTab} />
            <div className="mt-3">
              {activeTab === "assignments" && <AssignmentChangesTable rows={assignmentRows} />}
              {activeTab === "route" && (
                <RouteImpactTab strategy={{ ...selectedStrategy, impact: effectiveImpact }} assignments={effectiveAssignments} />
              )}
              {activeTab === "workload" && <WorkloadImpactTab rows={workloadRows} />}
              {activeTab === "applicant" && <ApplicantImpactTab rows={applicantRows} />}
            </div>
          </>
        )}
      </div>

      <ExplanationDrawer open={explanationOpen} onClose={() => setExplanationOpen(false)} strategies={strategies} />
    </StickyFooterLayout>
  );
}
