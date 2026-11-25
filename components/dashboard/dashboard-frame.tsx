import { Outlet } from "react-router-dom";
import { BookmarksToolbar } from "@/components/dashboard/bookmarks-toolbar";
import { TabsRail } from "@/components/dashboard/tabs-rail";
import { DashboardTopBar } from "@/components/dashboard/top-bar";

/**
 * Everything to the right of the sidebar: the centre column and the tabs rail,
 * on the canvas colour, without frames. The bars stay put and the route's page
 * scrolls under them. `h-svh` keeps the height definite for the page's scroller.
 */
export function DashboardFrame() {
  return (
    <div data-dashboard-frame="" className="flex h-svh min-w-0 flex-1 overflow-hidden bg-canvas">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden border-l">
        <DashboardTopBar />
        <BookmarksToolbar />
        <Outlet />
      </div>
      <TabsRail />
    </div>
  );
}
