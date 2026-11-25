/**
 * The message key of a route's title. The library ("/") has none: its title is
 * the selected collection's name.
 */
export function routeTitleKey(pathname: string): string | null {
  if (pathname === "/favorites") {
    return "sidebar_navFavorites";
  }
  if (pathname === "/archive") {
    return "sidebar_navArchive";
  }
  if (pathname === "/trash") {
    return "sidebar_navTrash";
  }
  if (pathname === "/tabs") {
    return "sidebar_navOpenTabs";
  }
  if (pathname.startsWith("/groups/")) {
    return "topBar_titleGroup";
  }
  return null;
}

/** The routes that list bookmarks with the shared cards: they have the toolbar and report a count. */
export function isBookmarkListRoute(pathname: string): boolean {
  return pathname === "/" || pathname === "/favorites";
}
