import { create } from "zustand";

export type ActionNoticeTone = "success" | "error" | "info";

export interface ActionNoticeLink {
  label: string;
  to: string;
}

export interface ActionNoticeContent {
  message: string;
  tone: ActionNoticeTone;
  /** A page that shows the result, e.g. the Archive. */
  link?: ActionNoticeLink;
  /** Reverts the reported action and returns the notice that reports how the undo went. */
  undo?: () => ActionNoticeContent | Promise<ActionNoticeContent>;
}

export interface ShownActionNotice extends ActionNoticeContent {
  /** Distinguishes one showing from the next, even when the content is the same. */
  id: number;
}

/** How long a notice stays, in ms: `undo` when it offers an undo, `plain` otherwise. Tests shorten these. */
export const ACTION_NOTICE_DURATIONS = { plain: 3000, undo: 8000 };

interface ActionNoticeState {
  notice: ShownActionNotice | null;
  /** Shows a notice, replacing the current one together with its undo. */
  show: (content: ActionNoticeContent) => void;
  dismiss: () => void;
  /** Stops the countdown, e.g. while the pointer is on the notice. */
  pause: () => void;
  /** Continues the countdown with the time that was left. */
  resume: () => void;
  /** Hands out the current notice's undo, once, and removes the notice. */
  takeUndo: () => ActionNoticeContent["undo"];
}

let _noticeTimer: ReturnType<typeof setTimeout> | null = null;
let _noticeDeadline = 0;
let _noticeRemaining = 0;
let _nextNoticeId = 0;

function clearNoticeTimer(): void {
  if (_noticeTimer) {
    clearTimeout(_noticeTimer);
    _noticeTimer = null;
  }
}

/** The one floating notice of the dashboard. Never persisted. */
export const useActionNoticeStore = create<ActionNoticeState>()((set, get) => {
  const startTimer = (id: number, ms: number): void => {
    clearNoticeTimer();
    _noticeDeadline = Date.now() + ms;
    _noticeTimer = setTimeout(() => {
      _noticeTimer = null;
      if (get().notice?.id === id) {
        set({ notice: null });
      }
    }, ms);
  };

  return {
    notice: null,

    show: (content) => {
      _nextNoticeId += 1;
      const id = _nextNoticeId;
      _noticeRemaining = 0;
      set({ notice: { ...content, id } });
      startTimer(id, content.undo ? ACTION_NOTICE_DURATIONS.undo : ACTION_NOTICE_DURATIONS.plain);
    },

    dismiss: () => {
      clearNoticeTimer();
      _noticeRemaining = 0;
      if (get().notice) {
        set({ notice: null });
      }
    },

    pause: () => {
      if (!_noticeTimer) {
        return;
      }
      _noticeRemaining = Math.max(1, _noticeDeadline - Date.now());
      clearNoticeTimer();
    },

    resume: () => {
      const current = get().notice;
      if (!current || _noticeTimer || _noticeRemaining === 0) {
        return;
      }
      const remaining = _noticeRemaining;
      _noticeRemaining = 0;
      startTimer(current.id, remaining);
    },

    takeUndo: () => {
      const undo = get().notice?.undo;
      if (!undo) {
        return undefined;
      }
      clearNoticeTimer();
      _noticeRemaining = 0;
      set({ notice: null });
      return undo;
    },
  };
});
