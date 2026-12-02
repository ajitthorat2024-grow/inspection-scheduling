import type { ReactNode } from "react";

interface StickyFooterLayoutProps {
  children: ReactNode;
  footer: ReactNode;
  footerHeightPx?: number;
}

/**
 * Cancels AppShell's page gutters so a decision/action bar can sit flush at
 * the bottom of the viewport, while the content area above it scrolls
 * independently with its own padding re-applied.
 */
export function StickyFooterLayout({ children, footer, footerHeightPx = 72 }: StickyFooterLayoutProps) {
  return (
    <div className="-mx-6 -my-5 flex h-[calc(100vh-56px)] flex-col overflow-hidden min-[1600px]:-mx-8">
      <div className="flex-1 overflow-y-auto px-6 py-5 min-[1600px]:px-8">{children}</div>
      <div
        className="flex shrink-0 items-center justify-between border-t border-border bg-surface px-6 min-[1600px]:px-8"
        style={{ height: footerHeightPx }}
      >
        {footer}
      </div>
    </div>
  );
}
