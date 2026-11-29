// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { create } from "zustand";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import type { ApiUser } from "@/lib/api";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import { getBySelector, installAppModules, render, setupDom, teardownDom, type AppModules, type RenderResult } from "./helpers/dom-environment";

type Locale = "en" | "zh_CN";

/**
 * The plan card of the settings dialog was titled with the plan's code: the message "$1 Account" ("$1 账户") with free,
 * pro or premium in it, which the stylesheet capitalizes. A Chinese UI read "Free 账户". Each plan the app knows now has
 * a title of its own, and a code it does not know (the server may add plans) keeps the generic title with the code in
 * it, which is better than naming the wrong plan. These tests render the dialog on its plan tab through the real
 * translation hook and the real message files, as a Chinese UI would: the code left in a title shows up as the received
 * text, and a missing message cannot hide behind a translator that answers with the key. Assertions are on strings,
 * because Bun takes minutes to print a DOM element when an assertion on one fails.
 */
const replacer = createModuleReplacer();
const originalChrome = Reflect.get(globalThis, "chrome");
let app: AppModules;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let usePlanStore: typeof import("@/store/plan-store").usePlanStore;
let SettingsDialog: typeof import("@/components/dashboard/settings-dialog").SettingsDialog;
let view: RenderResult | null = null;

interface AuthStub {
  user: ApiUser | null;
  requestAccountDeletion: () => Promise<{ scheduled_at: number; executes_at: number }>;
  logout: () => void;
}

/** The settings dialog reads the signed-in user; the real store would persist through the extension's storage. */
const useAuthStore = create<AuthStub>()(() => ({
  user: null,
  requestAccountDeletion: async () => ({ scheduled_at: 0, executes_at: 0 }),
  logout: () => {},
}));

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
  await replacer.replace("@/store/auth-store", { useAuthStore });
  ({ usePlanStore } = await import("@/store/plan-store"));
  ({ SettingsDialog } = await importFresh<typeof import("@/components/dashboard/settings-dialog")>("components/dashboard/settings-dialog.tsx"));
  // When it opens, the dialog asks the permissions API for the state of its search overlay switch, and skips that when
  // there is none. Set last: the modules above must not capture this stand-in when they load.
  Reflect.set(globalThis, "chrome", {});
});

afterAll(async () => {
  view?.unmount();
  useI18nStore.setState({ language: "auto", messages: null });
  replacer.restore();
  Reflect.set(globalThis, "chrome", originalChrome);
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
});

/**
 * The title of the plan card when the plan store holds a subscription to the plan, or none for null, in the language.
 * The dialog is portaled out of the container, so its title is found from the document: it is the only h3 of the tab.
 */
function planCardTitle(locale: Locale, plan: string | null): string {
  usePlanStore.setState({ subscription: plan === null ? null : { plan, status: "ACTIVE", expires_at: null } });
  useI18nStore.setState({ language: locale, messages: locale === "en" ? en : zhCN });
  view?.unmount();
  view = render(app, createElement(SettingsDialog, { open: true, onOpenChange: () => {}, initialTab: "plan" }));
  return getBySelector('[role="dialog"] h3').textContent?.trim() ?? "";
}

interface PlanCase {
  /** What the plan store holds, for the test names. */
  subscription: string;
  /** The plan code of the subscription, or null when there is no subscription. */
  plan: string | null;
  title: Record<Locale, string>;
}

const CASES: readonly PlanCase[] = [
  { subscription: "a subscription to free", plan: "free", title: { en: "Free Account", zh_CN: "免费版账户" } },
  { subscription: "a subscription to pro", plan: "pro", title: { en: "Pro Account", zh_CN: "专业版账户" } },
  { subscription: "a subscription to premium", plan: "premium", title: { en: "Premium Account", zh_CN: "高级版账户" } },
  // Without a subscription an account is on the free plan.
  { subscription: "no subscription", plan: null, title: { en: "Free Account", zh_CN: "免费版账户" } },
  // The generic title takes the code as it is. It is not translated, and the stylesheet gives it a capital letter.
  { subscription: "a subscription to team, a plan the app does not know", plan: "team", title: { en: "team Account", zh_CN: "team 账户" } },
];

const LOCALES: readonly Locale[] = ["zh_CN", "en"];

for (const locale of LOCALES) {
  describe(`settings dialog plan card, ${locale}`, () => {
    for (const { subscription, plan, title } of CASES) {
      test(`${locale}: with ${subscription}, the card is titled "${title[locale]}"`, () => {
        expect(planCardTitle(locale, plan)).toBe(title[locale]);
      });
    }
  });
}
