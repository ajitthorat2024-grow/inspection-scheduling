import type { DemoSchedulingPolicy } from "@/types";

/**
 * MASTER_BUILD_PROMPT.md §22. Labeled clearly as a demo policy, not official
 * county policy. The scoring engine that consumes these weights is built in
 * a later milestone — this module only defines the configuration.
 */
export const DEMO_SCHEDULING_POLICY: DemoSchedulingPolicy = {
  id: "demo-scheduling-policy",
  label: "Demo scheduling policy",
  version: "1.0",
  weights: {
    skillCompatibility: 30,
    districtPreference: 15,
    availableCapacity: 20,
    travelProximity: 20,
    serviceWindowCompatibility: 10,
    continuity: 5,
  },
};

export function getPolicyWeightTotal(policy: DemoSchedulingPolicy): number {
  return Object.values(policy.weights).reduce((sum, weight) => sum + weight, 0);
}
