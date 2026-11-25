import { useDroppable } from "@dnd-kit/core";
import { Link, useLocation } from "react-router-dom";
import { Archive, Heart, Monitor, Trash2, type LucideIcon } from "lucide-react";
import { useTabsDndContext } from "@/components/dashboard/tabs-dnd-provider";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { useTranslation } from "@/hooks/use-translation";
import { sidebarNavDropId, type SidebarNavTarget } from "@/lib/drop-ids";
import { cn } from "@/lib/utils";
import { SIDEBAR_DROP_HIGHLIGHT } from "./droppable-zone";

interface NavItem {
  icon: LucideIcon;
  labelKey: string;
  href: string;
  /** Bookmarks can be dropped on this row; null when it is only a link. */
  dropTarget: SidebarNavTarget | null;
}

const NAV_ITEMS: readonly NavItem[] = [
  { icon: Monitor, labelKey: "sidebar_navOpenTabs", href: "/tabs", dropTarget: null },
  { icon: Heart, labelKey: "sidebar_navFavorites", href: "/favorites", dropTarget: "favorites" },
  { icon: Archive, labelKey: "sidebar_navArchive", href: "/archive", dropTarget: "archive" },
  { icon: Trash2, labelKey: "sidebar_navTrash", href: "/trash", dropTarget: "trash" },
];

interface NavRowProps {
  item: NavItem;
  active: boolean;
}

function NavLink({ item, active, accepting }: NavRowProps & { accepting: boolean }) {
  const { t } = useTranslation();
  return (
    <SidebarMenuButton asChild isActive={active} className="h-8">
      <Link to={item.href}>
        <item.icon className={cn("size-4 transition-colors duration-[120ms]", accepting && "text-selection")} />
        <span className="text-sm">{t(item.labelKey)}</span>
      </Link>
    </SidebarMenuButton>
  );
}

/**
 * Favorites, Archive and Trash take dropped bookmarks. While a bookmark is
 * dragged their icons turn to the selection colour, so they read as targets
 * from the start; the row under the pointer is highlighted when releasing
 * there would change data.
 */
function DroppableNavRow({ item, active, target }: NavRowProps & { target: SidebarNavTarget }) {
  const dropId = sidebarNavDropId(target);
  const { setNodeRef } = useDroppable({ id: dropId });
  const { activeData, highlightedDropId } = useTabsDndContext();
  return (
    <SidebarMenuItem
      ref={setNodeRef}
      data-nav-item={item.href}
      data-drop-target={dropId}
      className={cn("rounded-md transition-colors duration-[120ms]", highlightedDropId === dropId && SIDEBAR_DROP_HIGHLIGHT)}
    >
      <NavLink item={item} active={active} accepting={activeData?.type === "bookmark"} />
    </SidebarMenuItem>
  );
}

/** The four page links that stay below the sidebar's scrolling lists. */
export function SidebarNav() {
  const { t } = useTranslation();
  const { pathname } = useLocation();

  return (
    <nav aria-label={t("sidebar_navLabel")}>
      <SidebarMenu>
        {NAV_ITEMS.map((item) => (
          item.dropTarget === null ? (
            <SidebarMenuItem key={item.href} data-nav-item={item.href}>
              <NavLink item={item} active={pathname === item.href} accepting={false} />
            </SidebarMenuItem>
          ) : (
            <DroppableNavRow key={item.href} item={item} active={pathname === item.href} target={item.dropTarget} />
          )
        ))}
      </SidebarMenu>
    </nav>
  );
}
