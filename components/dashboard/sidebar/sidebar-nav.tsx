import { Link, useLocation } from "react-router-dom";
import { Archive, Heart, Monitor, Trash2 } from "lucide-react";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { useTranslation } from "@/hooks/use-translation";

const NAV_ITEMS = [
  { icon: Monitor, labelKey: "sidebar_navOpenTabs", href: "/tabs" },
  { icon: Heart, labelKey: "sidebar_navFavorites", href: "/favorites" },
  { icon: Archive, labelKey: "sidebar_navArchive", href: "/archive" },
  { icon: Trash2, labelKey: "sidebar_navTrash", href: "/trash" },
] as const;

/** The four page links that stay below the sidebar's scrolling lists. */
export function SidebarNav() {
  const { t } = useTranslation();
  const { pathname } = useLocation();

  return (
    <nav aria-label={t("sidebar_navLabel")}>
      <SidebarMenu>
        {NAV_ITEMS.map((item) => (
          <SidebarMenuItem key={item.href} data-nav-item={item.href}>
            <SidebarMenuButton asChild isActive={pathname === item.href} className="h-8">
              <Link to={item.href}>
                <item.icon className="size-4" />
                <span className="text-sm">{t(item.labelKey)}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </nav>
  );
}
