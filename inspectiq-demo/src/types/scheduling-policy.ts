/**
 * Weights for the future deterministic assignment-scoring engine
 * (MASTER_BUILD_PROMPT.md §22). This is data only — no scoring function is
 * implemented until the recovery-engine milestone.
 */
export interface DemoSchedulingPolicy {
  id: string;
  label: string;
  version: string;
  weights: {
    skillCompatibility: number;
    districtPreference: number;
    availableCapacity: number;
    travelProximity: number;
    serviceWindowCompatibility: number;
    continuity: number;
  };
}
