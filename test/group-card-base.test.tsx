// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import type { GroupCardBaseProps } from "@/components/dashboard/shared/group-card-base";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, readableCopy, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";

const replacer = createModuleReplacer();
let app: AppModules;
let GroupCardBase: typeof import("@/components/dashboard/shared/group-card-base").GroupCardBase;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  ({ GroupCardBase } = await importFresh<typeof import("@/components/dashboard/shared/group-card-base")>(
    "components/dashboard/shared/group-card-base.tsx",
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

const BASE_PROPS: GroupCardBaseProps = { id: "group", name: "Research", color: "blue", tabCount: 2, children: null };

function renderCard(props: Partial<GroupCardBaseProps> = {}): HTMLElement {
  view = render(app, createElement(GroupCardBase, { ...BASE_PROPS, ...props }));
  return view.container;
}

describe("GroupCardBase copy", () => {
  test("the drag handle's tooltip comes from the locale", () => {
    const card = renderCard({ dragRef: () => {} });
    expect(getBySelector("[data-drag-handle]", card).getAttribute("title")).toBe("groupCardBase_dragToSave");
    expect(readableCopy(card)).not.toContain("Drag to save as group");
  });

  test("an unnamed group without a title slot is named from the locale", () => {
    const card = renderCard({ name: "" });
    expect(readableCopy(card)).toContain("tabsPanel_unnamedGroup");
    expect(readableCopy(card)).not.toContain("Unnamed group");
  });

  test("a named group shows its own name", () => {
    const card = renderCard({ name: "Research" });
    expect(readableCopy(card)).toContain("Research");
    expect(readableCopy(card)).not.toContain("tabsPanel_unnamedGroup");
  });

  interface CountCase {
    count: number;
    text: string;
  }
  const COUNT_CASES: CountCase[] = [
    { count: 0, text: "trashContent_tabCount_other[0]" },
    { count: 1, text: "trashContent_tabCount_one[1]" },
    { count: 2, text: "trashContent_tabCount_other[2]" },
  ];
  for (const { count, text } of COUNT_CASES) {
    test(`${count} tabs are counted with ${text}`, () => {
      const copy = readableCopy(renderCard({ tabCount: count }));
      expect(copy).toContain(text);
      expect(copy).not.toContain(`${count} tab${count === 1 ? "" : "s"}`);
    });
  }
});

describe("GroupCardBase props", () => {
  // `bun run compile` checks these lines: each directive fails the compile once its line is no longer an error.
  test("declare what they accept: the card has no catch-all prop", () => {
    const elements = [
      // @ts-expect-error a prop the card does not declare is refused
      createElement(GroupCardBase, { ...BASE_PROPS, undeclared: true }),
      // @ts-expect-error the drag handle's ref is a ref callback
      createElement(GroupCardBase, { ...BASE_PROPS, dragRef: "handle" }),
      // @ts-expect-error the drop target's ref is a ref callback
      createElement(GroupCardBase, { ...BASE_PROPS, dropRef: "card" }),
      // @ts-expect-error the drag handle's props are the attributes of its element
      createElement(GroupCardBase, { ...BASE_PROPS, dragHandleProps: { onPointerDown: "start" } }),
      // @ts-expect-error the rest is the attributes of the card's root element
      createElement(GroupCardBase, { ...BASE_PROPS, onClick: "open" }),
    ];
    expect(elements).toHaveLength(5);
  });

  test("pass the attributes of the root element on to it", () => {
    const card = renderCard({ "aria-label": "Research group", onClick: () => {} });
    expect(card.firstElementChild?.getAttribute("aria-label")).toBe("Research group");
  });
});
