"use client";

import Link from "next/link";
import type { NavItemConfig } from "@/components/nav-items";

interface NavItemProps {
  item: NavItemConfig;
  active: boolean;
}

export function NavItem({ item, active }: NavItemProps) {
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={[
        "relative flex h-10 items-center gap-3 rounded-lg px-2.5 mx-3 text-sm font-medium transition-colors",
        active
          ? "bg-nav-selected text-white"
          : "text-[#B8C8D8] hover:bg-nav-hover hover:text-white",
      ].join(" ")}
    >
      {active && (
        <span className="absolute left-0 top-1 bottom-1 w-[3px] rounded-full bg-focus" />
      )}
      <Icon size={18} strokeWidth={1.75} className="shrink-0" />
      <span className="hidden xl:inline truncate">{item.label}</span>
    </Link>
  );
}
