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
  targets = new Set<Element>();

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.targets.add(target);
  }

  unobserve(target: Element): void {
    this.targets.delete(target);
  }

  disconnect(): void {
    this.targets.clear();
  }
}

/** Reports a size change to every observer that still watches something, the way the browser would after a layout change. */
function resize(): void {
  act(() => {
    for (const instance of FakeResizeObserver.instances) {
      if (instance.targets.size > 0) {
        instance.callback([], instance);
      }
    }
  });
}

/** Whether a live observer is watching the element. */
function isObserved(element: Element): boolean {
  return FakeResizeObserver.instances.some((instance) => instance.targets.has(element));
}

const replacer = createModuleReplacer();
let app: AppModules;
let useSettledHeight: typeof import("@/hooks/use-settled-height").useSettledHeight;
let view: RenderResult | null = null;
let fakeHeight = 0;
let originalOffsetHeight: PropertyDescriptor | undefined;
let originalResizeObserver: typeof ResizeObserver | undefined;

interface ProbeProps {
  /** Whether the measured element is in the tree. */
  attached?: boolean;
  /** A different key replaces the measured element with a new node. */
  nodeKey?: string;
}

function Probe({ attached = true, nodeKey = "first" }: ProbeProps) {
  const settled = useSettledHeight<HTMLDivElement>(RELEASE_DELAY_MS);
  return createElement(
    "div",
    null,
    attached ? createElement("div", { key: nodeKey, ref: settled.ref, "data-target": "" }) : null,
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

  test("measures and observes an element that attaches after the first render", () => {
    view?.unmount();
    FakeResizeObserver.instances = [];
    const probe = render(app, createElement(Probe, { attached: false }));
    view = probe;
    expect(shownHeight()).toBe("0");

    probe.rerender(createElement(Probe, { attached: true }));

    expect(shownHeight()).toBe("120");
    expect(isObserved(getBySelector("[data-target]"))).toBe(true);

    fakeHeight = 200;
    resize();
    expect(shownHeight()).toBe("200");
  });

  test("observes a replacement element and stops observing the old one", () => {
    const first = getBySelector("[data-target]");
    expect(isObserved(first)).toBe(true);

    fakeHeight = 80;
    view?.rerender(createElement(Probe, { nodeKey: "second" }));
    const second = getBySelector("[data-target]");

    expect(second === first).toBe(false);
    expect(isObserved(second)).toBe(true);
    expect(isObserved(first)).toBe(false);
    expect(shownHeight()).toBe("80");

    fakeHeight = 90;
    resize();
    expect(shownHeight()).toBe("90");
  });

  test("a release that is pending when the element is replaced still measures the new element", async () => {
    click(getBySelector("[data-hold]"));
    click(getBySelector("[data-release]"));

    fakeHeight = 90;
    view?.rerender(createElement(Probe, { nodeKey: "second" }));
    expect(shownHeight()).toBe("90");

    fakeHeight = 95;
    await wait(RELEASE_DELAY_MS * 3);
    expect(shownHeight()).toBe("95");
  });

  test("a hold ends when its element detaches, so a replacement is measured at once", () => {
    expect(shownHeight()).toBe("120");
    click(getBySelector("[data-hold]"));

    view?.rerender(createElement(Probe, { attached: false }));
    fakeHeight = 80;
    view?.rerender(createElement(Probe, { nodeKey: "second" }));

    expect(shownHeight()).toBe("80");
  });
});
