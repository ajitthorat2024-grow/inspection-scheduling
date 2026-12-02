import type { P2TravelType } from "@/types/p2";

/** Display text for a saved trip's travel type (shared by the calendar, the export and the simulator). */
export const TRAVEL_TYPE_LABELS: Record<P2TravelType, string> = {
  remote_lri: "Remote/LRI — no travel",
  same_parcel: "Same parcel — no travel required",
  simulated: "POC simulated travel",
};

/** Calendar wording for a simulated trip. */
export const ESTIMATED_TRAVEL_LABEL = "Estimated travel — POC simulation";
