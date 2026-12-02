import { INSPECTIONS } from "@/data/inspections";
import { INSPECTORS } from "@/data/inspectors";
import { getInspectionType } from "@/data/inspection-types";
import { calculateTravelTime } from "@/lib/routing/calculate-travel-time";
import { formatClockTime, formatDuration, formatMiles } from "@/lib/format";
import type { Inspection, InspectionStatus } from "@/types";

export const MOBILE_INSPECTOR_ID = "inspector-daniel-brooks";

export interface MobileRouteStop {
  inspectionId: string;
  sequence: number;
  time: string;
  windowLabel: string;
  inspectionTypeName: string;
  permitNumber: string;
  address: string;
  status: InspectionStatus;
  isReassigned: boolean;
  travelMinutesFromPrevious: number | null;
}

export interface MobileHomeData {
  inspectorName: string;
  totalStops: number;
  completedCount: number;
  remainingCount: number;
  milesRemainingLabel: string;
  estimatedFinishLabel: string;
  nextStop: MobileRouteStop | null;
  nextStopApplicant: string | null;
  nextStopTravelLabel: string;
  remainingStops: MobileRouteStop[];
  routeUpdated: boolean;
  addedStopCount: number;
}

function buildStops(inspections: Inspection[]): MobileRouteStop[] {
  const assigned = [...inspections.filter((i) => i.assignedInspector === MOBILE_INSPECTOR_ID)].sort(
    (a, b) => Date.parse(a.serviceWindowStart) - Date.parse(b.serviceWindowStart),
  );

  return assigned.map((inspection, index) => {
    const type = getInspectionType(inspection.inspectionType);
    const original = INSPECTIONS.find((i) => i.id === inspection.id);
    const previous = assigned[index - 1];
    return {
      inspectionId: inspection.id,
      sequence: index + 1,
      time: formatClockTime(inspection.serviceWindowStart),
      windowLabel: `${formatClockTime(inspection.serviceWindowStart)}–${formatClockTime(inspection.serviceWindowEnd)}`,
      inspectionTypeName: type.name,
      permitNumber: inspection.permitNumber,
      address: inspection.address,
      status: inspection.status,
      isReassigned: Boolean(original && original.assignedInspector !== MOBILE_INSPECTOR_ID),
      travelMinutesFromPrevious: previous
        ? calculateTravelTime(
            { latitude: previous.latitude, longitude: previous.longitude },
            { latitude: inspection.latitude, longitude: inspection.longitude },
          ).minutes
        : null,
    };
  });
}

export function getMobileHomeData(inspections: Inspection[] = INSPECTIONS): MobileHomeData {
  const inspector = INSPECTORS.find((i) => i.id === MOBILE_INSPECTOR_ID)!;
  const stops = buildStops(inspections);
  const completed = stops.filter((s) => s.status === "Completed");
  const remaining = stops.filter((s) => s.status !== "Completed");
  const nextStop = remaining[0] ?? null;

  const assignedInspections = inspections.filter((i) => i.assignedInspector === MOBILE_INSPECTOR_ID);
  const remainingMiles = remaining.reduce((sum, stop, index) => {
    if (index === 0) return sum;
    const prev = assignedInspections.find((i) => i.id === remaining[index - 1].inspectionId);
    const curr = assignedInspections.find((i) => i.id === stop.inspectionId);
    if (!prev || !curr) return sum;
    return (
      sum +
      calculateTravelTime(
        { latitude: prev.latitude, longitude: prev.longitude },
        { latitude: curr.latitude, longitude: curr.longitude },
      ).miles
    );
  }, 0);

  const lastStop = remaining[remaining.length - 1];
  const estimatedFinishLabel = lastStop
    ? formatClockTime(assignedInspections.find((i) => i.id === lastStop.inspectionId)!.serviceWindowEnd)
    : "—";

  const addedStops = stops.filter((s) => s.isReassigned);
  const nextStopInspection = nextStop
    ? assignedInspections.find((i) => i.id === nextStop.inspectionId)
    : undefined;
  const nextStopTravel = nextStopInspection
    ? calculateTravelTime(inspector.currentLocation, {
        latitude: nextStopInspection.latitude,
        longitude: nextStopInspection.longitude,
      })
    : null;

  return {
    inspectorName: inspector.name,
    totalStops: stops.length,
    completedCount: completed.length,
    remainingCount: remaining.length,
    milesRemainingLabel: formatMiles(Math.round(remainingMiles * 10) / 10),
    estimatedFinishLabel: `Est. finish ${estimatedFinishLabel}`,
    nextStop,
    nextStopApplicant: nextStopInspection?.applicant ?? null,
    nextStopTravelLabel: nextStopTravel ? `${formatDuration(nextStopTravel.minutes)} · ${formatMiles(nextStopTravel.miles)}` : "",
    remainingStops: remaining.slice(1),
    routeUpdated: addedStops.length > 0,
    addedStopCount: addedStops.length,
  };
}

// --- Mobile Inspection Task (Screen 19) ---

export interface ChecklistItem {
  id: string;
  section: string;
  label: string;
  required: boolean;
}

export const CHECKLIST_SECTIONS: ChecklistItem[] = [
  { id: "site-accessible", section: "Site readiness", label: "Site is accessible", required: true },
  { id: "hazards-clear", section: "Site readiness", label: "No visible safety hazards", required: false },
  { id: "permit-posted", section: "Plans and permit", label: "Permit is posted", required: true },
  { id: "plans-available", section: "Plans and permit", label: "Approved plans are available", required: true },
  { id: "footing-width", section: "Foundation requirements", label: "Footing width meets plan", required: true },
  { id: "depth-meets-plan", section: "Foundation requirements", label: "Depth meets plan", required: true },
  { id: "reinforcement", section: "Foundation requirements", label: "Reinforcement is installed", required: true },
  { id: "setbacks", section: "Foundation requirements", label: "Setbacks are verified", required: true },
  { id: "photos", section: "Evidence", label: "Required photos are attached", required: true },
  { id: "notes-complete", section: "Notes", label: "Field notes recorded", required: false },
];

export interface MobileTaskData {
  inspection: Inspection;
  inspectionTypeName: string;
}

export function getMobileTaskData(inspectionId: string, inspections: Inspection[] = INSPECTIONS): MobileTaskData | undefined {
  const inspection = inspections.find((i) => i.id === inspectionId);
  if (!inspection) return undefined;
  return { inspection, inspectionTypeName: getInspectionType(inspection.inspectionType).name };
}
