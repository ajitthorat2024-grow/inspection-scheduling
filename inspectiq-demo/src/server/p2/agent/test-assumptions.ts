import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import type { P2PocAssumptions } from "@/types/p2";

/**
 * Test fixture: assumptions of a run started before the POC travel simulator.
 * Such runs keep their original (agent-reserved) travel, so tests about overlap,
 * absence recovery, next-business-day scheduling and approval can use simple
 * fixed travel values. Travel simulation itself is covered in travel.test.ts.
 */
export const PRE_SIMULATION_ASSUMPTIONS: P2PocAssumptions = (() => {
  const copy: P2PocAssumptions = { ...P2_POC_ASSUMPTIONS };
  delete copy.travelSimulation;
  return copy;
})();
