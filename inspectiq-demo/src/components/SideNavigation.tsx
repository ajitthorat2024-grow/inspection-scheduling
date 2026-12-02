"use client";

import { usePathname } from "next/navigation";
import { ClipboardCheck } from "lucide-react";
import { NavItem } from "@/components/NavItem";
import { PRIMARY_NAV_ITEMS, PINNED_NAV_ITEM, P2_ENTRY_NAV_ITEM } from "@/components/nav-items";

export function SideNavigation() {
  const pathname = usePathname();

  return (
    <nav className="flex h-full w-16 xl:w-56 shrink-0 flex-col bg-nav-bg py-0">
      <div className="flex h-[72px] shrink-0 items-center gap-2 px-5">
        <ClipboardCheck size={28} strokeWidth={1.75} className="shrink-0 text-white" />
        <div className="hidden xl:block leading-tight">
          <div className="text-[17px] font-[650] text-white">InspectIQ</div>
          <div className="text-[11px] text-[#B8C8D8]">Inspection Operations</div>
        </div>
      </div>

      <div className="mt-4 flex flex-1 flex-col gap-1 overflow-y-auto">
        {PRIMARY_NAV_ITEMS.map((item) => (
          <NavItem key={item.href} item={item} active={pathname.startsWith(item.href)} />
        ))}
      </div>

      <div className="mb-4 flex flex-col gap-1 border-t border-white/10 pt-3">
        <NavItem item={P2_ENTRY_NAV_ITEM} active={false} />
        <NavItem
          item={PINNED_NAV_ITEM}
          active={pathname.startsWith(PINNED_NAV_ITEM.href)}
        />
        <div className="mx-3 mt-2 flex items-center gap-2 rounded-lg px-2.5 py-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-nav-hover text-[11px] font-[650] text-white">
            SM
          </div>
          <div className="hidden xl:block text-[13px] text-white truncate">
            Sarah Mitchell
          </div>
        </div>
      </div>
    </nav>
  );
}
