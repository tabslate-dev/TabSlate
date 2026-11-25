// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { createModuleReplacer } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  render,
  setupDom,
  teardownDom,
  typeInto,
  wait,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";
import {
  bookmarkMap,
  countsByCollection,
  makeBookmark,
  makeCollection,
  makeTag,
  makeWorkspace,
} from "./helpers/library-fixtures";
import { createTagIdb } from "./helpers/tag-idb";

const db = createTagIdb();
const replacer = createModuleReplacer();
let app: AppModules;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let SidebarTagsSection: typeof import("@/components/dashboard/sidebar/tags-section").SidebarTagsSection;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  await replacer.replace("@/lib/idb", { ...await import("@/lib/idb"), ...db.module });
  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ SidebarTagsSection } = await import("@/components/dashboard/sidebar/tags-section"));
});

afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});

beforeEach(async () => {
  view?.unmount();
  db.tables.clear();
  const bookmarks = [
    makeBookmark("b1", { collectionId: "reading", tags: ["frontend", "go"] }),
    makeBookmark("b2", { collectionId: "reading", tags: ["frontend"] }),
    makeBookmark("b3", { collectionId: "", tags: ["frontend"] }),
    makeBookmark("b4", { collectionId: "projects", tags: ["frontend", "design"] }),
  ];
  app.useWorkspaceStore.setState({
    activeWorkspaceId: "home",
    workspaces: [makeWorkspace("home"), makeWorkspace("work")],
    collections: [makeCollection("reading", "home", { isDefault: true }), makeCollection("projects", "work")],
    tags: [makeTag("design", "Design"), makeTag("go", "Go"), makeTag("frontend", "Frontend")],
  });
  app.useBookmarksStore.setState({
    bookmarks: bookmarkMap(bookmarks),
    countsByCollection: countsByCollection(bookmarks),
    selectedTags: [],
  });
  view = render(app, createElement(SidebarProvider, null, createElement(SidebarTagsSection)));
  click(getByText("sidebar_tags"));
  await wait(0);
});

/** Tag ids in the order the cloud shows them, nested groups included. */
const cloudOrder = () =>
  Array.from(document.querySelectorAll("[data-tag-cloud] [data-tag-id]")).map((element) =>
    element.getAttribute("data-tag-id"),
  );

/** Fourteen top-level tags named "Tag 01" to "Tag 14" with the ids "t01" to "t14". */
const manyTags = () =>
  Array.from({ length: 14 }, (_, index) => {
    const number = String(index + 1).padStart(2, "0");
    return makeTag(`t${number}`, `Tag ${number}`);
  });

describe("sidebar tag cloud", () => {
  test("lays the tags out as a wrapping cloud, most used first", () => {
    expect(getBySelector("[data-tag-cloud]").className).toContain("flex-wrap");
    // In the active workspace: Frontend 3, Go 1, Design 0.
    expect(cloudOrder()).toEqual(["frontend", "go", "design"]);
  });

  test("tags used equally often sort by name", () => {
    act(() => {
      const bookmarks = [makeBookmark("only", { collectionId: "reading", tags: ["frontend"] })];
      app.useBookmarksStore.setState({
        bookmarks: bookmarkMap(bookmarks),
        countsByCollection: countsByCollection(bookmarks),
      });
    });
    expect(cloudOrder()).toEqual(["frontend", "design", "go"]);
  });

  test("child tags open in a nested group under their parent, most used first", () => {
    act(() => {
      app.useWorkspaceStore.setState({
        tags: [
          makeTag("frontend", "Frontend"),
          makeTag("css", "CSS", { parentId: "frontend" }),
          makeTag("react", "React", { parentId: "frontend" }),
        ],
      });
      const bookmarks = [
        makeBookmark("n1", { collectionId: "reading", tags: ["react"] }),
        makeBookmark("n2", { collectionId: "reading", tags: ["react"] }),
        makeBookmark("n3", { collectionId: "reading", tags: ["css"] }),
      ];
      app.useBookmarksStore.setState({
        bookmarks: bookmarkMap(bookmarks),
        countsByCollection: countsByCollection(bookmarks),
      });
    });
    expect(document.querySelector('[data-tag-children="frontend"]')).toBeNull();

    click(getBySelector('[aria-label="tagTree_expandTag[Frontend]"]'));

    const group = getBySelector('[data-tag-children="frontend"]');
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("sidebar_childTags[Frontend]");
    expect(group.className).toContain("basis-full");
    expect(
      Array.from(group.querySelectorAll("[data-tag-id]")).map((element) => element.getAttribute("data-tag-id")),
    ).toEqual(["react", "css"]);
  });

  test("shows the first twelve top-level tags and a button for the rest", () => {
    act(() => {
      app.useWorkspaceStore.setState({ tags: manyTags() });
    });
    expect(cloudOrder()).toEqual(manyTags().slice(0, 12).map((tag) => tag.id));

    const more = getBySelector("[data-tag-more]");
    expect(more.textContent).toBe("sidebar_moreTags[2]");
    click(more);

    expect(cloudOrder().length).toBe(14);
    expect(document.querySelector("[data-tag-more]")).toBeNull();
  });

  test("a selected tag beyond the first twelve brings every tag into view", () => {
    act(() => {
      app.useWorkspaceStore.setState({ tags: manyTags() });
    });
    act(() => {
      app.useBookmarksStore.getState().toggleTag("t14");
    });
    expect(cloudOrder().length).toBe(14);
    expect(document.querySelector("[data-tag-more]")).toBeNull();
    expect(getBySelector('[data-tag-id="t14"]').getAttribute("aria-pressed")).toBe("true");
  });

  test("searching ignores the cap", () => {
    act(() => {
      app.useWorkspaceStore.setState({ tags: manyTags() });
    });
    click(getBySelector('[aria-label="sidebar_searchTags"]'));
    typeInto(getBySelector<HTMLInputElement>('input[aria-label="sidebar_searchTags"]'), "tag");
    expect(cloudOrder().length).toBe(14);
    expect(document.querySelector("[data-tag-more]")).toBeNull();
  });
});
