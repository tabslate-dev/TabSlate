// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { createElement } from "react";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { click, getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { makeTag } from "./helpers/library-fixtures";

const replacer = createModuleReplacer();
let app: AppModules;
let cardState: typeof import("@/components/dashboard/bookmark-card/card-state");
let SelectionBadge: typeof import("@/components/dashboard/bookmark-card/selection-badge").SelectionBadge;
let InlineTags: typeof import("@/components/dashboard/bookmark-card/inline-tags").InlineTags;
let HoverActions: typeof import("@/components/dashboard/bookmark-card/hover-actions").HoverActions;
let CardStatus: typeof import("@/components/dashboard/bookmark-card/card-status").CardStatus;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  cardState = await importFresh<typeof import("@/components/dashboard/bookmark-card/card-state")>(
    "components/dashboard/bookmark-card/card-state.ts",
  );
  ({ SelectionBadge } = await importFresh<typeof import("@/components/dashboard/bookmark-card/selection-badge")>(
    "components/dashboard/bookmark-card/selection-badge.tsx",
  ));
  ({ InlineTags } = await importFresh<typeof import("@/components/dashboard/bookmark-card/inline-tags")>(
    "components/dashboard/bookmark-card/inline-tags.tsx",
  ));
  ({ HoverActions } = await importFresh<typeof import("@/components/dashboard/bookmark-card/hover-actions")>(
    "components/dashboard/bookmark-card/hover-actions.tsx",
  ));
  ({ CardStatus } = await importFresh<typeof import("@/components/dashboard/bookmark-card/card-status")>(
    "components/dashboard/bookmark-card/card-status.tsx",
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
});

describe("cardStateClassName", () => {
  test("a plain card has no state classes", () => {
    expect(cardState.cardStateClassName({ selected: false, highlighted: false }, "card")).toBe("");
  });

  test("a selected card is tinted and ringed with the selection colour", () => {
    const classes = cardState.cardStateClassName({ selected: true, highlighted: false }, "card");
    expect(classes).toContain("var(--selection)_6%");
    expect(classes).toContain("shadow-[0_0_0_1.5px_var(--selection)]");
  });

  test("a selected list row is tinted without a ring", () => {
    const classes = cardState.cardStateClassName({ selected: true, highlighted: false }, "row");
    expect(classes).toContain("bg-selection/10");
    expect(classes).not.toContain("shadow-");
  });

  test("a highlighted card keeps the amber ring", () => {
    expect(cardState.cardStateClassName({ selected: false, highlighted: true }, "card")).toContain("ring-2");
    expect(cardState.cardStateClassName({ selected: false, highlighted: true }, "row")).toContain("ring-amber-500");
  });
});

