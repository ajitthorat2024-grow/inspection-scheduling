import type { Inspector } from "@/types";

export interface InspectorCapacity {
  assignedMinutes: number;
  travelMinutes: number;
  maxDailyMinutes: number;
  remainingMinutes: number;
  utilization: number;
  withinCapacity: boolean;
}

/** Pure derived-metrics read of an already-computed Inspector record. */
export function calculateInspectorCapacity(
  inspector: Inspector,
): InspectorCapacity {
  const busyMinutes = inspector.assignedMinutes + inspector.travelMinutes;
  return {
    assignedMinutes: inspector.assignedMinutes,
    travelMinutes: inspector.travelMinutes,
    maxDailyMinutes: inspector.maxDailyMinutes,
    remainingMinutes: inspector.maxDailyMinutes - busyMinutes,
    utilization: inspector.utilization,
    withinCapacity: busyMinutes <= inspector.maxDailyMinutes,
  };
}
