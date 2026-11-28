// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import type { Collection } from "@/lib/types";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, getByText, installAppModules, openDropdown, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeBookmark, makeCollection, makeWorkspace } from "./helpers/library-fixtures";

type Locale = "en" | "zh_CN";

interface Copy {
  title: string;
  description: string;
}

interface RecordedWrite {
  store: string;
  value: object;
}

interface RecordedDelete {
  store: string;
  key: IDBValidKey;
}

/**
 * "Delete permanently" on a bookmark inside an expanded trashed collection deleted it at once: the collection card
 * gave its nested cards no confirmation, so they fell back to the store's permanentlyDelete. A bookmark listed on
 * its own asks first, and on confirm checks that it is still in the active workspace. The trashed collection's own
 * "Delete permanently" asked, but did not check on confirm: after the active workspace was retired, or the collection
 * moved to another workspace, it still deleted the collection for good. These tests choose the item on a nested card
 * or on the collection's own card, through the real translation hook and the real message files, and read the dialog,
 * the store and the IndexedDB writes and deletes. Assertions are on strings and plain values, because Bun takes
 * minutes to print a DOM element when an assertion on one fails.
 */
const replacer = createModuleReplacer();
const writes: RecordedWrite[] = [];
const deletes: RecordedDelete[] = [];
let app: AppModules;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let useGroupsStore: typeof import("@/store/groups-store").useGroupsStore;
let syncModule: typeof import("@/lib/sync-engine");
let TrashContent: typeof import("@/components/dashboard/trash-content").TrashContent;
let view: RenderResult | null = null;

const HOME = "home";
const COLLECTION_ID = "old";
const COLLECTION_NAME = "Reading list";
// Two bookmarks, so that the delete has to reach the card that was chosen. The most recently trashed is listed first.
const NEIGHBOUR = makeBookmark("neighbour", { title: "Neighbour page", collectionId: COLLECTION_ID, deletedAt: 300 });
const TARGET = makeBookmark("target", { title: "Target page", collectionId: COLLECTION_ID, deletedAt: 200 });

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  // The real IndexedDB request never settles here, so a write would hang. Recorded instead, for the test to read.
  const realIdb = await import("@/lib/idb");
  await replacer.replace("@/lib/idb", {
    ...realIdb,
    idbPut: async (store: string, value: object) => {
      writes.push({ store, value });
    },
    idbDelete: async (store: string, key: IDBValidKey) => {
      deletes.push({ store, key });
    },
  });
  syncModule = await import("@/lib/sync-engine");
  // installAppModules registers a stand-in translator that answers with the key. Swap in the real hook, which links to
  // the i18n store copy imported here and turns the message files into the text on screen.
  ({ useI18nStore } = await import("@/store/i18n-store"));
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
  writes.length = 0;
  deletes.length = 0;
  // One trashed collection that holds two trashed bookmarks.
  app.useWorkspaceStore.setState({
    activeWorkspaceId: HOME,
    workspaces: [makeWorkspace(HOME)],
    collections: [makeCollection(COLLECTION_ID, HOME, { name: COLLECTION_NAME, deletedAt: 100 })],
  });
  // Loaded: permanentlyDelete then reads the bookmark from state, instead of from an IndexedDB read that never settles.
  app.useBookmarksStore.setState({ trashedBookmarks: [NEIGHBOUR, TARGET], _trashedLoaded: true });
  useGroupsStore.setState({ groups: [], groupTabs: [] });
});

/** Shows the trash page in the language, in place of whatever the last test showed, and returns its container. */
function mount(locale: Locale): HTMLElement {
  useI18nStore.setState({ language: locale, messages: locale === "en" ? en : zhCN });
  view?.unmount();
  view = render(app, createElement(TrashContent));
  return view.container;
}

/** The ⋯ button of the card that shows the title: the nearest ancestor of the title that holds a menu button. */
function menuButtonOf(title: string): Element {
  for (let node: Element | null = getByText(title); node; node = node.parentElement) {
    const button = node.querySelector('[aria-haspopup="menu"]');
    if (button) {
      return button;
    }
  }
  throw new Error(`No menu button on the card of "${title}"`);
}

const DELETE_PERMANENTLY: Record<Locale, string> = { en: "Delete Permanently", zh_CN: "永久删除" };
const CONFIRM_BUTTON = "Delete";

/** Opens the trashed collection and chooses Delete Permanently on the card of the bookmark with this title. */
async function chooseDeletePermanently(locale: Locale, title: string): Promise<void> {
  const page = mount(locale);
  // The collection card opens on a click.
  click(getByText(COLLECTION_NAME, page));
  // Found before the act below: a nested act flushes its renders only when the outer one ends, so a card opened
  // while finding its button would still be closed.
  const menuButton = menuButtonOf(title);
  // The menu positions itself in a microtask, which has to settle inside act.
  await act(async () => {
    openDropdown(menuButton);
  });
  click(getByText(DELETE_PERMANENTLY[locale]));
  // Whatever the item starts in a detached async function, like the store's permanentlyDelete, has landed after this.
  await wait(0);
}

/** The title and the description of the open dialog, or null without one. The dialog is portaled out of the page. */
function dialogCopy(): Copy | null {
  const dialog = document.body.querySelector('[role="dialog"]');
  if (!dialog) {
    return null;
  }
  return {
    title: dialog.querySelector("h2")?.textContent ?? "",
    description: dialog.querySelector("p")?.textContent ?? "",
  };
}

