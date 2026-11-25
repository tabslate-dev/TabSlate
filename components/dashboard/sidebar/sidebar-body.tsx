import type * as React from "react";
import { SidebarContent } from "@/components/ui/sidebar";

interface SidebarBodyProps {
  /** The lists that scroll: collections, saved groups, tags. */
  children: React.ReactNode;
  /** Rows that stay below the lists instead of scrolling with them. */
  pinned: React.ReactNode;
  /** Height in px of the floating quota and sync overlay that the pinned rows must clear. */
  reserve: number;
}

/**
 * The sidebar between the profile header and the floating quota overlay:
 * lists that scroll, then rows pinned under them.
 *
 * In a window under 640px tall the pinned rows would leave the lists almost
 * no room, so the `short` variant turns the whole body into one scroll
 * container and the rows scroll at the end of the lists.
 */
export function SidebarBody({ children, pinned, reserve }: SidebarBodyProps) {
  return (
    <div data-slot="sidebar-body" className="flex min-h-0 flex-1 flex-col short:overflow-auto">
      <SidebarContent className="px-3 pt-3 pb-3 short:flex-none short:overflow-visible">
        {children}
      </SidebarContent>
      <div
        data-slot="sidebar-pinned"
        className="shrink-0 border-t border-sidebar-border px-3 pt-1.5"
        style={{ paddingBottom: reserve }}
      >
        {pinned}
      </div>
    </div>
  );
}
