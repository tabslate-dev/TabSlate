// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import { validateChromeFile } from "@/lib/import-chrome";
import { validateTobyFile } from "@/lib/import-toby";
import type { ImportValidationErrorCode, ValidationResult } from "@/lib/import-types";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  render,
  setupDom,
  teardownDom,
  wait,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";

type Locale = "en" | "zh_CN";
type Source = "toby" | "chrome";

/**
 * The import dialog wrote "Chrome Bookmarks" into every language, and it showed the sentences its two file validators
 * returned as they were, in English. A Chinese UI read "上传 Chrome Bookmarks 导出文件" and explained every file that could
 * not be imported in English. The validators now return a code for each reason, and the dialog turns the code, and the
 * name of the source, into the interface language. The dialog tests render it through the real translation hook and the
 * real message files, as a Chinese UI would: English left behind shows up as the received text, and a missing message
 * cannot hide behind a translator that answers with the key. Assertions are on strings, because Bun takes minutes to
 * print a DOM element when an assertion on one fails.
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

/** The size limit both importers enforce, in bytes. */
const MAX_FILE_SIZE = 20 * 1024 * 1024;

/**
 * A file one byte over the limit. Both validators turn it down on its size alone, before they read it, so it needs no
 * content: a real 20 MB file in every test that uses one would only cost memory.
 */
function oversizedFile(name: string): File {
  const file = new File([], name);
  Object.defineProperty(file, "size", { value: MAX_FILE_SIZE + 1 });
  return file;
}

const textFile = (content: string, name: string) => new File([content], name);
const jsonFile = (value: object, name: string) => textFile(JSON.stringify(value), name);

const CHROME_DOCTYPE = "<!DOCTYPE NETSCAPE-Bookmark-file-1>";

const CHROME_EXPORT = `${CHROME_DOCTYPE}
<DL><p>
  <DT><H3>Bookmarks bar</H3>
  <DL><p>
    <DT><A HREF="https://example.com">Example</A>
  </DL><p>
</DL><p>`;

/** What Chrome writes for a bookmarks bar with nothing in it. */
const EMPTY_CHROME_EXPORT = `${CHROME_DOCTYPE}
<DL><p>
  <DT><H3>Bookmarks bar</H3>
  <DL><p>
  </DL><p>
</DL><p>`;

const TOBY_EXPORT = {
  version: 3,
  lists: [{ title: "Reading", cards: [{ title: "Example", url: "https://example.com" }] }],
};

interface ValidationCase {
  /** The importer whose validator gets the file. */
  source: Source;
  code: ImportValidationErrorCode;
  /** The file that earns the code, in words. */
  file: string;
  makeFile: () => File;
  /** The message the dialog shows for the code. */
  key: string;
  text: Record<Locale, string>;
}

/**
 * One file per code, the smallest that earns it. The English is what the validators returned before they returned
 * codes, character for character.
 */
const CASES: readonly ValidationCase[] = [
  {
    source: "chrome",
    code: "chrome_file_too_large",
    file: "a file over the size limit",
    makeFile: () => oversizedFile("bookmarks.html"),
    key: "import_errorChromeFileTooLarge",
    text: {
      en: "File too large. Chrome bookmark exports are typically under 10 MB.",
      zh_CN: "文件过大。Chrome 书签导出文件通常小于 10 MB。",
    },
  },
  {
    source: "chrome",
    code: "chrome_not_html",
    file: "a Toby export, a .json file",
    makeFile: () => jsonFile(TOBY_EXPORT, "toby.json"),
    key: "import_errorChromeNotHtml",
    text: {
      en: "Please upload an HTML file. Export from Chrome: Bookmarks Manager → ⋮ → Export bookmarks.",
      zh_CN: "请上传 HTML 文件。在 Chrome 中导出：书签管理器 → ⋮ → 导出书签。",
    },
  },
  {
    source: "chrome",
    code: "chrome_not_export",
    file: "an .html file without the bookmarks doctype",
    makeFile: () => textFile("<html><body>Not a bookmarks file</body></html>", "page.html"),
    key: "import_errorChromeNotExport",
    text: {
      en: "This doesn't look like a Chrome bookmarks export file.",
      zh_CN: "这看起来不是 Chrome 书签导出文件。",
    },
  },
  {
    source: "chrome",
    code: "chrome_no_bookmarks",
    file: "an export without a single bookmark",
    makeFile: () => textFile(EMPTY_CHROME_EXPORT, "bookmarks.html"),
    key: "import_errorChromeNoBookmarks",
    text: {
      en: "This export file contains no bookmarks to import.",
      zh_CN: "该导出文件中没有可导入的书签。",
    },
  },
  {
    source: "toby",
    code: "toby_file_too_large",
    file: "a file over the size limit",
    makeFile: () => oversizedFile("toby.json"),
    key: "import_errorTobyFileTooLarge",
    text: {
      en: "File too large. Toby exports are typically under 5 MB.",
      zh_CN: "文件过大。Toby 导出文件通常小于 5 MB。",
    },
  },
  {
    source: "toby",
    code: "toby_unrecognized_format",
    file: "a Chrome export, an .html file",
    makeFile: () => textFile(CHROME_EXPORT, "bookmarks.html"),
    key: "import_errorTobyUnrecognizedFormat",
    text: {
      en: "Unrecognized format. Please export from Toby as JSON (not HTML).",
      zh_CN: "无法识别的格式。请从 Toby 导出 JSON 格式（而非 HTML）。",
    },
  },
  {
    source: "toby",
    code: "toby_not_export",
    file: "a .json file that is not JSON",
    makeFile: () => textFile("not json", "toby.json"),
    key: "import_errorTobyNotExport",
    text: {
      en: "This doesn't look like a Toby export file.",
      zh_CN: "这看起来不是 Toby 导出文件。",
    },
  },
  {
    source: "toby",
    code: "toby_unsupported_version",
    file: "an export of version 2",
    makeFile: () => jsonFile({ version: 2, lists: [] }, "toby.json"),
    key: "import_errorTobyUnsupportedVersion",
    text: {
      en: "Unsupported Toby format version. Only v3 and v4 are supported.",
      zh_CN: "不支持的Toby格式版本。仅支持v3和v4。",
    },
  },
  {
    source: "toby",
    code: "toby_no_collections",
    file: "an export of version 3 without a list",
    makeFile: () => jsonFile({ version: 3, lists: [] }, "toby.json"),
    key: "import_errorTobyNoCollections",
    text: {
      en: "This export file contains no collections to import.",
      zh_CN: "该导出文件中没有可导入的收藏集。",
    },
  },
];

