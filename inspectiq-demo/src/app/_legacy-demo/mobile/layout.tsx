import type { ReactNode } from "react";
import { CosmosHydrator } from "@/components/CosmosHydrator";

/** Loads the demo's Cosmos state for the mobile inspector routes — scoped here
 *  (and in the desktop layout) rather than the root so /p2 never hydrates it. */
export default function MobileLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <CosmosHydrator />
      {children}
    </>
  );
}
