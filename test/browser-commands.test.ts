// @ts-expect-error Bun provides this test module at runtime.
import { describe, expect, test } from "bun:test";
import { importFresh } from "./helpers/module-replacer";

const { findSaveShortcut, findSearchShortcut } = await importFresh<typeof import("@/lib/browser/commands")>("lib/browser/commands.ts");

describe("findSaveShortcut", () => {
  test("returns the keys bound to the popup", () => {
    expect(findSaveShortcut([
      { name: "open-search", shortcut: "Ctrl+Shift+K" },
      { name: "_execute_action", shortcut: "Ctrl+Shift+S" },
    ])).toBe("Ctrl+Shift+S");
  });
  test("returns an empty string when the user removed the binding", () => {
    expect(findSaveShortcut([{ name: "_execute_action", shortcut: "" }])).toBe("");
  });
  test("returns an empty string when the command is missing", () => {
    expect(findSaveShortcut([])).toBe("");
  });
});

describe("findSearchShortcut", () => {
  test("returns the keys bound to the global search", () => {
    expect(findSearchShortcut([
      { name: "_execute_action", shortcut: "Ctrl+Shift+S" },
      { name: "open-search", shortcut: "Ctrl+Shift+K" },
    ])).toBe("Ctrl+Shift+K");
  });
  test("returns an empty string when the binding was removed or the command is missing", () => {
    expect(findSearchShortcut([{ name: "open-search", shortcut: "" }])).toBe("");
    expect(findSearchShortcut([])).toBe("");
  });
});
