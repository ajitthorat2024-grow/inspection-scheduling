"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { AlertTriangle, Bot, CalendarDays, ListChecks, History, LayoutDashboard, Users } from "lucide-react";
import { NavItem } from "@/components/NavItem";
import type { NavItemConfig } from "@/components/nav-items";
import { INTERVENTION_PAGE_ENABLED } from "@/features/p2/interventions";

export const P2_NAV_ITEMS: NavItemConfig[] = [
  { label: "Dashboard", href: "/p2", icon: LayoutDashboard },
  { label: "Schedule", href: "/p2/schedule", icon: ListChecks },
  ...(INTERVENTION_PAGE_ENABLED ? [{ label: "Intervention Required", href: "/p2/interventions", icon: AlertTriangle }] : []),
  { label: "Calendar", href: "/p2/calendar", icon: CalendarDays },
  { label: "History & approval", href: "/p2/history", icon: History },
  { label: "Inspectors", href: "/p2/inspectors", icon: Users },
];

export function P2Navigation() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Keep only the selected date when moving between screens: each screen opens on the current proposal
  // (never a stale one picked earlier). A specific proposal is opened from History.
  const query = new URLSearchParams();
  for (const key of ["date"]) {
    const value = searchParams.get(key);
    if (value) query.set(key, value);
  }
  const suffix = query.size ? `?${query.toString()}` : "";

  return (
    <nav className="flex h-full w-16 xl:w-56 shrink-0 flex-col bg-nav-bg">
      <div className="flex h-[72px] shrink-0 items-center gap-2 px-5">
        <Bot size={28} strokeWidth={1.75} className="shrink-0 text-white" />
        <div className="hidden xl:block leading-tight">
          <div className="text-[17px] font-[650] text-white">P2 Agent</div>
          <div className="text-[11px] text-[#B8C8D8]">Inspection scheduling POC</div>
        </div>
      </div>

      <div className="mt-4 flex flex-1 flex-col gap-1 overflow-y-auto">
        {P2_NAV_ITEMS.map((item) => (
          <NavItem
            key={item.href}
            item={{ ...item, href: `${item.href}${suffix}` }}
            active={item.href === "/p2" ? pathname === "/p2" : pathname.startsWith(item.href)}
          />
        ))}
      </div>
    </nav>
  );
}
