// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { createModuleReplacer } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  installAppModules,
  render,
  setupDom,
  teardownDom,
  wait,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";

const RELEASE_DELAY_MS = 20;

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }

  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

/** Reports a size change to every observer, the way the browser would after a layout change. */
function resize(): void {
  act(() => {
    for (const instance of FakeResizeObserver.instances) {
      instance.callback([], instance);
    }
  });
}

const replacer = createModuleReplacer();
let app: AppModules;
let useSettledHeight: typeof import("@/hooks/use-settled-height").useSettledHeight;
let view: RenderResult | null = null;
let fakeHeight = 0;
let originalOffsetHeight: PropertyDescriptor | undefined;
let originalResizeObserver: typeof ResizeObserver | undefined;

function Probe() {
  const settled = useSettledHeight<HTMLDivElement>(RELEASE_DELAY_MS);
  return createElement(
    "div",
    null,
    createElement("div", { ref: settled.ref }),
    createElement("output", { "data-height": "" }, String(settled.height)),
    createElement("button", { type: "button", "data-hold": "", onClick: settled.hold }),
    createElement("button", { type: "button", "data-release": "", onClick: settled.release }),
  );
}

const shownHeight = () => getBySelector("[data-height]").textContent;

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  originalOffsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get: () => fakeHeight,
  });
  originalResizeObserver = globalThis.ResizeObserver;
  Reflect.set(globalThis, "ResizeObserver", FakeResizeObserver);
  ({ useSettledHeight } = await import("@/hooks/use-settled-height"));
});

afterAll(async () => {
  view?.unmount();
  if (originalOffsetHeight) {
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", originalOffsetHeight);
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
  }
  Reflect.set(globalThis, "ResizeObserver", originalResizeObserver);
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  FakeResizeObserver.instances = [];
  fakeHeight = 120;
  view = render(app, createElement(Probe));
});

describe("useSettledHeight", () => {
  test("reports the element's height once it is mounted", () => {
    expect(shownHeight()).toBe("120");
  });

  test("follows size changes", () => {
    fakeHeight = 200;
    resize();
    expect(shownHeight()).toBe("200");
  });

  test("keeps the last height while it is held", () => {
    click(getBySelector("[data-hold]"));
    fakeHeight = 400;
    resize();
    expect(shownHeight()).toBe("120");
  });

  test("measures again once the release delay has passed", async () => {
    click(getBySelector("[data-hold]"));
    fakeHeight = 400;
    resize();
    click(getBySelector("[data-release]"));
    expect(shownHeight()).toBe("120");

    fakeHeight = 150;
    await wait(RELEASE_DELAY_MS * 3);
    expect(shownHeight()).toBe("150");
  });

  test("a new hold cancels a release that has not happened yet", async () => {
    click(getBySelector("[data-hold]"));
    click(getBySelector("[data-release]"));
    click(getBySelector("[data-hold]"));
    fakeHeight = 500;
    await wait(RELEASE_DELAY_MS * 3);
    resize();
    expect(shownHeight()).toBe("120");
  });
});
