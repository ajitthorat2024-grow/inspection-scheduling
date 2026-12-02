import type { ReactNode } from "react";
import { SideNavigation } from "@/components/SideNavigation";
import { TopBar } from "@/components/TopBar";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-screen bg-canvas">
      <SideNavigation />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main className="flex-1 overflow-y-auto px-6 py-5 min-[1600px]:px-8">{children}</main>
      </div>
    </div>
  );
}
