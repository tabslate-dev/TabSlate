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
 * the trash. These tests act on one item from its own card and then use the batch bar, through the real stores and the
 * real translation hook. Each reads what it saw into one object, so that a failure shows every difference at once.
 * Assertions are on strings and plain values, because Bun takes minutes to print a DOM element when an assertion on
 * one fails.
 */
const replacer = createModuleReplacer();
let app: AppModules;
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
const GROUP: SavedGroup = { id: "research", name: "Research", color: "blue", isCompact: false, createdAt: "2026-01-01T00:00:00.000Z", seq: 0, deletedAt: 100, workspaceId: HOME };
// Two tabs, so that selecting one of them does not select the group.
const TAB_ONE: GroupTab = { id: "tab-one", groupId: GROUP.id, title: "Tab one", url: "https://example.com/tab-one", favicon: "", position: 0 };
const TAB_TWO: GroupTab = { id: "tab-two", groupId: GROUP.id, title: "Tab two", url: "https://example.com/tab-two", favicon: "", position: 1 };

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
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
  // A restore adds to the active bookmarks and their counts, so those start empty.
  app.useBookmarksStore.setState({ trashedBookmarks: [], _trashedLoaded: true, bookmarks: new Map(), countsByCollection: {} });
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
    expect(barText()).toBe("4 selected");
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
    expect(barText()).toBe("4 selected");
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
