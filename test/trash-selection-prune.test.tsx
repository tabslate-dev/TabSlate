// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { create } from "zustand";
import type { Bookmark } from "@/lib/types";
import type { GroupTab, SavedGroup } from "@/store/groups-store";
import en from "../public/_locales/en/messages.json";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, openDropdown, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";

/**
 * The trash page keeps its selection in four sets: collections, groups, the tabs of groups and bookmarks. An item that
 * left the page any other way than through the batch bar (restored or deleted from its own card, or taken away by a
 * pull) stayed in them. The bar still counted it, and the next batch Delete or Restore was refused with "That
 * destination is no longer available", or, for a group restored on its own, failed on a group that was no longer in
 * the trash. The first describe acts on one item from its own card and then uses the batch bar.
 *
 * The second is about the bookmarks inside trashed collections. Select All left them out, so a batch Restore after it
 * brought each collection back empty. The bar counted a collection and each of its bookmarks, so Select All and the
 * checkboxes gave different numbers for the same items, and after the checkboxes the button never read "Deselect All".
 * And a batch Delete handed those bookmarks to the batch purge as well as deleting their collection, which purges them.
 * Those tests select through Select All, the checkboxes and the cards, and read the bar, the stores and the ids handed
 * to the batch purge.
 *
 * All of them run through the real stores and the real translation hook. Each reads what it saw into one object, so
 * that a failure shows every difference at once. Assertions are on strings and plain values, because Bun takes
 * minutes to print a DOM element when an assertion on one fails.
 */
const replacer = createModuleReplacer();
let app: AppModules;
/** The store's own batch purge, which a case replaces by a recorder and beforeEach puts back. */
let realBatchPurge: ReturnType<AppModules["useBookmarksStore"]["getState"]>["permanentlyDeleteBatch"];
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let useGroupsStore: typeof import("@/store/groups-store").useGroupsStore;
let syncModule: typeof import("@/lib/sync-engine");
let TrashContent: typeof import("@/components/dashboard/trash-content").TrashContent;
let view: RenderResult | null = null;

/** A guest session. The real store persists through the extension's storage, which a test does not have. */
const useAuthStore = create(() => ({ user: null, accessToken: null, refreshToken: null, serverUrl: "" }));

const HOME = "home";
// Trashed most recently first, which is the order the page lists them in.
const ALPHA = makeBookmark("alpha", { title: "Alpha page", deletedAt: 300 });
const BETA = makeBookmark("beta", { title: "Beta page", deletedAt: 200 });
const COLLECTION = makeCollection("old", HOME, { name: "Reading list", deletedAt: 100 });
const NESTED_ONE = makeBookmark("nested-one", { title: "Nested one", collectionId: COLLECTION.id, deletedAt: 150 });
const NESTED_TWO = makeBookmark("nested-two", { title: "Nested two", collectionId: COLLECTION.id, deletedAt: 140 });
// The active default collection: where a bookmark ends up that is restored without a collection of its own, or that is moved out of a restored one.
const INBOX = makeCollection("inbox", HOME, { name: "Inbox", isDefault: true });
const GROUP: SavedGroup = { id: "research", name: "Research", color: "blue", isCompact: false, createdAt: "2026-01-01T00:00:00.000Z", seq: 0, deletedAt: 100, workspaceId: HOME };
// Two tabs, so that selecting one of them does not select the group.
const TAB_ONE: GroupTab = { id: "tab-one", groupId: GROUP.id, title: "Tab one", url: "https://example.com/tab-one", favicon: "", position: 0 };
const TAB_TWO: GroupTab = { id: "tab-two", groupId: GROUP.id, title: "Tab two", url: "https://example.com/tab-two", favicon: "", position: 1 };

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  realBatchPurge = app.useBookmarksStore.getState().permanentlyDeleteBatch;
  // The real IndexedDB request never settles here, and a single bookmark delete awaits its write.
  const realIdb = await import("@/lib/idb");
  await replacer.replace("@/lib/idb", { ...realIdb, idbPut: async () => {} });
  await replacer.replace("@/store/auth-store", { useAuthStore });
  // Without a sync engine the stores write for themselves. With one they would push first.
  syncModule = await import("@/lib/sync-engine");
  expect(syncModule.syncEngine).toBeNull();
  // installAppModules registers a stand-in translator that answers with the key. Swap in the real hook, which links to
  // the i18n store copy imported here and turns the message file into the text on screen.
  ({ useI18nStore } = await import("@/store/i18n-store"));
  useI18nStore.setState({ language: "en", messages: en });
  await replacer.replace(
    "@/hooks/use-translation",
    await importFresh<typeof import("@/hooks/use-translation")>("hooks/use-translation.ts"),
  );
  const groups = await importFresh<typeof import("@/store/groups-store")>("store/groups-store.ts");
  await replacer.replace("@/store/groups-store", groups);
  useGroupsStore = groups.useGroupsStore;
  ({ TrashContent } = await importFresh<typeof import("@/components/dashboard/trash-content")>(
    "components/dashboard/trash-content.tsx",
  ));
});

