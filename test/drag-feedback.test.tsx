// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { createModuleReplacer } from "./helpers/module-replacer";
import { installAppModules, pressKey, render, setupDom, teardownDom, wait, type AppModules, type RenderResult } from "./helpers/dom-environment";

const replacer = createModuleReplacer();
let app: AppModules;
let feedback: typeof import("@/store/drag-feedback-store");
let useSelectionStore: typeof import("@/store/selection-store").useSelectionStore;
let useSelectionScope: typeof import("@/hooks/use-selection-scope").useSelectionScope;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  feedback = await import("@/store/drag-feedback-store");
  ({ useSelectionStore } = await import("@/store/selection-store"));
  ({ useSelectionScope } = await import("@/hooks/use-selection-scope"));
});

afterAll(async () => {
  view?.unmount();
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  act(() => {
    feedback.useDragFeedbackStore.getState().endDrag();
    feedback.useDragFeedbackStore.getState().markLanded([], null);
    useSelectionStore.getState().clear();
  });
});

const state = () => feedback.useDragFeedbackStore.getState();

describe("drag feedback store", () => {
  test("a drag carries its bookmarks and its source card until it ends", () => {
    state().startDrag(["a", "b"], "b");
    expect(state().dragging).toBe(true);
    expect([...state().draggedIds]).toEqual(["a", "b"]);
    expect(state().sourceId).toBe("b");

    state().endDrag();
    expect(state().dragging).toBe(false);
    expect(state().draggedIds.size).toBe(0);
    expect(state().sourceId).toBeNull();
  });

  test("a drag without bookmarks, such as a tab, is still a drag", () => {
    state().startDrag([], null);
    expect(state().dragging).toBe(true);
    expect(state().draggedIds.size).toBe(0);
    expect(state().sourceId).toBeNull();
  });

  test("ending when nothing is dragged does not notify subscribers", () => {
    let notifications = 0;
    const unsubscribe = feedback.useDragFeedbackStore.subscribe(() => { notifications += 1; });
    state().endDrag();
    unsubscribe();
    expect(notifications).toBe(0);
  });

  test("landed bookmarks stay marked for the highlight time, then clear", async () => {
    state().markLanded(["a"], "projects");
    expect(state().landedIds.has("a")).toBe(true);
    expect(state().landedCollectionId).toBe("projects");

    await wait(feedback.LANDED_HIGHLIGHT_MS - 250);
    expect(state().landedIds.has("a")).toBe(true);
    await wait(400);
    expect(state().landedIds.size).toBe(0);
    expect(state().landedCollectionId).toBeNull();
  });

  test("a second landing restarts the highlight time", async () => {
    state().markLanded(["a"], "projects");
    await wait(feedback.LANDED_HIGHLIGHT_MS - 200);
    state().markLanded(["b"], null);
    await wait(350);
    expect([...state().landedIds]).toEqual(["b"]);
    expect(state().landedCollectionId).toBeNull();
  });
});

describe("Esc during a drag", () => {
  function Scope() {
    useSelectionScope(["a", "b"]);
    return null;
  }

  test("does not clear the selection; without a drag it does", () => {
    view = render(app, createElement(Scope));
    act(() => {
      useSelectionStore.getState().setMany(["a", "b"], true);
      state().startDrag(["a", "b"], "a");
    });
    pressKey(document.body, "Escape");
    expect(useSelectionStore.getState().selectedIds.size).toBe(2);

    act(() => {
      state().endDrag();
    });
    pressKey(document.body, "Escape");
    expect(useSelectionStore.getState().selectedIds.size).toBe(0);
  });

  test("keeps the selection when the drag ends while Esc is handled, as dnd-kit does", () => {
    view = render(app, createElement(Scope));
    act(() => {
      useSelectionStore.getState().setMany(["a", "b"], true);
      state().startDrag(["a", "b"], "a");
    });
    // dnd-kit's sensors cancel on Esc from a document listener, which runs before window listeners.
    const cancelLikeDndKit = () => {
      state().endDrag();
    };
    document.addEventListener("keydown", cancelLikeDndKit);
    try {
      pressKey(document.body, "Escape");
    } finally {
      document.removeEventListener("keydown", cancelLikeDndKit);
    }
    expect(state().dragging).toBe(false);
    expect(useSelectionStore.getState().selectedIds.size).toBe(2);
  });
});
