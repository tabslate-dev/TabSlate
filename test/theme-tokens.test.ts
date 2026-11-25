// @ts-expect-error Bun provides this test module at runtime.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const css = readFileSync(join(process.cwd(), "assets", "globals.css"), "utf8");

/** The declarations of the first rule that starts with `selector {`. */
function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) {
    throw new Error(`globals.css has no ${selector} block`);
  }
  return css.slice(start, css.indexOf("\n}", start));
}

test("the light theme defines the canvas and selection tokens", () => {
  const light = block(":root");
  expect(light).toContain("--canvas: oklch(0.976 0 0);");
  expect(light).toContain("--selection: oklch(0.526 0.199 268);");
  expect(light).toContain("--selection-foreground: oklch(1 0 0);");
});

test("the dark theme defines the canvas and selection tokens", () => {
  const dark = block(".dark");
  expect(dark).toContain("--canvas: oklch(0.178 0 0);");
  expect(dark).toContain("--selection: oklch(0.707 0.153 272);");
  expect(dark).toContain("--selection-foreground: oklch(0.178 0 0);");
});

test("the tokens are Tailwind colours", () => {
  const theme = block("@theme inline");
  expect(theme).toContain("--color-canvas: var(--canvas);");
  expect(theme).toContain("--color-selection: var(--selection);");
  expect(theme).toContain("--color-selection-foreground: var(--selection-foreground);");
});
