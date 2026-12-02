"use client";

import { useEffect } from "react";
import { useScenarioStore } from "@/data/scenario-state";

/** Mounted in the desktop and mobile layouts (not the root, so the isolated
 *  /p2 POC never loads it) so those routes load real inspector/inspection
 *  state from Cosmos on first paint, instead of only ever showing the static
 *  seed data. Renders nothing. */
export function CosmosHydrator() {
  const hydrated = useScenarioStore((s) => s.hydrated);
  const hydrate = useScenarioStore((s) => s.hydrate);

  useEffect(() => {
    if (!hydrated) hydrate();
  }, [hydrated, hydrate]);

  return null;
}
