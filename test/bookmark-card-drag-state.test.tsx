// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import type { BookmarkViewMode } from "@/lib/view-preferences";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeBookmark } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
let app: AppModules;
let cardState: typeof import("@/components/dashboard/bookmark-card/card-state");
let BookmarkCard: typeof import("@/components/dashboard/bookmark-card").BookmarkCard;
let useDragFeedbackStore: typeof import("@/store/drag-feedback-store").useDragFeedbackStore;
let view: RenderResult | null = null;

const article = makeBookmark("b1", { title: "Article", collectionId: "reading" });

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  ({ useDragFeedbackStore } = await import("@/store/drag-feedback-store"));
  cardState = await importFresh<typeof import("@/components/dashboard/bookmark-card/card-state")>(
    "components/dashboard/bookmark-card/card-state.ts",
  );
  ({ BookmarkCard } = await importFresh<typeof import("@/components/dashboard/bookmark-card")>(
    "components/dashboard/bookmark-card/index.tsx",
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
  act(() => {
    useDragFeedbackStore.getState().endDrag();
    useDragFeedbackStore.getState().markLanded([], null);
  });
});

const card = () => getBySelector('[data-bookmark-id="b1"]');

describe("cardStateClassName for drags", () => {
  test("a landed card is tinted and ringed more strongly than a selected one", () => {
    const classes = cardState.cardStateClassName({ selected: false, highlighted: false, landed: true }, "card");
    expect(classes).toContain("var(--selection)_10%");
    expect(classes).toContain("shadow-[0_0_0_2px_var(--selection)]");
    expect(cardState.cardStateClassName({ selected: false, highlighted: false, landed: true }, "row")).toContain("bg-selection/15");
  });

  test("a card the drag carries stays in place at 40% opacity", () => {
    expect(cardState.cardStateClassName({ selected: false, highlighted: false, dragSource: true }, "card")).toContain("opacity-40");
    expect(cardState.cardStateClassName({ selected: false, highlighted: false, dragSource: true }, "row")).toContain("opacity-40");
  });
});

const variants: BookmarkViewMode[] = ["grid", "list", "gallery"];
for (const variant of variants) {
  describe(`BookmarkCard ${variant} during a drag`, () => {
    beforeEach(() => {
      view = render(app, createElement(BookmarkCard, { bookmark: article, variant }));
    });

    test("fades while the drag carries it and hides its hover actions while any drag is under way", () => {
      expect(card().querySelector("[data-hover-actions]")).not.toBeNull();

      act(() => {
        useDragFeedbackStore.getState().startDrag(["other"], "other");
      });
      expect(card().className).not.toContain("opacity-40");
      expect(card().querySelector("[data-hover-actions]")).toBeNull();

      act(() => {
        useDragFeedbackStore.getState().startDrag(["b1", "other"], "other");
      });
      expect(card().className).toContain("opacity-40");

      act(() => {
        useDragFeedbackStore.getState().endDrag();
      });
      expect(card().className).not.toContain("opacity-40");
      expect(card().querySelector("[data-hover-actions]")).not.toBeNull();
    });

    test("shows the landed state while it is marked as landed", () => {
      const landedClass = variant === "list" ? "bg-selection/15" : "var(--selection)_10%";
      act(() => {
        useDragFeedbackStore.getState().markLanded(["b1"], "reading");
      });
      expect(card().className).toContain(landedClass);

      act(() => {
        useDragFeedbackStore.getState().markLanded([], null);
      });
      expect(card().className).not.toContain(landedClass);
    });

    test("changes state without a transition when the system asks for reduced motion", () => {
      expect(card().className).toContain("motion-reduce:transition-none");
    });
  });
}
