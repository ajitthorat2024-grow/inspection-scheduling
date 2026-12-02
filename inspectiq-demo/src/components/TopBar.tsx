"use client";

import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { ALL_NAV_ITEMS } from "@/components/nav-items";
import { EnvironmentBadge } from "@/components/EnvironmentBadge";
import { SyncIndicator } from "@/components/SyncIndicator";
import { DemoScenariosMenu } from "@/components/DemoScenariosMenu";

export function TopBar() {
  const pathname = usePathname();
  const current = ALL_NAV_ITEMS.find((item) => pathname.startsWith(item.href));

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-surface px-5">
      <div className="flex items-center gap-4">
        <span className="text-body-strong text-text-primary">
          {current?.label ?? "InspectIQ"}
        </span>
        <EnvironmentBadge />
      </div>

      <div className="flex items-center gap-4">
        <SyncIndicator />

        <button
          type="button"
          aria-label="Notifications"
          title="Notifications"
          className="flex h-8 w-8 items-center justify-center rounded-md text-text-secondary hover:bg-surface-subtle"
        >
          <Bell size={16} strokeWidth={1.75} />
        </button>

        <DemoScenariosMenu />

        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-selected text-[11px] font-[650] text-primary">
            SM
          </div>
          <span className="hidden lg:inline text-body-strong text-text-primary">
            Sarah Mitchell
          </span>
        </div>
      </div>
    </header>
  );
}
