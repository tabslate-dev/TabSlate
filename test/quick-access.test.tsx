// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";
import { act, createElement } from "react";
import type { Ad } from "@/store/ads-store";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  render,
  rightClick,
  setupDom,
  teardownDom,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";
import { makeBookmark } from "./helpers/library-fixtures";
import { installQuietAdsStore } from "./helpers/virtualizer";

const replacer = createModuleReplacer();
const smartOpenUrl = mock(async (_url: string) => {});
const openInNewTab = mock(async (_url: string) => {});
const toggleFavorite = mock((_id: string) => {});
let app: AppModules;
let useAdsStore: typeof import("@/store/ads-store").useAdsStore;
let QuickAccess: typeof import("@/components/dashboard/content/quick-access").QuickAccess;
let pickSponsoredAd: typeof import("@/components/dashboard/content/sponsored-card").pickSponsoredAd;
let view: RenderResult | null = null;

const favorites = ["a", "b", "c", "d", "e", "f", "g", "h"].map((id) =>
  makeBookmark(id, { title: `${id.toUpperCase()} – The long name of ${id}`, isFavorite: true }),
);

function makeAd(id: string): Ad {
  return {
    id,
    title: `Ad ${id}`,
    description: `About ${id}`,
    badge: "AD",
    action: "Learn more",
    websiteUrl: `https://ads.example.com/${id}`,
    weight: 1,
    gradient: "from-blue-500/20 to-cyan-500/20",
    iconColor: "text-blue-500/80",
  };
}

const tiles = () => Array.from(document.querySelectorAll("[data-quick-access-id]"));

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  useAdsStore = await installQuietAdsStore(replacer);
  const realTabs = await importFresh<typeof import("@/lib/chrome/tabs")>("lib/chrome/tabs.ts");
  await replacer.replace("@/lib/chrome/tabs", { ...realTabs, smartOpenUrl, openInNewTab });
  ({ pickSponsoredAd } = await importFresh<typeof import("@/components/dashboard/content/sponsored-card")>(
    "components/dashboard/content/sponsored-card.tsx",
  ));
  ({ QuickAccess } = await importFresh<typeof import("@/components/dashboard/content/quick-access")>(
    "components/dashboard/content/quick-access.tsx",
  ));
});
afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});
beforeEach(() => {
  view?.unmount();
  view = null;
  smartOpenUrl.mockClear();
  openInNewTab.mockClear();
  toggleFavorite.mockClear();
  app.useBookmarksStore.setState({ toggleFavorite });
  act(() => useAdsStore.setState({ homepageAds: [] }));
});

test("shows as many favourites as fit, named by the start of their titles", () => {
  view = render(app, createElement(QuickAccess, { favorites, width: 400, narrow: false }));

  expect(tiles().map((tile) => tile.getAttribute("data-quick-access-id"))).toEqual(["a", "b", "c", "d", "e"]);
  const first = getBySelector('[data-quick-access-id="a"]');
  expect(first.textContent).toBe("A");
  expect(first.getAttribute("title")).toBe("A – The long name of a");
  expect(getBySelector("[data-quick-access]").getAttribute("aria-label")).toBe("quickAccess_label");
});

test("a tile opens its bookmark and is neither selectable nor a bookmark card", () => {
  view = render(app, createElement(QuickAccess, { favorites, width: 400, narrow: false }));

  click(getBySelector('[data-quick-access-id="b"]'));

  expect(smartOpenUrl).toHaveBeenCalledWith("https://example.com/b");
  expect(document.querySelector('[role="checkbox"]')).toBeNull();
  expect(document.querySelector("[data-bookmark-id]")).toBeNull();
});

test("right-click offers open, open in a new tab, edit and remove from favourites", async () => {
  view = render(app, createElement(QuickAccess, { favorites, width: 400, narrow: false }));
  await act(async () => {
    rightClick(getBySelector('[data-quick-access-id="c"]'));
  });

  const items = Array.from(document.querySelectorAll('[data-slot="context-menu-item"]')).map((item) => item.textContent?.trim());
  expect(items).toEqual(["bookmarkCard_openSmart", "bookmarkCard_openNewTab", "bookmarkCard_edit", "quickAccess_removeFavorite"]);

  click(getByText("quickAccess_removeFavorite"));
  expect(toggleFavorite).toHaveBeenCalledWith("c");
});

test("a sponsored card sits at the end of the row and takes its width from the tiles", () => {
  act(() => useAdsStore.setState({ homepageAds: [makeAd("one")] }));
  view = render(app, createElement(QuickAccess, { favorites, width: 400, narrow: false }));

  expect(tiles()).toHaveLength(1);
  const card = getBySelector<HTMLAnchorElement>("[data-sponsored-card]");
  expect(card.getAttribute("href")).toBe("https://ads.example.com/one");
  expect(card.textContent).toContain("Ad one");
  expect(card.textContent).toContain("About one");
  expect(card.textContent).toContain("sponsoredCard_label");
  expect(card.className).toContain("w-[236px]");
});

test("in a narrow scroll area the card wraps below the tiles and spans the row", () => {
  act(() => useAdsStore.setState({ homepageAds: [makeAd("one")] }));
  view = render(app, createElement(QuickAccess, { favorites, width: 400, narrow: true }));

  expect(tiles()).toHaveLength(5);
  expect(getBySelector("[data-quick-access]").className).toContain("flex-col");
  expect(getBySelector("[data-sponsored-card]").className).toContain("w-full");
});

test("without favourites the row is the sponsored card alone, and nothing without either", () => {
  view = render(app, createElement(QuickAccess, { favorites: [], width: 400, narrow: false }));
  expect(document.querySelector("[data-quick-access]")).toBeNull();

  act(() => useAdsStore.setState({ homepageAds: [makeAd("one")] }));
  expect(tiles()).toHaveLength(0);
  expect(document.querySelector("[data-sponsored-card]")).not.toBeNull();
});

test("the sponsored ad is picked by one draw", () => {
  const ads = [makeAd("one"), makeAd("two"), makeAd("three")];
  expect(pickSponsoredAd([], 0.5)).toBeNull();
  expect(pickSponsoredAd(ads, 0)?.id).toBe("one");
  expect(pickSponsoredAd(ads, 0.5)?.id).toBe("two");
  expect(pickSponsoredAd(ads, 0.999)?.id).toBe("three");
  expect(pickSponsoredAd(ads, 1)?.id).toBe("three");
});