describe("SelectionBadge", () => {
  const renderBadge = (props: { checked: boolean; visible: boolean; placement: "corner" | "leading"; onClick?: () => void }) => {
    view = render(app, createElement("div", { className: "group" }, createElement(SelectionBadge, {
      title: "Article",
      checked: props.checked,
      visible: props.visible,
      placement: props.placement,
      onClick: props.onClick ?? (() => {}),
    })));
    return getBySelector('[role="checkbox"]');
  };

  test("is a labelled checkbox that does not start drags", () => {
    const handleClick = mock(() => {});
    const badge = renderBadge({ checked: false, visible: false, placement: "corner", onClick: handleClick });
    expect(badge.tagName).toBe("BUTTON");
    expect(badge.getAttribute("aria-label")).toBe("bookmarkCard_select[Article]");
    expect(badge.getAttribute("aria-checked")).toBe("false");
    expect(badge.hasAttribute("data-no-drag")).toBe(true);
    click(badge);
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  test("an unchecked badge is hidden until the card is hovered or a selection is active", () => {
    expect(renderBadge({ checked: false, visible: false, placement: "corner" }).className).toContain("opacity-0");
    view?.unmount();
    expect(renderBadge({ checked: false, visible: true, placement: "corner" }).className).not.toContain("opacity-0");
  });

  test("a checked badge is filled and always shown", () => {
    const badge = renderBadge({ checked: true, visible: false, placement: "corner" });
    expect(badge.getAttribute("aria-checked")).toBe("true");
    expect(badge.className).toContain("bg-selection");
    expect(badge.className).not.toContain("opacity-0");
  });

  test("the corner badge is 16px and sticks out of the corner; the leading one is 14px in the row", () => {
    const corner = renderBadge({ checked: false, visible: true, placement: "corner" });
    expect(corner.getAttribute("data-selection-badge")).toBe("corner");
    expect(corner.className).toContain("size-4");
    expect(corner.className).toContain("-left-[5px]");
    expect(corner.className).toContain("-top-[5px]");
    view?.unmount();
    const leading = renderBadge({ checked: false, visible: true, placement: "leading" });
    expect(leading.getAttribute("data-selection-badge")).toBe("leading");
    expect(leading.className).toContain("size-3.5");
    expect(leading.className).not.toContain("absolute -left");
  });
});

describe("InlineTags", () => {
  const tags = [
    makeTag("frontend", "Frontend", { color: "bg-emerald-500/10 text-emerald-500" }),
    makeTag("react", "React", { parentId: "frontend" }),
    makeTag("css", "CSS"),
  ];
  const paths = new Map([["frontend", "Frontend"], ["react", "Frontend › React"], ["css", "CSS"]]);

  test("writes each tag as #name in the tag's text colour, without its background", () => {
    view = render(app, createElement(InlineTags, { tags, max: 3, pathByTagId: paths, selectedTagIds: [], onTagClick: () => {} }));
    const frontend = getBySelector('button[data-tag-id="frontend"]');
    expect(frontend.textContent).toBe("#Frontend");
    expect(frontend.className).toContain("text-emerald-500");
    expect(frontend.className).not.toContain("bg-emerald-500/10");
    expect(frontend.hasAttribute("data-no-drag")).toBe(true);
  });

  test("names a nested tag by its full path and marks selected tags", () => {
    view = render(app, createElement(InlineTags, { tags, max: 3, pathByTagId: paths, selectedTagIds: ["react"], onTagClick: () => {} }));
    const react = getBySelector('button[data-tag-id="react"]');
    expect(react.getAttribute("aria-label")).toBe("Frontend › React");
    expect(react.getAttribute("aria-pressed")).toBe("true");
    expect(getBySelector('button[data-tag-id="css"]').getAttribute("aria-pressed")).toBe("false");
  });

  test("shows at most max tags and counts the rest", () => {
    view = render(app, createElement(InlineTags, { tags, max: 2, pathByTagId: paths, selectedTagIds: [], onTagClick: () => {} }));
    expect(document.querySelectorAll("button[data-tag-id]")).toHaveLength(2);
    expect(getBySelector("[data-tag-overflow]").textContent).toBe("+1");
  });

  test("a click reports the tag and does not reach the card", () => {
    const handleTagClick = mock((_tagId: string) => {});
    const handleCardClick = mock(() => {});
    view = render(app, createElement("div", { onClick: handleCardClick },
      createElement(InlineTags, { tags, max: 3, pathByTagId: paths, selectedTagIds: [], onTagClick: handleTagClick }),
    ));
    click(getBySelector('button[data-tag-id="css"]'));
    expect(handleTagClick).toHaveBeenCalledWith("css");
    expect(handleCardClick).not.toHaveBeenCalled();
  });

  test("renders nothing without tags", () => {
    view = render(app, createElement(InlineTags, { tags: [], max: 2, pathByTagId: paths, selectedTagIds: [], onTagClick: () => {} }));
    expect(view.container.innerHTML).toBe("");
  });
});

describe("HoverActions", () => {
  const renderActions = (isFavorite: boolean, handlers: { onToggleFavorite?: () => void; onCopyUrl?: () => void; onCardClick?: () => void } = {}) => {
    view = render(app, createElement("div", { className: "group", onClick: handlers.onCardClick ?? (() => {}) },
      createElement(HoverActions, {
        isFavorite,
        copied: false,
        menuOpen: false,
        onMenuOpenChange: () => {},
        onToggleFavorite: handlers.onToggleFavorite ?? (() => {}),
        onCopyUrl: handlers.onCopyUrl ?? (() => {}),
        menuItems: null,
      }),
    ));
  };

  test("offers favourite, copy link and the menu, and does not start drags", () => {
    renderActions(false);
    expect(getBySelector("[data-hover-actions]").hasAttribute("data-no-drag")).toBe(true);
    expect(getBySelector('[aria-label="bookmarkCard_favorite"]').getAttribute("aria-pressed")).toBe("false");
    expect(getBySelector('[aria-label="bookmarkCard_copyLink"]')).toBeTruthy();
    expect(getBySelector('[aria-label="bookmarkCard_moreActions"]')).toBeTruthy();
  });

  test("a favourite's button reads as remove and is pressed", () => {
    renderActions(true);
    expect(getBySelector('[aria-label="bookmarkCard_unfavorite"]').getAttribute("aria-pressed")).toBe("true");
  });

  test("clicks run the action without opening the card", () => {
    const onToggleFavorite = mock(() => {});
    const onCopyUrl = mock(() => {});
    const onCardClick = mock(() => {});
    renderActions(false, { onToggleFavorite, onCopyUrl, onCardClick });
    click(getBySelector('[aria-label="bookmarkCard_favorite"]'));
    click(getBySelector('[aria-label="bookmarkCard_copyLink"]'));
    expect(onToggleFavorite).toHaveBeenCalledTimes(1);
    expect(onCopyUrl).toHaveBeenCalledTimes(1);
    expect(onCardClick).not.toHaveBeenCalled();
  });
});

describe("CardStatus", () => {
  test("shows the notes button and the favourite mark only when they apply", () => {
    view = render(app, createElement(CardStatus, { bookmarkId: "b1", notes: "", isFavorite: false }));
    expect(view.container.innerHTML).toBe("");
    view.unmount();

    view = render(app, createElement(CardStatus, { bookmarkId: "b1", notes: "Read this", isFavorite: true }));
    const notes = getBySelector('[aria-label="bookmarkNotes_show"]');
    expect(notes.hasAttribute("data-no-drag")).toBe(true);
    expect(notes.className).toContain("size-5");
    expect(getBySelector('[aria-label="bookmarkCard_isFavorite"]')).toBeTruthy();
  });

  test("whitespace-only notes have no button", () => {
    view = render(app, createElement(CardStatus, { bookmarkId: "b1", notes: " \n ", isFavorite: true }));
    expect(document.querySelector('[aria-label="bookmarkNotes_show"]')).toBeNull();
    expect(getBySelector('[aria-label="bookmarkCard_isFavorite"]')).toBeTruthy();
  });
});