afterAll(async () => {
  view?.unmount();
  useI18nStore.setState({ language: "auto", messages: null });
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  app.useWorkspaceStore.setState({ activeWorkspaceId: HOME, workspaces: [makeWorkspace(HOME)], collections: [] });
  // Loaded: the page's own load returns at once and the store works on its state, not on reads that never settle.
  // A restore adds to the active bookmarks and their counts, so those start empty. The batch purge is the store's own.
  app.useBookmarksStore.setState({ trashedBookmarks: [], _trashedLoaded: true, bookmarks: new Map(), countsByCollection: {}, permanentlyDeleteBatch: realBatchPurge });
  useGroupsStore.setState({ groups: [], groupTabs: [] });
});

function mount(): void {
  view = render(app, createElement(TrashContent));
}

/** Puts exactly these bookmarks in the trash. */
function trashBookmarks(...bookmarks: Bookmark[]): void {
  app.useBookmarksStore.setState({ trashedBookmarks: bookmarks });
}

function trashGroup(): void {
  useGroupsStore.setState({ groups: [GROUP], groupTabs: [TAB_ONE, TAB_TWO] });
}

/** The nearest ancestor of the title that holds a menu button: the card of a bookmark, the row of a tab, the header of a group or a collection. */
function rowOf(title: string): Element {
  for (let node: Element | null = getByText(title); node; node = node.parentElement) {
    if (node.querySelector('[aria-haspopup="menu"]')) {
      return node;
    }
  }
  throw new Error(`No card row for "${title}"`);
}

/** Selects a bookmark or a tab: a click anywhere outside its actions. */
function select(title: string): void {
  click(getByText(title));
}

/** Clicks the checkbox in the header of a group or a collection, which selects what is inside it too. */
function check(title: string): void {
  const checkbox = rowOf(title).firstElementChild;
  if (!checkbox) {
    throw new Error(`No checkbox in the header of "${title}"`);
  }
  click(checkbox);
}

/** Presses the Restore button of the card that shows the title. */
function restoreOf(title: string): void {
  click(getByText("Restore", rowOf(title)));
}

/** Opens the menu of the card that shows the title and chooses Delete Permanently. */
async function chooseDeletePermanently(title: string): Promise<void> {
  // Found before the act below: a nested act flushes its renders only when the outer one ends.
  const menuButton = getBySelector('[aria-haspopup="menu"]', rowOf(title));
  // The menu positions itself in a microtask, which has to settle inside act.
  await act(async () => {
    openDropdown(menuButton);
  });
  click(getByText("Delete Permanently"));
  // Whatever the item starts in a detached async function has landed after this.
  await wait(0);
}

