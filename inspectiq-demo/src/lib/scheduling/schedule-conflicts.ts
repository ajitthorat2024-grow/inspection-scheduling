import type { Inspection } from "@/types";

export interface ScheduleConflict {
  inspectionA: Inspection;
  inspectionB: Inspection;
}

export function doWindowsOverlap(a: Inspection, b: Inspection): boolean {
  const aStart = Date.parse(a.serviceWindowStart);
  const aEnd = Date.parse(a.serviceWindowEnd);
  const bStart = Date.parse(b.serviceWindowStart);
  const bEnd = Date.parse(b.serviceWindowEnd);
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Finds double-booked (overlapping service window) pairs among the given
 * inspector's assigned inspections. An empty result means the inspector's
 * schedule has no invalid overlaps.
 */
export function findOverlappingAssignments(
  inspectorId: string,
  inspections: Inspection[],
): ScheduleConflict[] {
  const assigned = inspections.filter(
    (inspection) => inspection.assignedInspector === inspectorId,
  );

  const conflicts: ScheduleConflict[] = [];
  for (let i = 0; i < assigned.length; i += 1) {
    for (let j = i + 1; j < assigned.length; j += 1) {
      if (doWindowsOverlap(assigned[i], assigned[j])) {
        conflicts.push({ inspectionA: assigned[i], inspectionB: assigned[j] });
      }
    }
  }
  return conflicts;
}
