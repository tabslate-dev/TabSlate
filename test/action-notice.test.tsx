// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, createElement } from "react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { createModuleReplacer } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  installAppModules,
  pressKey,
  render,
  setupDom,
  teardownDom,
  wait,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";

const PLAIN_MS = 60;
const UNDO_MS = 160;
const replacer = createModuleReplacer();
let app: AppModules;
let noticeStore: typeof import("@/store/action-notice-store");
let ActionNotice: typeof import("@/components/dashboard/action-notice").ActionNotice;
let view: RenderResult | null = null;
let originalDurations = { plain: 0, undo: 0 };

function GoToArchive() {
  const navigate = useNavigate();
  return createElement("button", { type: "button", "data-go": "", onClick: () => navigate("/archive") });
}

beforeAll(async () => {
  setupDom();
  app = await installAppModules(replacer);
  noticeStore = await import("@/store/action-notice-store");
  ({ ActionNotice } = await import("@/components/dashboard/action-notice"));
  originalDurations = { ...noticeStore.ACTION_NOTICE_DURATIONS };
  noticeStore.ACTION_NOTICE_DURATIONS.plain = PLAIN_MS;
  noticeStore.ACTION_NOTICE_DURATIONS.undo = UNDO_MS;
});

afterAll(async () => {
  view?.unmount();
  noticeStore.ACTION_NOTICE_DURATIONS.plain = originalDurations.plain;
  noticeStore.ACTION_NOTICE_DURATIONS.undo = originalDurations.undo;
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  act(() => {
    noticeStore.useActionNoticeStore.getState().dismiss();
  });
});

const state = () => noticeStore.useActionNoticeStore.getState();
const show = (content: import("@/store/action-notice-store").ActionNoticeContent) => {
  act(() => {
    state().show(content);
  });
};
const status = () => document.querySelector('[role="status"]');

function renderNotice(): void {
  view = render(
    app,
    createElement(
      MemoryRouter,
      { initialEntries: ["/"] },
      createElement(ActionNotice),
      createElement(GoToArchive),
      createElement("input", { "data-field": "" }),
    ),
  );
}

describe("action notice store", () => {
  test("a plain notice goes away after its duration", async () => {
    show({ tone: "success", message: "Saved" });
    expect(state().notice?.message).toBe("Saved");
    await wait(PLAIN_MS + 60);
    expect(state().notice).toBeNull();
  });

  test("a notice with an undo stays longer", async () => {
    show({ tone: "success", message: "Moved", undo: () => ({ tone: "success", message: "Undone" }) });
    await wait(PLAIN_MS + 40);
    expect(state().notice?.message).toBe("Moved");
    await wait(UNDO_MS);
    expect(state().notice).toBeNull();
  });

  test("a new notice replaces the old one, takes its undo away and gets its own time", async () => {
    show({ tone: "success", message: "First", undo: () => ({ tone: "success", message: "Undone" }) });
    await wait(30);
    show({ tone: "error", message: "Second" });
    expect(state().takeUndo()).toBeUndefined();
    expect(state().notice?.message).toBe("Second");
    await wait(PLAIN_MS + 60);
    expect(state().notice).toBeNull();
  });

  test("pause holds the notice and resume continues with the time that was left", async () => {
    show({ tone: "success", message: "Held" });
    await wait(20);
    act(() => {
      state().pause();
    });
    await wait(PLAIN_MS * 3);
    expect(state().notice?.message).toBe("Held");
    act(() => {
      state().resume();
    });
    await wait(PLAIN_MS + 60);
    expect(state().notice).toBeNull();
  });

  test("the undo is handed out once and removes the notice", () => {
    const undo = () => ({ tone: "success" as const, message: "Undone" });
    show({ tone: "success", message: "Moved", undo });
    expect(state().takeUndo() === undo).toBe(true);
    expect(state().notice).toBeNull();
    expect(state().takeUndo()).toBeUndefined();
  });
});

