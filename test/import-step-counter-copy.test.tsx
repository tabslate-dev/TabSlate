// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  render,
  setupDom,
  teardownDom,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";

type Locale = "en" | "zh_CN";

/**
 * The import dialog counted its steps with "Step {n} of 4" written into the markup, so a Chinese UI read "STEP 1 OF 4"
 * above every Chinese description. The counter is now one message with the step and the number of steps as its two
 * numbers. These tests render the dialog through the real translation hook and the real message files, as a Chinese UI
 * would: English left behind shows up as the received text, and a missing message cannot hide behind a translator that
 * answers with the key. Assertions are on strings, because Bun takes minutes to print a DOM element when an assertion
 * on one fails.
 */
const replacer = createModuleReplacer();
let app: AppModules;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let ImportDialog: typeof import("@/components/dashboard/import-dialog").ImportDialog;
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
  ({ ImportDialog } = await importFresh<typeof import("@/components/dashboard/import-dialog")>(
    "components/dashboard/import-dialog.tsx",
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
  // The dialog loads the archived and trashed bookmarks when it opens, unless the store says it already has them.
  app.useBookmarksStore.setState({ _archivedLoaded: true, _trashedLoaded: true });
});

/** What a locale file holds for the key, or undefined when it has no such message. */
function messageOf(messages: Record<string, { message: string }>, key: string): string | undefined {
  return messages[key]?.message;
}

/** Opens the dialog in the language, in place of whatever the last test showed. */
function open(locale: Locale): void {
  useI18nStore.setState({ language: locale, messages: locale === "en" ? en : zhCN });
  view?.unmount();
  view = render(
    app,
    createElement(MemoryRouter, null, createElement(ImportDialog, { open: true, onOpenChange: () => {} })),
  );
}

const textOf = (element: Element | null) => element?.textContent?.trim() ?? "";

/** The step counter: the element of its own at the start of the dialog's description, which Radix points aria-describedby at. */
function stepCounter(): string {
  const dialog = getBySelector('[role="dialog"]');
  const id = dialog.getAttribute("aria-describedby");
  const description = id ? document.getElementById(id) : null;
  return textOf(description?.querySelector("span") ?? null);
}

interface Copy {
  firstStep: string;
  secondStep: string;
}

const COPY: Record<Locale, Copy> = {
  zh_CN: { firstStep: "第 1 步，共 4 步", secondStep: "第 2 步，共 4 步" },
  // The counter is shown in capitals by CSS, as it was.
  en: { firstStep: "Step 1 of 4", secondStep: "Step 2 of 4" },
};

const LOCALES: readonly Locale[] = ["zh_CN", "en"];

for (const locale of LOCALES) {
  const copy = COPY[locale];
  const messages: Record<string, { message: string }> = locale === "en" ? en : zhCN;

  describe(`import dialog step counter, ${locale}`, () => {
    test(`${locale}: the first step is counted "${copy.firstStep}"`, () => {
      open(locale);
      expect(stepCounter()).toBe(copy.firstStep);
    });

    test(`${locale}: once a source is chosen the counter reads "${copy.secondStep}"`, () => {
      open(locale);
      click(getByText(messageOf(messages, "import_chromeDesc") ?? ""));
      expect(stepCounter()).toBe(copy.secondStep);
    });
  });
}

describe("messages", () => {
  test("the new message exists in both locale files, in English and in Chinese", () => {
    expect(messageOf(en, "import_stepIndicator")).toBe("Step $1 of $2");
    expect(messageOf(zhCN, "import_stepIndicator")).toBe("第 $1 步，共 $2 步");
  });
});