/** Presses Delete in the open dialog. */
async function confirm(): Promise<void> {
  const button = getByText("Delete", getBySelector('[role="dialog"]'));
  // handleConfirm is async, so its state updates have to settle inside act.
  await act(async () => {
    click(button);
  });
  await wait(0);
}

const SELECTED_COUNT = /^\d+ selected$/;

function selectedLabel(): HTMLElement | null {
  return Array.from(document.body.querySelectorAll<HTMLElement>("span"))
    .find((span) => SELECTED_COUNT.test(span.textContent ?? "")) ?? null;
}

/** What the batch bar says, such as "2 selected", or "no bar" while nothing is selected. */
function barText(): string {
  return selectedLabel()?.textContent ?? "no bar";
}

/** A button of the batch bar. The cards' Restore buttons and the dialog's Delete read the same, so it is looked up in the bar. */
function barButton(text: string): HTMLElement {
  const bar = selectedLabel()?.parentElement;
  if (!bar) {
    throw new Error("No batch bar");
  }
  return getByText(text, bar);
}

/** The bar's button that selects everything. It reads "Deselect All", and clears the selection, once everything is selected. */
function selectAllButton(): HTMLElement {
  const bar = selectedLabel()?.parentElement;
  const button = Array.from(bar?.querySelectorAll<HTMLElement>("button") ?? [])
    .find((candidate) => ["Select All", "Deselect All"].includes(candidate.textContent?.trim() ?? ""));
  if (!button) {
    throw new Error("No Select All button in the batch bar");
  }
  return button;
}

function alertTexts(): string[] {
  return Array.from(document.body.querySelectorAll('[role="alert"]')).map((alert) => alert.textContent ?? "");
}

function trashedIds(): string[] {
  return app.useBookmarksStore.getState().trashedBookmarks.map((bookmark) => bookmark.id);
}

/** The ids of the bookmarks that are not in the trash, in the order they came out of it. */
function restoredIds(): string[] {
  return [...app.useBookmarksStore.getState().bookmarks.keys()];
}

/** "id@collection" for each bookmark, which shows into which collection a restore put it. Sorted, so the order a restore went in does not matter. */
function placed(bookmarks: Iterable<Bookmark>): string[] {
  return [...bookmarks].map((bookmark) => `${bookmark.id}@${bookmark.collectionId}`).sort();
}

/** What a batch Restore left behind: the alerts, whether the collection is back, and where the active and the still trashed bookmarks are. */
function afterRestore(): { alerts: string[]; collectionRestored: boolean; restored: string[]; trashed: string[] } {
  const collection = app.useWorkspaceStore.getState().collections.find((candidate) => candidate.id === COLLECTION.id);
  const { bookmarks, trashedBookmarks } = app.useBookmarksStore.getState();
  return {
    alerts: alertTexts(),
    collectionRestored: collection !== undefined && collection.deletedAt === undefined,
    restored: placed(bookmarks.values()),
    trashed: placed(trashedBookmarks),
  };
}

/** Shows the page with the store's batch purge replaced by a recorder, and returns what it is given, one array per call. The page reads the action when it renders. */
function mountRecordingBatchPurges(): string[][] {
  const batches: string[][] = [];
  app.useBookmarksStore.setState({ permanentlyDeleteBatch: (ids) => { batches.push(ids); } });
  mount();
  return batches;
}

/** What a tab's own card can do to it that takes it out of the trash. */
const TAB_ACTIONS: ReadonlyArray<readonly [string, (title: string) => Promise<void>]> = [
  ["restored", async (title) => { restoreOf(title); }],
  ["deleted permanently", async (title) => {
    await chooseDeletePermanently(title);
    await confirm();
  }],
];

