import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { CosmosHydrator } from "@/components/CosmosHydrator";

export default function DesktopLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <CosmosHydrator />
      <AppShell>{children}</AppShell>
    </>
  );
}
