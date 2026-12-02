"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { ClipboardCheck, Menu, RefreshCw, WifiOff } from "lucide-react";

interface MobileShellProps {
  title: string;
  children: ReactNode;
  activeTab?: "route" | "tasks" | "updates" | "profile";
}

const TABS: { id: "route" | "tasks" | "updates" | "profile"; label: string }[] = [
  { id: "route", label: "Route" },
  { id: "tasks", label: "Tasks" },
  { id: "updates", label: "Updates" },
  { id: "profile", label: "Profile" },
];

function subscribeToNetworkStatus(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getNetworkStatusSnapshot(): boolean {
  return navigator.onLine;
}

/** Always "online" on the server, so the server-rendered HTML matches the
 *  client's first paint exactly — useSyncExternalStore then hands the real
 *  navigator.onLine value to the client on the next render, avoiding the
 *  hydration mismatch a plain useState+useEffect version produces whenever
 *  the browser's actual network state differs from the SSR default. */
function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribeToNetworkStatus, getNetworkStatusSnapshot, () => true);
}

export function MobileShell({ title, children, activeTab }: MobileShellProps) {
  const online = useOnlineStatus();

  return (
    <div className="flex min-h-screen justify-center bg-[#EDF1F5]">
      <div className="flex w-full max-w-[390px] flex-col bg-canvas" style={{ minHeight: "100dvh" }}>
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-surface px-4">
          <ClipboardCheck size={20} strokeWidth={1.75} className="text-primary" />
          <span className="text-body-strong text-text-primary">{title}</span>
          <div className="flex items-center gap-2">
            <RefreshCw size={16} strokeWidth={1.75} className="text-text-secondary" />
            <Menu size={18} strokeWidth={1.75} className="text-text-secondary" />
          </div>
        </header>

        {!online && (
          <div className="flex h-9 shrink-0 items-center gap-2 bg-warning-bg px-4 text-metadata font-[650] text-warning">
            <WifiOff size={14} strokeWidth={2} />
            Offline · Showing last synced route
          </div>
        )}

        <main className="flex-1 overflow-y-auto pb-4">{children}</main>

        {activeTab && (
          <nav className="flex h-16 shrink-0 items-center justify-around border-t border-border bg-surface">
            {TABS.map((tab) =>
              tab.id === "route" ? (
                <Link
                  key={tab.id}
                  href="/mobile/inspector"
                  className={`flex flex-col items-center gap-0.5 text-[11px] font-[650] ${
                    activeTab === tab.id ? "text-primary" : "text-text-muted"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${activeTab === tab.id ? "bg-primary" : "bg-transparent"}`} />
                  {tab.label}
                </Link>
              ) : (
                <span
                  key={tab.id}
                  title="Coming in a later milestone"
                  className="flex cursor-not-allowed flex-col items-center gap-0.5 text-[11px] font-[650] text-text-muted opacity-50"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-transparent" />
                  {tab.label}
                </span>
              ),
            )}
          </nav>
        )}
      </div>
    </div>
  );
}