describe("ActionNotice", () => {
  test("shows the message as a status and lets clicks through when it has no action", () => {
    renderNotice();
    expect(status()).toBeNull();
    show({ tone: "success", message: "Copied" });
    const notice = getBySelector('[role="status"]');
    expect(notice.textContent).toContain("Copied");
    expect(notice.className).toContain("pointer-events-none");
    expect(notice.querySelector("[data-notice-undo]")).toBeNull();
  });

  test("an error uses the destructive style", () => {
    renderNotice();
    show({ tone: "error", message: "Failed" });
    expect(getBySelector('[role="status"]').className).toContain("text-destructive");
  });

  test("a link makes the notice clickable", () => {
    renderNotice();
    show({ tone: "success", message: "Archived", link: { label: "Open Archive", to: "/archive" } });
    expect(getBySelector('[role="status"]').className).toContain("pointer-events-auto");
    expect(getBySelector('[role="status"] a').getAttribute("href")).toBe("/archive");
  });

  test("Undo runs the undo and shows the notice it returns", async () => {
    const undo = mock(async () => ({ tone: "success" as const, message: "Undone" }));
    renderNotice();
    show({ tone: "success", message: "Moved", undo });
    await act(async () => {
      click(getBySelector("[data-notice-undo]"));
    });
    expect(undo).toHaveBeenCalledTimes(1);
    expect(getBySelector('[role="status"]').textContent).toContain("Undone");
    expect(document.querySelector("[data-notice-undo]")).toBeNull();
  });

  test("Cmd or Ctrl+Z triggers the undo, but not from a text field", async () => {
    const undo = mock(() => ({ tone: "success" as const, message: "Undone" }));
    renderNotice();
    show({ tone: "success", message: "Moved", undo });

    pressKey(getBySelector("[data-field]"), "z", { metaKey: true, ctrlKey: true });
    expect(undo).not.toHaveBeenCalled();

    await act(async () => {
      pressKey(document.body, "z", { metaKey: true, ctrlKey: true });
    });
    expect(undo).toHaveBeenCalledTimes(1);
    expect(getBySelector('[role="status"]').textContent).toContain("Undone");
  });

  // bun fails a test that leaves an unhandled rejection behind, so the tests below guard against that as well.
  test("Undo that rejects shows an error notice that offers no undo", async () => {
    const undo = mock(async () => {
      throw new Error("IndexedDB read failed");
    });
    renderNotice();
    show({ tone: "success", message: "Archived", undo });
    await act(async () => {
      click(getBySelector("[data-notice-undo]"));
    });
    expect(undo).toHaveBeenCalledTimes(1);
    const notice = getBySelector('[role="status"]');
    expect(notice.textContent).toContain("actionNotice_undoFailed");
    expect(notice.className).toContain("text-destructive");
    expect(notice.querySelector("[data-notice-undo]")).toBeNull();
  });

  test("Cmd or Ctrl+Z reports an undo that rejects and does not run it again", async () => {
    const undo = mock(async () => {
      throw new Error("IndexedDB write failed");
    });
    renderNotice();
    show({ tone: "success", message: "Moved", undo });

    await act(async () => {
      pressKey(document.body, "z", { metaKey: true, ctrlKey: true });
    });
    expect(getBySelector('[role="status"]').textContent).toContain("actionNotice_undoFailed");

    await act(async () => {
      pressKey(document.body, "z", { metaKey: true, ctrlKey: true });
    });
    expect(undo).toHaveBeenCalledTimes(1);
  });

  test("an undo that throws before it returns is reported too", async () => {
    const undo = mock(() => {
      throw new Error("not a promise");
    });
    renderNotice();
    show({ tone: "success", message: "Moved", undo });
    await act(async () => {
      click(getBySelector("[data-notice-undo]"));
    });
    expect(undo).toHaveBeenCalledTimes(1);
    expect(getBySelector('[role="status"]').textContent).toContain("actionNotice_undoFailed");
  });

  test("keyboard focus on the notice holds it", async () => {
    renderNotice();
    show({ tone: "success", message: "Moved", undo: () => ({ tone: "success", message: "Undone" }) });
    const button = getBySelector<HTMLButtonElement>("[data-notice-undo]");
    act(() => {
      button.focus();
    });
    await wait(UNDO_MS + 80);
    expect(status()).not.toBeNull();
    act(() => {
      button.blur();
    });
    await wait(UNDO_MS + 80);
    expect(status()).toBeNull();
  });

  test("a notice does not follow the user to another page", () => {
    renderNotice();
    show({ tone: "success", message: "Archived" });
    click(getBySelector("[data-go]"));
    expect(status()).toBeNull();
    expect(state().notice).toBeNull();
  });

  test("unmounting removes the notice", () => {
    renderNotice();
    show({ tone: "success", message: "Archived" });
    view?.unmount();
    view = null;
    expect(state().notice).toBeNull();
  });
});