const VALIDATE: Record<Source, (file: File) => Promise<ValidationResult>> = {
  chrome: validateChromeFile,
  toby: validateTobyFile,
};

const invalid = (error: ImportValidationErrorCode): ValidationResult => ({ valid: false, error });

describe("the import validators", () => {
  for (const { source, code, file, makeFile } of CASES) {
    test(`${source}: ${file} is ${code}`, async () => {
      expect(await VALIDATE[source](makeFile())).toEqual(invalid(code));
    });
  }

  test("toby: JSON without a version and lists is toby_unrecognized_format, like a file that is not .json", async () => {
    expect(await validateTobyFile(jsonFile({}, "toby.json"))).toEqual(invalid("toby_unrecognized_format"));
  });

  test("toby: an export of version 3 whose lists are not a list is toby_unrecognized_format", async () => {
    expect(await validateTobyFile(jsonFile({ version: 3, lists: "none" }, "toby.json"))).toEqual(
      invalid("toby_unrecognized_format"),
    );
  });

  test("chrome: an export with a bookmark is valid, and says how many it holds", async () => {
    expect(await validateChromeFile(textFile(CHROME_EXPORT, "bookmarks.html"))).toEqual({
      valid: true,
      preview: { collections: 1, bookmarks: 1 },
    });
  });

  test("toby: an export of version 3 with a card is valid, and says how many it holds", async () => {
    expect(await validateTobyFile(jsonFile(TOBY_EXPORT, "toby.json"))).toEqual({
      valid: true,
      preview: { collections: 1, bookmarks: 1 },
    });
  });
});

const textOf = (element: Element | null) => element?.textContent?.trim() ?? "";

/** The text an element holds directly: the dialog's description holds its step counter in an element of its own. */
function ownText(element: Element): string {
  return Array.from(element.childNodes)
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent ?? "")
    .join("")
    .trim();
}

/** The dialog is portaled out of the container. */
const dialog = () => getBySelector('[role="dialog"]');

/** The element the dialog points to with the attribute: its title for aria-labelledby, its description for aria-describedby. */
function referenced(attribute: "aria-labelledby" | "aria-describedby"): Element {
  const id = dialog().getAttribute(attribute);
  const element = id ? document.getElementById(id) : null;
  if (!element) {
    throw new Error(`The dialog has no ${attribute}`);
  }
  return element;
}

/** The failed validation's alert: the only one on the upload step once a file was refused. */
const failure = () => getBySelector('[role="alert"]', dialog());

interface DialogCopy {
  /** The two sources, as the cards on the first step and the labels after them name them. */
  toby: string;
  chrome: string;
  /** What the cards say under their names. It was in both languages already, so it finds a card whatever its name says. */
  descriptions: Record<Source, string>;
  chromeHint: string;
  /** The title and the description of the dialog once Chrome is chosen. */
  titleChrome: string;
  descriptionChrome: string;
  validationFailed: string;
  /** The offer to take the file to the other importer. */
  switchToChrome: string;
  switchToToby: string;
}

