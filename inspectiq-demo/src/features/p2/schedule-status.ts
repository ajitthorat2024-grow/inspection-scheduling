import type { P2ProposedAssignment } from "@/types/p2";

/**
 * Whether each booking is scheduled or still awaiting the supervisor — one
 * rule and one set of words for the calendar and the Excel export. This is
 * application workflow state (the supervisor's decision), never chosen by the agent.
 */

/** Per booking or row (the export's ScheduleStatus). */
export const SCHEDULE_STATUS = {
  scheduled: "Scheduled",
  proposed: "Proposed – awaiting supervisor approval",
  rejected: "Rejected proposal – not scheduled",
  unassigned: "Unassigned",
  needs_clarification: "Needs clarification",
  notPlanned: "Not planned by the agent (outside POC scope)",
} as const;

/** The supervisor's decision on the proposal as a whole (the export's ProposalStatus). */
export const PROPOSAL_STATUS = {
  approved: "Approved",
  pending: "Pending supervisor approval",
  rejected: "Rejected",
} as const;

export type BookingStatus = "scheduled" | "proposed" | "rejected";

export interface ProposalStatusContext {
  /** The supervisor approved this proposal. */
  approved: boolean;
  /** The supervisor rejected this proposal. */
  rejected?: boolean;
  /**
   * An unapproved recovery or review: the bookings of the approved schedule it
   * revises (null when that baseline is not approved). Ignored for an initial
   * proposal, which is pending throughout until approved.
   */
  approvedAssignments: P2ProposedAssignment[] | null;
}

const isBooked = (a: P2ProposedAssignment) =>
  (a.result === "assigned" || a.result === "rescheduled_next_available") && !!a.proposedInspectorId && !!a.startTime && !!a.endTime;

/**
 * - Approved: every booking is scheduled.
 * - Rejected: no booking is scheduled.
 * - Unapproved initial proposal: every booking is proposed, same day included.
 * - Unapproved recovery or review: a booking unchanged from the approved
 *   baseline (same inspector, day and times) stays scheduled; every changed,
 *   reassigned, rescheduled or added booking is proposed.
 */
export function bookingStatusRule(
  run: { scheduleDate: string; revisionScope?: unknown },
  context: ProposalStatusContext,
): (a: P2ProposedAssignment) => BookingStatus {
  const slotKey = (a: P2ProposedAssignment) => `${a.proposedInspectorId}|${a.proposedDate ?? run.scheduleDate}|${a.startTime}|${a.endTime}`;
  const approvedSlots =
    run.revisionScope && context.approvedAssignments ? new Map(context.approvedAssignments.filter(isBooked).map((a) => [a.inspectionNo, slotKey(a)])) : null;
  return (a) => {
    if (context.approved) return "scheduled";
    if (context.rejected) return "rejected";
    if (approvedSlots && approvedSlots.get(a.inspectionNo) === slotKey(a)) return "scheduled";
    return "proposed";
  };
}

export function proposalStatusLabel(context: Pick<ProposalStatusContext, "approved" | "rejected">): string {
  return context.approved ? PROPOSAL_STATUS.approved : context.rejected ? PROPOSAL_STATUS.rejected : PROPOSAL_STATUS.pending;
}
