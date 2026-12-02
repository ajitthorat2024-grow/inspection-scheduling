export interface ScoreBreakdown {
  skillCompatibility: number;
  districtPreference: number;
  availableCapacity: number;
  travelProximity: number;
  serviceWindowCompatibility: number;
  continuity: number;
  total: number;
}

export interface AssignmentChange {
  inspectionId: string;
  previousInspectorId: string | null;
  newInspectorId: string | null;
  windowPreserved: boolean;
  addedTravelMinutes: number;
  addedTravelMiles: number;
  score: ScoreBreakdown | null;
  reasons: string[];
}

export interface StrategyImpact {
  sameDayCompleted: number;
  totalAffected: number;
  windowsPreserved: number;
  rescheduled: number;
  unresolved: number;
  totalAddedTravelMinutes: number;
  totalAddedTravelMiles: number;
  inspectorsChanged: number;
  inspectorsAboveUtilizationThreshold: number;
  overtimeRiskCount: number;
}

export type RecoveryStrategyId = "strategy-a" | "strategy-b" | "strategy-c";

export interface RecoveryStrategy {
  id: RecoveryStrategyId;
  label: string;
  objective: string;
  assignments: AssignmentChange[];
  impact: StrategyImpact;
}