const COPY: Record<Locale, DialogCopy> = {
  zh_CN: {
    toby: "Toby",
    chrome: "Chrome 书签",
    descriptions: {
      toby: "从 Toby JSON 导出文件导入列表、卡片和标签。",
      chrome: "从 Chrome HTML 导出文件导入文件夹和书签。",
    },
    chromeHint: "请上传 Chrome 书签 HTML 导出文件。",
    titleChrome: "从 Chrome 书签 导入",
    descriptionChrome: "上传 Chrome 书签 导出文件，确认格式无误。",
    validationFailed: "验证失败",
    switchToChrome: "切换至 Chrome 书签 导入",
    switchToToby: "切换至 Toby 导入",
  },
  en: {
    toby: "Toby",
    chrome: "Chrome Bookmarks",
    descriptions: {
      toby: "Import lists, cards, and labels from a Toby JSON export.",
      chrome: "Import folders and bookmarks from a Chrome HTML export.",
    },
    chromeHint: "Upload a Chrome bookmarks HTML export.",
    titleChrome: "Import from Chrome Bookmarks",
    descriptionChrome: "Upload your Chrome Bookmarks export file and confirm it looks valid.",
    validationFailed: "Validation failed",
    switchToChrome: "Switch to Chrome Bookmarks import",
    switchToToby: "Switch to Toby import",
  },
};

/** Opens the dialog in the language, in place of whatever the last test showed. */
function open(locale: Locale): void {
  useI18nStore.setState({ language: locale, messages: locale === "en" ? en : zhCN });
  view?.unmount();
  view = render(
    app,
    createElement(MemoryRouter, null, createElement(ImportDialog, { open: true, onOpenChange: () => {} })),
  );
}

/** Chooses the source and hands the dialog the file, then lets it validate. */
async function upload(locale: Locale, source: Source, file: File): Promise<void> {
  open(locale);
  click(getByText(COPY[locale].descriptions[source]));
  const input = getBySelector<HTMLInputElement>('input[type="file"]');
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await wait(50);
}

const LOCALES: readonly Locale[] = ["zh_CN", "en"];

for (const locale of LOCALES) {
  const copy = COPY[locale];

  describe(`ImportDialog, ${locale}`, () => {
    test(`${locale}: the source cards are named "${copy.toby}" and "${copy.chrome}"`, () => {
      open(locale);
      expect(Array.from(dialog().querySelectorAll("button .font-medium"), textOf)).toEqual([copy.toby, copy.chrome]);
    });

    test(`${locale}: once Chrome is chosen, the title, the description and the source box name it "${copy.chrome}"`, () => {
      open(locale);
      click(getByText(copy.descriptions.chrome));
      expect({
        title: textOf(referenced("aria-labelledby")),
        description: ownText(referenced("aria-describedby")),
        sourceBox: textOf(getByText(copy.chromeHint).previousElementSibling),
      }).toEqual({
        title: copy.titleChrome,
        description: copy.descriptionChrome,
        sourceBox: copy.chrome,
      });
    });

    test(`${locale}: a Chrome export given to the Toby importer offers to switch to "${copy.chrome}"`, async () => {
      await upload(locale, "toby", textFile(CHROME_EXPORT, "bookmarks.html"));
      expect(Array.from(failure().querySelectorAll("button"), textOf)).toEqual([copy.switchToChrome]);
    });

    test(`${locale}: a Toby export given to the Chrome importer offers to switch to "${copy.toby}"`, async () => {
      await upload(locale, "chrome", jsonFile(TOBY_EXPORT, "toby.json"));
      expect(Array.from(failure().querySelectorAll("button"), textOf)).toEqual([copy.switchToToby]);
    });

    for (const { source, code, file, makeFile, text } of CASES) {
      test(`${locale}: ${source}, ${file}: the alert says "${text[locale]}" (${code})`, async () => {
        await upload(locale, source, makeFile());
        expect({
          title: textOf(getBySelector('[data-slot="alert-title"]', failure())),
          message: textOf(getBySelector('[data-slot="alert-description"] p', failure())),
        }).toEqual({ title: copy.validationFailed, message: text[locale] });
      });
    }
  });
}

/** The messages this change added. The dialog's other source messages, hints and descriptions already existed. */
const NEW_MESSAGES: Record<string, Record<Locale, string>> = {
  import_sourceChrome: { en: COPY.en.chrome, zh_CN: COPY.zh_CN.chrome },
};
for (const { key, text } of CASES) {
  NEW_MESSAGES[key] = text;
}

/** What a locale file holds for each key: its message, or undefined when it has no such message. */
function messagesOf(
  messages: Record<string, { message: string }>,
  keys: readonly string[],
): Record<string, string | undefined> {
  return Object.fromEntries(keys.map((key) => [key, messages[key]?.message]));
}

describe("messages", () => {
  const keys = Object.keys(NEW_MESSAGES);

  test("each new message exists in English, and says what the validators and the dialog used to say", () => {
    expect(messagesOf(en, keys)).toEqual(
      Object.fromEntries(Object.entries(NEW_MESSAGES).map(([key, texts]) => [key, texts.en])),
    );
  });

  test("each new message exists in Chinese", () => {
    expect(messagesOf(zhCN, keys)).toEqual(
      Object.fromEntries(Object.entries(NEW_MESSAGES).map(([key, texts]) => [key, texts.zh_CN])),
    );
  });
});
