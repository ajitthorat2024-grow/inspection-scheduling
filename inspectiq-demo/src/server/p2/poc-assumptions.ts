import { P2_TRAVEL_SIMULATION } from "@/server/p2/travel-simulation";
import type { P2PocAssumptions } from "@/types/p2";

/**
 * The visible POC assumptions (P2_Claude_Implementation_Prompt.md, updated
 * with the client's confirmed rules: 08:00–17:00 working day, travel inside
 * the day, office start, no automatic out-of-district cover, equal priority).
 * Seeded into p2_poc_assumptions by the import and handed to the agent as-is;
 * code never applies them itself.
 */
export const P2_POC_ASSUMPTIONS: P2PocAssumptions = {
  shiftStart: "08:00",
  shiftEnd: "17:00",
  defaultInspectionDurationMinutes: 15,
  defaultTravelMinutes: 30,
  remoteInspectionsDoNotNeedTravel: true,
  scheduledStartTimeIsFixedWhenPresent: true,
  allListedInspectorsAvailableUnlessMarkedAbsent: true,
  currentAssignmentsAreComparisonOnly: true,
  deriveDistrictFromParcelPrefix: false,
  workingDays: "Monday–Friday",
  nextAvailableSearchBusinessDays: 5,
  holidayCalendar: null,
  futureAvailabilityIsProposalPendingApproval: true,
  noAccelaUpdateOrApplicantMessage: true,
  travelSimulation: P2_TRAVEL_SIMULATION,
  travelWithinShiftOnly: true,
  // The office address and parcel are configurable and not yet supplied; they are never invented.
  startLocation: {
    description: "Inspector office (start of each working day)",
    address: null,
    parcelNumber: null,
    note: "Office address/parcel not yet supplied by the client. Until it is configured, the first trip of the day uses the POC simulator's start-of-day travel.",
  },
  inspectionPriority: "No priority order: all inspections are treated equally.",
  outOfDistrictRule: "Never assign another district automatically. Without a safe in-district option in the scheduling window, leave the inspection Unassigned and highlight it to the supervisor with reason and evidence.",
};
