import { Suspense, type ReactNode } from "react";
import { P2Navigation } from "@/features/p2/P2Navigation";

/**
 * Separate shell for the P2 POC. Deliberately does not reuse the demo's
 * TopBar: that one carries the synthetic-data badge, demo scenarios menu,
 * and Accela sync indicator, none of which belong in P2.
 */
export function P2Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-screen bg-canvas">
      {/* The nav reads the query string (selected date and proposal). */}
      <Suspense fallback={<nav className="h-full w-16 xl:w-56 shrink-0 bg-nav-bg" />}>
        <P2Navigation />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-4 border-b border-border bg-surface px-5">
          <span className="text-body-strong text-text-primary">P2 Agent Inspection scheduling POC - Supervisor Portal</span>
        </header>
        <main className="flex-1 overflow-y-auto px-6 py-5 min-[1600px]:px-8">{children}</main>
      </div>
    </div>
  );
}
