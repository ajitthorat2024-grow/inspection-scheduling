import type { P2PocAssumptions } from "@/types/p2";

/** The POC travel-time simulation settings, as the supervisor sees them. */
export function describeTravelSimulation(a: P2PocAssumptions): { label: string; value: string }[] {
  const t = a.travelSimulation;
  if (!t) return [{ label: "Physical travel", value: `${a.defaultTravelMinutes} minutes before each physical inspection` }];
  return [
    { label: "Travel time", value: `POC simulation (${t.version}) — not live routing, GPS, maps or traffic` },
    { label: "Remote / LRI travel", value: `${t.remoteLriMinutes} minutes` },
    { label: "Same inspector, same parcel, back to back", value: `${t.sameParcelConsecutiveMinutes} minutes` },
    { label: "Other physical travel", value: `${t.minPhysicalMinutes}–${t.maxPhysicalMinutes} minutes` },
    { label: "Distribution", value: `Normal, mean ${t.meanMinutes} minutes (standard deviation ${t.standardDeviationMinutes})` },
  ];
}

/** Plain-English rows for the README §5 assumptions table, read from the stored assumptions. */
export function describeAssumptions(a: P2PocAssumptions): { label: string; value: string }[] {
  return [
    { label: "Shift", value: `${a.shiftStart}–${a.shiftEnd}` },
    { label: "Default inspection duration", value: `${a.defaultInspectionDurationMinutes} minutes` },
    ...describeTravelSimulation(a),
    {
      label: "Remote / LRI inspection",
      value: a.remoteInspectionsDoNotNeedTravel ? "0 travel minutes when identifiable from supplied data" : "Travel applies",
    },
    { label: "Scheduled start time", value: a.scheduledStartTimeIsFixedWhenPresent ? "Fixed when present in the input" : "Not fixed" },
    {
      label: "Inspector availability",
      value: a.allListedInspectorsAvailableUnlessMarkedAbsent ? "Available unless marked absent in the POC" : "Not assumed",
    },
    {
      label: "Current assignment",
      value: a.currentAssignmentsAreComparisonOnly ? "Comparison baseline only; not the starting schedule" : "Used as starting schedule",
    },
    { label: "Working days", value: `${a.workingDays ?? "Monday–Friday"}; Saturday and Sunday excluded` },
    { label: "Holidays", value: a.holidayCalendar ? a.holidayCalendar : "No holiday calendar in this POC" },
    {
      label: "Next available day",
      value: `If no safe slot today, the agent searches the next ${a.nextAvailableSearchBusinessDays ?? 5} business days for the earliest safe slot`,
    },
    { label: "Future availability", value: "POC proposed availability, pending supervisor approval" },
    { label: "External systems", value: "No Accela update and no automatic applicant message" },
    {
      label: "Missing district",
      value: a.deriveDistrictFromParcelPrefix
        ? "Derived from parcel-number prefix"
        : "Mark unresolved; do not derive from parcel-number prefix",
    },
  ];
}
