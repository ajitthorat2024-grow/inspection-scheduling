import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Activity,
  CalendarDays,
  Map as MapIcon,
  Users,
  TriangleAlert,
  BarChart3,
  Compass,
  Plug,
  Smartphone,
  Sparkles,
  Bot,
} from "lucide-react";

export interface NavItemConfig {
  label: string;
  href: string;
  icon: LucideIcon;
}

export const PRIMARY_NAV_ITEMS: NavItemConfig[] = [
  { label: "Overview", href: "/overview", icon: LayoutDashboard },
  { label: "Live operations", href: "/operations", icon: Activity },
  { label: "Schedule", href: "/schedule", icon: CalendarDays },
  { label: "Map", href: "/map", icon: MapIcon },
  { label: "Inspectors", href: "/inspectors", icon: Users },
  { label: "Exceptions", href: "/exceptions", icon: TriangleAlert },
  { label: "Analytics", href: "/analytics", icon: BarChart3 },
  { label: "Mobile inspector", href: "/mobile/inspector", icon: Smartphone },
  { label: "AI capabilities", href: "/ai-capabilities", icon: Sparkles },
  { label: "How it works", href: "/how-it-works", icon: Compass },
];

export const PINNED_NAV_ITEM: NavItemConfig = {
  label: "Integration status",
  href: "/integrations",
  icon: Plug,
};

/**
 * Entry point into the separate P2 Foundry scheduling-agent POC (/p2). Kept
 * out of PRIMARY/ALL_NAV_ITEMS on purpose: /p2 has its own shell and is not
 * part of the synthetic demo's navigation or top-bar title lookup.
 */
export const P2_ENTRY_NAV_ITEM: NavItemConfig = {
  label: "P2 scheduling agent",
  href: "/p2",
  icon: Bot,
};

export const ALL_NAV_ITEMS: NavItemConfig[] = [
  ...PRIMARY_NAV_ITEMS,
  PINNED_NAV_ITEM,
];
