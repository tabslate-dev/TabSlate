// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { create } from "zustand";
import type { SyncStatus } from "@/lib/sync-engine";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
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
// What the overlay measures: with the quota card collapsed, while the pointer is on the card, and without the card.
const COLLAPSED_HEIGHT = 140;
const EXPANDED_HEIGHT = 320;
const GUEST_HEIGHT = 60;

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

/** React derives onMouseEnter / onMouseLeave from mouseover / mouseout; no relatedTarget means the pointer came from or went outside the page. */
function movePointer(element: Element, type: "mouseover" | "mouseout"): void {
  act(() => {
    element.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
  });
}

interface SessionState {
  accessToken: string | null;
  refreshToken: string | null;
}

const useAuthStore = create<SessionState>()(() => ({ accessToken: "access", refreshToken: "refresh" }));

const replacer = createModuleReplacer();
let app: AppModules;
let SidebarProvider: typeof import("@/components/ui/sidebar").SidebarProvider;
let BookmarksSidebar: typeof import("@/components/dashboard/sidebar").BookmarksSidebar;
let view: RenderResult | null = null;
let fakeHeight = 0;
let originalOffsetHeight: PropertyDescriptor | undefined;
let originalResizeObserver: typeof ResizeObserver | undefined;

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

  // Only the overlay, the hook and the pinned body are under test; the rest of the sidebar is stubbed.
  await replacer.replace("@/store/auth-store", { useAuthStore });
  await replacer.replace("@/components/auth/auth-dialog", { AuthDialog: () => null });
  await replacer.replace("@/components/dashboard/sidebar/user-profile", { UserProfile: () => null });
  await replacer.replace("@/components/dashboard/sidebar/tags-section", { SidebarTagsSection: () => null });
  await replacer.replace("@/components/dashboard/sidebar/collection-dialog", { CollectionDialog: () => null });
  await replacer.replace("@/components/dashboard/sidebar/group-dialog", { GroupDialog: () => null });
  await replacer.replace("@/components/dashboard/sidebar/quota-card", {
    QuotaCard: () => createElement("div", { "data-probe": "quota-card" }),
  });
  // The release delay is the hook's default of 600 ms; a short one keeps these tests fast.
  const realHook = await importFresh<typeof import("@/hooks/use-settled-height")>("hooks/use-settled-height.ts");
  await replacer.replace("@/hooks/use-settled-height", {
    useSettledHeight: <T extends HTMLElement>() => realHook.useSettledHeight<T>(RELEASE_DELAY_MS),
  });

  ({ SidebarProvider } = await import("@/components/ui/sidebar"));
  ({ BookmarksSidebar } = await importFresh<typeof import("@/components/dashboard/sidebar")>(
    "components/dashboard/sidebar/index.tsx",
  ));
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

function sidebar(syncStatus: SyncStatus) {
  return createElement(
    MemoryRouter,
    null,
    createElement(
      SidebarProvider,
      null,
      createElement(BookmarksSidebar, { syncStatus, onForceSync: () => {} }),
    ),
  );
}

const reserve = () => getBySelector('[data-slot="sidebar-pinned"]').style.paddingBottom;
const quotaCard = () => getBySelector('[data-probe="quota-card"]');

beforeEach(() => {
  view?.unmount();
  FakeResizeObserver.instances = [];
  fakeHeight = COLLAPSED_HEIGHT;
  useAuthStore.setState({ accessToken: "access", refreshToken: "refresh" });
  view = render(app, sidebar("idle"));
});

describe("sidebar overlay hold", () => {
  test("the reserve follows the overlay again when the quota card unmounts under the pointer", async () => {
    movePointer(quotaCard(), "mouseover");
    fakeHeight = EXPANDED_HEIGHT;
    resize();
    expect(reserve()).toBe(`${COLLAPSED_HEIGHT}px`);

    // A forced logout removes the card without a mouseleave, and the overlay shrinks.
    act(() => {
      useAuthStore.setState({ accessToken: null, refreshToken: null });
    });
    expect(document.querySelector('[data-probe="quota-card"]')).toBeNull();
    fakeHeight = GUEST_HEIGHT;
    resize();
    await wait(RELEASE_DELAY_MS * 3);

    expect(reserve()).toBe(`${GUEST_HEIGHT}px`);
  });

  test("a re-render while the pointer is on the card keeps the hold", async () => {
    movePointer(quotaCard(), "mouseover");

    view?.rerender(sidebar("syncing"));
    fakeHeight = EXPANDED_HEIGHT;
    resize();
    await wait(RELEASE_DELAY_MS * 3);

    expect(reserve()).toBe(`${COLLAPSED_HEIGHT}px`);
  });

  test("leaving the card measures the overlay again once the release delay has passed", async () => {
    movePointer(quotaCard(), "mouseover");
    fakeHeight = EXPANDED_HEIGHT;
    resize();

    movePointer(quotaCard(), "mouseout");
    fakeHeight = COLLAPSED_HEIGHT + 10;
    await wait(RELEASE_DELAY_MS * 3);

    expect(reserve()).toBe(`${COLLAPSED_HEIGHT + 10}px`);
  });
});