describe("TrashContent: the selection keeps only what the trash shows", () => {
  test("a bookmark deleted on its own leaves the selection, and the one still there is deleted by the batch Delete", async () => {
    trashBookmarks(ALPHA, BETA);
    mount();
    select(ALPHA.title);
    select(BETA.title);
    expect(barText()).toBe("2 selected");
    await chooseDeletePermanently(ALPHA.title);
    await confirm();
    const counted = barText();
    click(barButton("Delete"));
    await confirm();
    expect({ counted, alerts: alertTexts(), trashed: trashedIds() }).toEqual({ counted: "1 selected", alerts: [], trashed: [] });
  });

  test("a bookmark restored on its own leaves the selection, and the batch Restore of the next one goes through", () => {
    trashBookmarks(ALPHA, BETA);
    mount();
    select(ALPHA.title);
    restoreOf(ALPHA.title);
    select(BETA.title);
    const counted = barText();
    click(barButton("Restore"));
    expect({ counted, alerts: alertTexts(), trashed: trashedIds(), restored: restoredIds() })
      .toEqual({ counted: "1 selected", alerts: [], trashed: [], restored: [ALPHA.id, BETA.id] });
  });

  test("a group restored on its own leaves the selection with its tabs, and the batch Delete does not fail on it", async () => {
    trashBookmarks(ALPHA);
    trashGroup();
    mount();
    check(GROUP.name);
    select(ALPHA.title);
    expect(barText()).toBe("2 selected");
    restoreOf(GROUP.name);
    const counted = barText();
    click(barButton("Delete"));
    await confirm();
    expect({ counted, alerts: alertTexts(), trashed: trashedIds() }).toEqual({ counted: "1 selected", alerts: [], trashed: [] });
  });

  test("a collection restored on its own leaves the selection with its bookmarks", async () => {
    app.useWorkspaceStore.setState({ collections: [COLLECTION] });
    trashBookmarks(ALPHA, NESTED_ONE, NESTED_TWO);
    mount();
    check(COLLECTION.name);
    select(ALPHA.title);
    expect(barText()).toBe("2 selected");
    restoreOf(COLLECTION.name);
    const counted = barText();
    click(barButton("Delete"));
    await confirm();
    expect({ counted, alerts: alertTexts(), trashed: trashedIds() }).toEqual({ counted: "1 selected", alerts: [], trashed: [] });
  });

  test("a collection deleted on its own leaves the selection with its bookmarks", async () => {
    app.useWorkspaceStore.setState({ collections: [COLLECTION] });
    trashBookmarks(ALPHA, NESTED_ONE, NESTED_TWO);
    mount();
    check(COLLECTION.name);
    select(ALPHA.title);
    expect(barText()).toBe("2 selected");
    await chooseDeletePermanently(COLLECTION.name);
    await confirm();
    const counted = barText();
    click(barButton("Delete"));
    await confirm();
    // The collection's two bookmarks are still in the store: their clean-up reads the archive from IndexedDB, which
    // never answers here. They are hidden with their collection, and that is what takes them out of the selection.
    expect({ counted, alerts: alertTexts(), trashed: trashedIds() })
      .toEqual({ counted: "1 selected", alerts: [], trashed: [NESTED_ONE.id, NESTED_TWO.id] });
  });

  for (const [what, leave] of TAB_ACTIONS) {
    test(`a tab ${what} on its own leaves the selection, and the batch Delete does not fail on it`, async () => {
      trashBookmarks(ALPHA);
      trashGroup();
      mount();
      // The group card opens on a click.
      click(getByText(GROUP.name));
      select(TAB_ONE.title);
      select(ALPHA.title);
      expect(barText()).toBe("2 selected");
      await leave(TAB_ONE.title);
      click(barButton("Delete"));
      await confirm();
      expect({ alerts: alertTexts(), trashed: trashedIds() }).toEqual({ alerts: [], trashed: [] });
    });
  }

  test("a group deleted on its own leaves the selection with its tabs", async () => {
    trashBookmarks(ALPHA);
    trashGroup();
    mount();
    check(GROUP.name);
    select(ALPHA.title);
    expect(barText()).toBe("2 selected");
    await chooseDeletePermanently(GROUP.name);
    await confirm();
    expect(barText()).toBe("1 selected");
  });

  test("an item a pull takes out of the trash leaves the selection at once", () => {
    trashBookmarks(ALPHA, BETA);
    mount();
    select(ALPHA.title);
    select(BETA.title);
    expect(barText()).toBe("2 selected");
    // What a pull does when another device deleted the bookmark for good.
    act(() => {
      trashBookmarks(BETA);
    });
    expect(barText()).toBe("1 selected");
  });
});