/** Presses the confirm button of the open dialog. */
async function confirm(): Promise<void> {
  const button = getByText(CONFIRM_BUTTON, getBySelector('[role="dialog"]'));
  // handleConfirm is async, so its state updates have to settle inside act.
  await act(async () => {
    click(button);
  });
  await wait(0);
}

function trashedIds(): string[] {
  return app.useBookmarksStore.getState().trashedBookmarks.map((bookmark) => bookmark.id);
}

/** The collections the store holds, as plain values: which are left, and whether each is still in the trash. */
function storedCollections(): Pick<Collection, "id" | "deletedAt">[] {
  return app.useWorkspaceStore.getState().collections.map(({ id, deletedAt }) => ({ id, deletedAt }));
}

function alertTexts(): string[] {
  return Array.from(document.body.querySelectorAll('[role="alert"]')).map((alert) => alert.textContent ?? "");
}

const CONFIRMATION: Record<Locale, Copy> = {
  en: {
    title: "Delete bookmark permanently?",
    description: `“${TARGET.title}” will be permanently deleted and cannot be recovered.`,
  },
  zh_CN: {
    title: "确定永久删除书签？",
    description: `“${TARGET.title}”将被永久删除且无法恢复。`,
  },
};

const COLLECTION_CONFIRMATION: Record<Locale, Copy> = {
  en: {
    title: "Delete collection permanently?",
    description: `“${COLLECTION_NAME}” and all its bookmarks will be permanently deleted.`,
  },
  zh_CN: {
    title: "确定永久删除收藏集？",
    description: `“${COLLECTION_NAME}”及其中的所有书签都将被永久删除。`,
  },
};

const UNAVAILABLE = "That destination is no longer available. Your selection has been refreshed.";

const LOCALES: readonly Locale[] = ["zh_CN", "en"];

interface StaleCase {
  /** What happened to the trashed collection, and so to what is in it, while the confirmation was open. */
  happened: string;
  stage: () => void;
}

const STALE_CASES: readonly StaleCase[] = [
  {
    happened: "the workspace is retired",
    stage: () => {
      app.useWorkspaceStore.setState({ workspaces: [makeWorkspace(HOME, { deletedAt: 1 })] });
    },
  },
  {
    happened: "the collection moves to another workspace",
    stage: () => {
      app.useWorkspaceStore.setState({
        workspaces: [makeWorkspace(HOME), makeWorkspace("other")],
        collections: [makeCollection(COLLECTION_ID, "other", { name: COLLECTION_NAME, deletedAt: 100 })],
      });
    },
  },
];

describe("TrashContent: Delete Permanently on a bookmark inside a trashed collection", () => {
  for (const locale of LOCALES) {
    test(`${locale}: asks first, and names the bookmark`, async () => {
      await chooseDeletePermanently(locale, TARGET.title);
      expect(dialogCopy()).toEqual(CONFIRMATION[locale]);
    });
  }

  test("deletes nothing before the confirmation", async () => {
    await chooseDeletePermanently("en", TARGET.title);
    expect(trashedIds()).toEqual([NEIGHBOUR.id, TARGET.id]);
    expect(writes).toEqual([]);
  });

  test("confirming writes the tombstone of the chosen bookmark and takes it out of the trash", async () => {
    // Without a sync engine the store writes the tombstone itself. With one it would push first.
    expect(syncModule.syncEngine).toBeNull();
    await chooseDeletePermanently("en", TARGET.title);
    await confirm();
    expect(writes).toEqual([{ store: "trashed-bookmarks", value: { ...TARGET, seq: 0, isTrashed: 2 } }]);
    expect(trashedIds()).toEqual([NEIGHBOUR.id]);
  });

  for (const staleCase of STALE_CASES) {
    test(`when ${staleCase.happened} before the confirmation, deletes nothing and says the target is gone`, async () => {
      await chooseDeletePermanently("en", TARGET.title);
      act(() => {
        staleCase.stage();
      });
      await confirm();
      expect(trashedIds()).toEqual([NEIGHBOUR.id, TARGET.id]);
      expect(writes).toEqual([]);
      expect(alertTexts()).toContain(UNAVAILABLE);
    });
  }
});

describe("TrashContent: Delete Permanently on a trashed collection", () => {
  for (const locale of LOCALES) {
    test(`${locale}: asks first, and names the collection`, async () => {
      await chooseDeletePermanently(locale, COLLECTION_NAME);
      expect(dialogCopy()).toEqual(COLLECTION_CONFIRMATION[locale]);
    });
  }

  test("confirming takes the collection out of the trash and deletes it from IndexedDB", async () => {
    // Without a sync engine the store deletes the collection itself. With one it would push first.
    expect(syncModule.syncEngine).toBeNull();
    await chooseDeletePermanently("en", COLLECTION_NAME);
    await confirm();
    expect(storedCollections()).toEqual([]);
    expect(deletes).toEqual([{ store: "collections", key: COLLECTION_ID }]);
  });

  for (const staleCase of STALE_CASES) {
    test(`when ${staleCase.happened} before the confirmation, deletes nothing and says the target is gone`, async () => {
      await chooseDeletePermanently("en", COLLECTION_NAME);
      act(() => {
        staleCase.stage();
      });
      await confirm();
      expect(storedCollections()).toEqual([{ id: COLLECTION_ID, deletedAt: 100 }]);
      expect(deletes).toEqual([]);
      expect(alertTexts()).toContain(UNAVAILABLE);
    });
  }
});
