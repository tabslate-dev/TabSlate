// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { useDraggable } from "@dnd-kit/core";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";
import { installQuietTabsStore } from "./helpers/virtualizer";

type Locale = "en" | "zh_CN";

/**
 * Every draggable points, with aria-describedby, to a hidden element that a screen reader reads after its name. The drag
 * provider gave dnd-kit announcements but not the text for that element, so dnd-kit read its own default in every
 * language: English, and about dragging with the keyboard ("press the space bar", "use the arrow keys"), which the
 * dashboard does not offer. A drag starts when the mouse moves 5px or after a touch is held for 250ms, and Escape
 * cancels it. These tests render the provider with a draggable through the real translation hook and the real message
 * files, as a Chinese UI would: English left behind shows up as the received text, and a missing message cannot hide
 * behind a translator that answers with the key. Assertions are on strings, because Bun takes minutes to print a DOM
 * element when an assertion on one fails.
 */
const replacer = createModuleReplacer();
let app: AppModules;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let TabsDndProvider: typeof import("@/components/dashboard/tabs-dnd-provider").TabsDndProvider;
let view: RenderResult | null = null;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  // installAppModules registers a stand-in translator that answers with the key. Swap in the real hook, which links to
  // the i18n store copy imported here and turns the message files into the text on screen.
  ({ useI18nStore } = await import("@/store/i18n-store"));
  await replacer.replace(
    "@/hooks/use-translation",
    await importFresh<typeof import("@/hooks/use-translation")>("hooks/use-translation.ts"),
  );
  // The provider reads the tabs store when a drag starts. A fresh copy links it to a complete module, whatever another
  // test file left registered.
  await installQuietTabsStore(replacer);
  ({ TabsDndProvider } = await importFresh<typeof import("@/components/dashboard/tabs-dnd-provider")>(
    "components/dashboard/tabs-dnd-provider.tsx",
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
});

function Card() {
  const { setNodeRef, attributes } = useDraggable({ id: "bookmark-a" });
  return createElement("div", { ref: setNodeRef, "data-card": "", ...attributes }, "Alpha");
}

/** Shows the card inside the provider in the language, in place of whatever the last test showed. */
function mount(locale: Locale): void {
  useI18nStore.setState({ language: locale, messages: locale === "en" ? en : zhCN });
  view?.unmount();
  view = render(app, createElement(MemoryRouter, null, createElement(TabsDndProvider, null, createElement(Card))));
}

/** What a screen reader reads after the card's name: the element the card's aria-describedby points to, and its text. */
function instructions(): { id: string; text: string } {
  const id = getBySelector("[data-card]").getAttribute("aria-describedby") ?? "";
  return { id, text: document.getElementById(id)?.textContent?.trim() ?? "" };
}

const COPY: Record<Locale, string> = {
  zh_CN: "要移动此项，请用鼠标拖动，或在触摸屏上按住后拖动。在目标位置松开即可放下，按 Esc 键取消。",
  en: "To move this item, drag it with the mouse, or touch and hold it and then drag. Release it where you want to drop it, or press Escape to cancel.",
};

const LOCALES: readonly Locale[] = ["zh_CN", "en"];

for (const locale of LOCALES) {
  describe(`TabsDndProvider drag instructions, ${locale}`, () => {
    test(`${locale}: a draggable is described in ${locale === "en" ? "English" : "Chinese"}, by the mouse and touch instructions`, () => {
      mount(locale);
      const { id, text } = instructions();
      // dnd-kit renders the element with an id of its own, which every draggable names.
      expect(id.startsWith("DndDescribedBy")).toBe(true);
      expect(text).toBe(COPY[locale]);
    });
  });
}

describe("TabsDndProvider drag instructions, changing the language", () => {
  test("the instructions follow a language chosen while the page is open", () => {
    mount("en");
    expect(instructions().text).toBe(COPY.en);

    act(() => {
      useI18nStore.setState({ language: "zh_CN", messages: zhCN });
    });
    expect(instructions().text).toBe(COPY.zh_CN);
  });
});
