import type { StatusTone } from "@/components/StatusBadge";
import type { P2DisplayLookup } from "@/features/p2/decision-text";
import { PROPOSAL_STATUS } from "@/features/p2/schedule-status";
import type {
  P2AssignmentResult,
  P2CurrentAssignmentComparison,
  P2InspectorSummary,
  P2ProposedAssignment,
  P2RunState,
  P2ProposalStatus,
  P2ScheduleProposal,
  P2UnresolvedItem,
} from "@/types/p2";

/**
 * Display helpers for the P2 screens. Presentation only: they label, group,
 * and order what the agent returned for reading. Nothing here decides,
 * changes, or fills in an assignment.
 */

/**
 * "unassigned" is only returned after the agent has checked every qualified
 * inspector and window (with unassignedEvidence), so it is shown as a
 * capacity decision for the supervisor — not as an agent failure.
 */
export const RESULT_LABELS: Record<P2AssignmentResult, { label: string; tone: StatusTone }> = {
  assigned: { label: "Assigned", tone: "success" },
  rescheduled_next_available: { label: "Scheduled for future days — approval required", tone: "warning" },
  unassigned: { label: "Requires supervisor decision", tone: "warning" },
  needs_clarification: { label: "Needs client input", tone: "info" },
};

export const COMPARISON_LABELS: Record<P2CurrentAssignmentComparison, { label: string; tone: StatusTone }> = {
  same: { label: "Same", tone: "success" },
  changed: { label: "Changed", tone: "info" },
  newly_assigned: { label: "Newly assigned", tone: "info" },
  currently_unassigned: { label: "Unassigned", tone: "warning" },
  not_comparable: { label: "Not comparable", tone: "neutral" },
};

/** Run states named as in the implementation prompt's "clear run states". */
export function runStateLabel(state: P2RunState, proposalStatus: P2ProposalStatus | null): { label: string; tone: StatusTone } {
  switch (state) {
    case "preparing_source_data":
      return { label: "Preparing source data", tone: "neutral" };
    case "agent_reviewing":
      return { label: "Agent reviewing", tone: "info" };
    case "error":
      return { label: "Error", tone: "danger" };
    case "cancelled":
      return { label: "Stopped", tone: "neutral" };
    case "completed":
      if (proposalStatus === "needs_clarification") return { label: "Needs clarification", tone: "warning" };
      if (proposalStatus === "incomplete") return { label: "Incomplete", tone: "warning" };
      return { label: "Proposal ready", tone: "success" };
  }
}

export function runModeLabel(mode: string | undefined): string {
  if (mode === "absence_revision") return "Absence recovery";
  if (mode === "unassigned_review") return "Unassigned review";
  if (mode === "targeted_review") return "Targeted review";
  return "Initial schedule";
}

export interface InspectorLane {
  inspectorId: string;
  inspectorName: string;
  summary: P2InspectorSummary | null;
  stops: P2ProposedAssignment[];
}

/** Assigned items grouped by the agent's proposed inspector, stops in the agent's time order. */
export function groupByInspector(proposal: P2ScheduleProposal, lookup?: P2DisplayLookup): InspectorLane[] {
  const lanes = new Map<string, InspectorLane>();
  for (const a of proposal.assignments) {
    if (a.result !== "assigned" || !a.proposedInspectorId) continue;
    const lane = lanes.get(a.proposedInspectorId) ?? {
      inspectorId: a.proposedInspectorId,
      inspectorName: lookup?.inspectors[a.proposedInspectorId] ?? a.proposedInspectorName ?? a.proposedInspectorId,
      summary: proposal.inspectorSummary.find((s) => s.inspectorId === a.proposedInspectorId) ?? null,
      stops: [],
    };
    lane.stops.push(a);
    lanes.set(a.proposedInspectorId, lane);
  }
  for (const lane of lanes.values()) lane.stops.sort((x, y) => (x.startTime ?? "").localeCompare(y.startTime ?? ""));
  return [...lanes.values()].sort((x, y) => x.inspectorName.localeCompare(y.inspectorName));
}

export function countResults(proposal: P2ScheduleProposal): Record<P2AssignmentResult, number> {
  const counts: Record<P2AssignmentResult, number> = { assigned: 0, rescheduled_next_available: 0, unassigned: 0, needs_clarification: 0 };
  for (const a of proposal.assignments) counts[a.result] += 1;
  return counts;
}

export interface UnresolvedDecision {
  assignment: P2ProposedAssignment;
  /** The agent's unresolved items that name this inspection (may be empty when the agent covered it in a general item). */
  items: P2UnresolvedItem[];
}

export interface UnresolvedView {
  /** Agent result "unassigned": capacity decisions for the supervisor. */
  supervisorDecisions: UnresolvedDecision[];
  /** Agent result "needs_clarification": waiting on client data. */
  clientInput: UnresolvedDecision[];
  /** Agent result "rescheduled_next_available": a proposed later business day, pending supervisor approval. */
  rescheduled: UnresolvedDecision[];
  /** Agent items about inspections it did assign (e.g. asking to confirm out-of-district cover). */
  confirmations: { item: P2UnresolvedItem; assignment: P2ProposedAssignment }[];
  /** Agent items not tied to a single inspection. */
  general: P2UnresolvedItem[];
}

/**
 * Arranges the agent's own output for the Unresolved Items screen: each
 * unassigned / needs-clarification decision with the unresolved items that
 * name it, plus the agent's remaining items. Every entry comes from the agent;
 * nothing is classified from free text.
 */
export function buildUnresolvedView(proposal: P2ScheduleProposal): UnresolvedView {
  const byNo = new Map(proposal.assignments.map((a) => [a.inspectionNo, a]));
  const itemsFor = new Map<string, P2UnresolvedItem[]>();
  const view: UnresolvedView = { supervisorDecisions: [], clientInput: [], rescheduled: [], confirmations: [], general: [] };
  for (const item of proposal.unresolvedItems) {
    const assignment = item.inspectionNo ? byNo.get(item.inspectionNo) : undefined;
    if (!assignment) view.general.push(item);
    else if (assignment.result === "assigned") view.confirmations.push({ item, assignment });
    else itemsFor.set(assignment.inspectionNo, [...(itemsFor.get(assignment.inspectionNo) ?? []), item]);
  }
  for (const a of proposal.assignments) {
    if (a.result === "unassigned") view.supervisorDecisions.push({ assignment: a, items: itemsFor.get(a.inspectionNo) ?? [] });
    if (a.result === "needs_clarification") view.clientInput.push({ assignment: a, items: itemsFor.get(a.inspectionNo) ?? [] });
    if (a.result === "rescheduled_next_available") view.rescheduled.push({ assignment: a, items: itemsFor.get(a.inspectionNo) ?? [] });
  }
  return view;
}

/** Which kind of schedule a screen is showing, from the proposal's latest supervisor decision. */
export function scheduleViewLabel(decision: "approved" | "rejected" | null | undefined): { label: string; tone: "success" | "warning" | "danger" } {
  // The export's ProposalStatus words.
  if (decision === "approved") return { label: PROPOSAL_STATUS.approved, tone: "success" };
  if (decision === "rejected") return { label: PROPOSAL_STATUS.rejected, tone: "danger" };
  return { label: PROPOSAL_STATUS.pending, tone: "warning" };
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

export function timeRange(a: P2ProposedAssignment): string {
  return a.startTime ? `${a.startTime}–${a.endTime ?? "?"}` : "—";
}
