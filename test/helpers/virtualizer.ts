import { importFresh, type ModuleReplacer } from "./module-replacer";

const MEASURED_ROW_HEIGHT = 40;

/**
 * happy-dom has no layout, so @tanstack/react-virtual would render no rows.
 * This makes every scroll element measure 1200×2000 and every row 40px, and
 * records scroll requests. Rows need a height: rows that all measure 0 share
 * one offset, and a long list then skips its first rows.
 */
export async function installMeasuredVirtualizer(replacer: ModuleReplacer, scrollOffsets: number[] = []): Promise<void> {
  const virtual = await import("@tanstack/react-virtual");
  const useRealVirtualizer = virtual.useVirtualizer;
  await replacer.replace("@tanstack/react-virtual", {
    ...virtual,
    useVirtualizer: (options: Parameters<typeof virtual.useVirtualizer>[0]) => useRealVirtualizer({
      ...options,
      initialRect: { width: 1200, height: 2000 },
      measureElement: () => MEASURED_ROW_HEIGHT,
      observeElementRect: (_instance, callback) => {
        callback({ width: 1200, height: 2000 });
        return () => {};
      },
      scrollToFn: (offset) => {
        scrollOffsets.push(offset);
      },
    }),
  });
}

/** BookmarksContent loads open tabs when it mounts; tests have no tabs API. */
export async function installQuietTabsStore(replacer: ModuleReplacer): Promise<void> {
  const tabs = await importFresh<typeof import("@/store/tabs-store")>("store/tabs-store.ts");
  tabs.useTabsStore.setState({ loadTabs: async () => {} });
  await replacer.replace("@/store/tabs-store", tabs);
}

/** Views with a sponsored card refresh the ads when they mount; tests must never reach the ads API. */
export async function installQuietAdsStore(
  replacer: ModuleReplacer,
): Promise<typeof import("@/store/ads-store").useAdsStore> {
  const ads = await importFresh<typeof import("@/store/ads-store")>("store/ads-store.ts");
  ads.useAdsStore.setState({ ensureFresh: () => {} });
  await replacer.replace("@/store/ads-store", ads);
  return ads.useAdsStore;
}