/** Two ways to select the collection with its two bookmarks, and ALPHA: all at once, or by hand. */
const SELECT_EVERYTHING: ReadonlyArray<readonly [string, () => void]> = [
  ["Select All", () => { click(getByText("Select All")); }],
  ["the checkboxes", () => {
    check(COLLECTION.name);
    select(ALPHA.title);
  }],
];

describe("TrashContent: Select All, the count and the batch actions cover the bookmarks inside trashed collections", () => {
  test("Select All, then the batch Restore, brings the collection back with its bookmarks", () => {
    app.useWorkspaceStore.setState({ collections: [COLLECTION, INBOX] });
    trashBookmarks(NESTED_ONE, NESTED_TWO);
    mount();
    click(getByText("Select All"));
    click(barButton("Restore"));
    expect(afterRestore())
      .toEqual({ alerts: [], collectionRestored: true, restored: ["nested-one@old", "nested-two@old"], trashed: [] });
  });

  for (const [route, selectEverything] of SELECT_EVERYTHING) {
    test(`selecting everything through ${route} counts the collection once, and the bar then offers Deselect All`, () => {
      app.useWorkspaceStore.setState({ collections: [COLLECTION] });
      trashBookmarks(ALPHA, NESTED_ONE, NESTED_TWO);
      mount();
      selectEverything();
      const counted = barText();
      const button = selectAllButton();
      const label = button.textContent;
      click(button);
      expect({ counted, label, afterPress: barText() })
        .toEqual({ counted: "2 selected", label: "Deselect All", afterPress: "no bar" });
    });
  }

  test("Select All after checking a collection by hand keeps its bookmarks selected, and the batch Restore brings them back with it", () => {
    app.useWorkspaceStore.setState({ collections: [COLLECTION, INBOX] });
    trashBookmarks(ALPHA, NESTED_ONE, NESTED_TWO);
    mount();
    check(COLLECTION.name);
    click(barButton("Select All"));
    click(barButton("Restore"));
    // ALPHA is not in a collection, so it goes to the default one.
    expect(afterRestore())
      .toEqual({ alerts: [], collectionRestored: true, restored: ["alpha@inbox", "nested-one@old", "nested-two@old"], trashed: [] });
  });

  for (const [route, selectEverything] of SELECT_EVERYTHING) {
    test(`a batch Delete after ${route} hands only the bookmark listed on its own to the batch purge`, async () => {
      app.useWorkspaceStore.setState({ collections: [COLLECTION] });
      trashBookmarks(ALPHA, NESTED_ONE, NESTED_TWO);
      const batches = mountRecordingBatchPurges();
      selectEverything();
      click(barButton("Delete"));
      await confirm();
      // The deleted collection's own purge removes the bookmarks inside it, so they are not purged a second time.
      expect({ batches, alerts: alertTexts() }).toEqual({ batches: [[ALPHA.id]], alerts: [] });
    });
  }

  test("a batch Delete of a bookmark inside a collection that is not selected still hands it to the batch purge", async () => {
    app.useWorkspaceStore.setState({ collections: [COLLECTION] });
    trashBookmarks(NESTED_ONE, NESTED_TWO);
    const batches = mountRecordingBatchPurges();
    // The collection card opens on a click.
    click(getByText(COLLECTION.name));
    select(NESTED_ONE.title);
    click(barButton("Delete"));
    await confirm();
    expect({ batches, alerts: alertTexts() }).toEqual({ batches: [[NESTED_ONE.id]], alerts: [] });
  });
});
