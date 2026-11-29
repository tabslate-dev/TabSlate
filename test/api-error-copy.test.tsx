// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createElement, type ReactNode } from "react";
import { create, type StoreApi, type UseBoundStore } from "zustand";
import en from "../public/_locales/en/messages.json";
import zhCN from "../public/_locales/zh_CN/messages.json";
import type { ApiUser } from "@/lib/api";
import { createModuleReplacer, importFresh } from "./helpers/module-replacer";
import {
  click,
  getBySelector,
  getByText,
  installAppModules,
  render,
  setupDom,
  submitForm,
  teardownDom,
  typeInto,
  wait,
  type AppModules,
  type RenderResult,
} from "./helpers/dom-environment";

type Locale = "en" | "zh_CN";

/**
 * A request that fails before the server answers (no server URL, no network) used to reach the sign-in form, the email
 * verification screen and the account deletion form as an English sentence, which a Chinese UI showed as it was. The API
 * client now gives each of those failures a code and the forms turn the code into the interface language; what the
 * server says is still shown as it is. These tests drive each form through the real API client, with fetch standing in
 * for the network, and render it through the real translation hook and the real message files, as a Chinese UI would:
 * English left behind shows up as the received text, and a missing message cannot hide behind a translator that answers
 * with the key. Assertions are on strings, because Bun takes minutes to print a DOM element when an assertion on one
 * fails.
 */
const replacer = createModuleReplacer();
let app: AppModules;
let useI18nStore: typeof import("@/store/i18n-store").useI18nStore;
let usePlanStore: typeof import("@/store/plan-store").usePlanStore;
let api: typeof import("@/lib/api").api;
let LoginForm: typeof import("@/components/login-form").LoginForm;
let VerifyEmailScreen: typeof import("@/components/auth/verify-email-screen").VerifyEmailScreen;
let SettingsDialog: typeof import("@/components/dashboard/settings-dialog").SettingsDialog;
let view: RenderResult | null = null;
let savedFetch: unknown;

const SERVER_URL = "https://sync.example.test";
const EMAIL = "user@example.test";

interface DeletionSchedule {
  scheduled_at: number;
  executes_at: number;
}

interface AuthStub {
  user: ApiUser | null;
  serverUrl: string;
  otpSentAt: number | null;
  setServerUrl: (url: string) => void;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  forgotPassword: (email: string) => Promise<void>;
  resetPassword: (email: string, code: string, newPassword: string) => Promise<void>;
  resendVerification: (email: string) => Promise<void>;
  verifyEmailOTP: (email: string, code: string) => Promise<void>;
  requestAccountDeletion: (password: string) => Promise<DeletionSchedule>;
  logout: () => void;
}

const MEMBER: ApiUser = {
  id: "user",
  name: "User",
  email: EMAIL,
  is_verified: true,
  created_at: 1_700_000_000,
  updated_at: 1_700_000_000,
};

/**
 * The real store persists through the extension's storage and refreshes sessions. This one does what the real one does
 * with each form's request, which is to send it with the API client to the server URL it holds, and nothing else.
 */
const useAuthStore: UseBoundStore<StoreApi<AuthStub>> = create<AuthStub>()(() => ({
  user: MEMBER,
  serverUrl: SERVER_URL,
  otpSentAt: null,
  setServerUrl: () => {},
  login: async (email, password) => {
    await api.login(useAuthStore.getState().serverUrl, email, password);
  },
  register: async (name, email, password) => {
    await api.register(useAuthStore.getState().serverUrl, name, email, password);
  },
  forgotPassword: async (email) => {
    await api.forgotPassword(useAuthStore.getState().serverUrl, email);
  },
  resetPassword: async (email, code, newPassword) => {
    await api.resetPassword(useAuthStore.getState().serverUrl, email, code, newPassword);
  },
  resendVerification: async (email) => {
    await api.resendVerification(useAuthStore.getState().serverUrl, email);
  },
  verifyEmailOTP: async (email, code) => {
    await api.verifyEmailOTP(useAuthStore.getState().serverUrl, email, code);
  },
  requestAccountDeletion: (password) => api.deleteAccount(useAuthStore.getState().serverUrl, "access-token", password),
  logout: () => {},
}));

/** What the server does with a request to a path: it answers with a status and a JSON body, or the network is down. */
type Route = "network down" | { status: number; body: object };

/** Stands in for the network. A path with no route is a network failure. */
function stubFetch(routes: Readonly<Record<string, Route>>): void {
  Reflect.set(globalThis, "fetch", async (input: string | URL) => {
    const route = routes[new URL(input).pathname];
    if (route === undefined || route === "network down") {
      throw new TypeError("Failed to fetch");
    }
    return new Response(JSON.stringify(route.body), {
      status: route.status,
      headers: { "Content-Type": "application/json" },
    });
  });
}

beforeAll(async () => {
  setupDom();
  savedFetch = Reflect.get(globalThis, "fetch");
  app = await installAppModules(replacer);
  // installAppModules registers a stand-in translator that answers with the key. Swap in the real hook, which links to
  // the i18n store copy imported here and turns the message files into the text on screen.
  ({ useI18nStore } = await import("@/store/i18n-store"));
  await replacer.replace(
    "@/hooks/use-translation",
    await importFresh<typeof import("@/hooks/use-translation")>("hooks/use-translation.ts"),
  );
  // A Chromium build asks for no data collection consent, and a failed fetch is the plain network failure. Other test
  // files leave a Firefox build registered.
  const realEnv = await importFresh<typeof import("@/lib/browser/env")>("lib/browser/env.ts");
  await replacer.replace("@/lib/browser/env", { ...realEnv, isFirefoxBuild: () => false, isChromiumBuild: () => true });
  await replacer.replace(
    "@/lib/browser/data-collection",
    await importFresh<typeof import("@/lib/browser/data-collection")>("lib/browser/data-collection.ts"),
  );
  const realApi = await importFresh<typeof import("@/lib/api")>("lib/api.ts");
  await replacer.replace("@/lib/api", realApi);
  api = realApi.api;
  await replacer.replace("@/store/auth-store", { useAuthStore });
  ({ usePlanStore } = await import("@/store/plan-store"));
  ({ LoginForm } = await importFresh<typeof import("@/components/login-form")>("components/login-form.tsx"));
  ({ VerifyEmailScreen } = await importFresh<typeof import("@/components/auth/verify-email-screen")>(
    "components/auth/verify-email-screen.tsx",
  ));
  ({ SettingsDialog } = await importFresh<typeof import("@/components/dashboard/settings-dialog")>(
    "components/dashboard/settings-dialog.tsx",
  ));
});

afterAll(async () => {
  view?.unmount();
  useI18nStore.setState({ language: "auto", messages: null });
  Reflect.set(globalThis, "fetch", savedFetch);
  replacer.restore();
  await teardownDom();
});

beforeEach(() => {
  view?.unmount();
  view = null;
  useAuthStore.setState({ serverUrl: SERVER_URL });
  usePlanStore.setState({ subscription: null });
  // Unless a test says otherwise the network is down.
  stubFetch({});
});

/** Shows the element in the language, in place of whatever the last test showed. */
function mount(locale: Locale, element: ReactNode): void {
  useI18nStore.setState({ language: locale, messages: locale === "en" ? en : zhCN });
  view?.unmount();
  view = render(app, element);
}

const textOf = (element: Element) => element.textContent?.trim() ?? "";

/** The line a form shows when its request fails. */
const alertText = () => textOf(getBySelector('[role="alert"]'));

async function submitOnlyForm(): Promise<void> {
  await submitForm(getBySelector<HTMLFormElement>("form"));
  await wait(10);
}

/** Fills in the sign-in form and sends it. */
async function signIn(locale: Locale): Promise<string> {
  mount(locale, createElement(LoginForm));
  typeInto(getBySelector<HTMLInputElement>("#email"), EMAIL);
  typeInto(getBySelector<HTMLInputElement>("#password"), "not-a-real-password");
  await submitOnlyForm();
  return alertText();
}

/** Opens the form that sends a password reset code, fills in the email and sends it. */
async function sendResetCode(locale: Locale): Promise<void> {
  mount(locale, createElement(LoginForm));
  click(getByText(COPY[locale].forgotPassword));
  typeInto(getBySelector<HTMLInputElement>("#email"), EMAIL);
  await submitOnlyForm();
}

/** Sends the reset code and then the new password: the form for the new password only opens once the code went out. */
async function resetPassword(locale: Locale): Promise<string> {
  await sendResetCode(locale);
  typeInto(getBySelector<HTMLInputElement>("#new_password"), "a-new-password-1");
  await submitOnlyForm();
  return alertText();
}

function mountVerifyEmail(locale: Locale): void {
  mount(locale, createElement(VerifyEmailScreen, { email: EMAIL, onUseDifferentAccount: async () => {} }));
}

/** Asks for a new verification code. */
async function resendCode(locale: Locale): Promise<string> {
  mountVerifyEmail(locale);
  click(getByText(COPY[locale].resendCode));
  await wait(10);
  return alertText();
}

/** Types a whole code, which sends it. */
async function enterCode(locale: Locale): Promise<string> {
  mountVerifyEmail(locale);
  typeInto(getBySelector<HTMLInputElement>("input[data-input-otp]"), "123456");
  await wait(10);
  const text = alertText();
  // The code input updates itself from timers of up to 50 ms after each change, and the form clears it when the code is
  // refused. Unmounting ends them, or React warns about an update outside act once they fire.
  view?.unmount();
  view = null;
  return text;
}

/** Opens the account tab, asks to delete the account and confirms with the password. */
async function deleteAccount(locale: Locale): Promise<string> {
  mount(locale, createElement(SettingsDialog, { open: true, onOpenChange: () => {}, initialTab: "account" }));
  // The danger zone's button is the only destructive one until the confirmation opens.
  click(getBySelector('button[data-variant="destructive"]'));
  typeInto(getBySelector<HTMLInputElement>("#delete-account-password"), "password");
  await submitOnlyForm();
  return textOf(getBySelector("form p"));
}

interface Copy {
  networkFailed: string;
  serverUrlMissing: string;
  /** The link on the sign-in form that opens the form for a password reset code. */
  forgotPassword: string;
  /** The button on the verification screen that asks for a new code. */
  resendCode: string;
}

const COPY: Record<Locale, Copy> = {
  zh_CN: {
    networkFailed: "网络请求失败。请检查服务器地址和网络连接。",
    serverUrlMissing: "尚未配置服务器地址。请打开“高级选项”并输入服务器地址。",
    forgotPassword: "忘记密码？",
    resendCode: "重新发送验证码",
  },
  en: {
    networkFailed: "Network request failed. Check your server URL and network connection.",
    serverUrlMissing: "Server URL is not configured. Open Advanced settings and enter your server URL.",
    forgotPassword: "Forgot password?",
    resendCode: "Resend code",
  },
};

const LOCALES: readonly Locale[] = ["zh_CN", "en"];

for (const locale of LOCALES) {
  const copy = COPY[locale];

  describe(`LoginForm, ${locale}`, () => {
    test(`${locale}: signing in with no network says "${copy.networkFailed}"`, async () => {
      expect(await signIn(locale)).toBe(copy.networkFailed);
    });

    test(`${locale}: signing in with no server URL configured says "${copy.serverUrlMissing}"`, async () => {
      useAuthStore.setState({ serverUrl: "" });
      expect(await signIn(locale)).toBe(copy.serverUrlMissing);
    });

    test(`${locale}: signing in with a wrong password shows what the server said, as it is`, async () => {
      stubFetch({ "/auth/login": { status: 401, body: { error: "invalid email or password" } } });
      expect(await signIn(locale)).toBe("invalid email or password");
    });

    test(`${locale}: asking for a password reset code with no network says "${copy.networkFailed}"`, async () => {
      await sendResetCode(locale);
      expect(alertText()).toBe(copy.networkFailed);
    });

    test(`${locale}: sending the new password with no network says "${copy.networkFailed}"`, async () => {
      stubFetch({ "/auth/forgot-password": { status: 200, body: {} } });
      expect(await resetPassword(locale)).toBe(copy.networkFailed);
    });
  });

  describe(`VerifyEmailScreen, ${locale}`, () => {
    test(`${locale}: asking for a new code with no network says "${copy.networkFailed}"`, async () => {
      expect(await resendCode(locale)).toBe(copy.networkFailed);
    });

    test(`${locale}: asking for a new code too soon shows what the server said, as it is`, async () => {
      stubFetch({
        "/auth/resend-verification": { status: 429, body: { error: "please wait before asking again", retry_after: 30 } },
      });
      expect(await resendCode(locale)).toBe("please wait before asking again");
    });

    test(`${locale}: sending the code with no network says "${copy.networkFailed}"`, async () => {
      expect(await enterCode(locale)).toBe(copy.networkFailed);
    });

    test(`${locale}: sending a wrong code shows what the server said, as it is`, async () => {
      stubFetch({ "/auth/verify-email": { status: 400, body: { error: "the code is wrong or has expired" } } });
      expect(await enterCode(locale)).toBe("the code is wrong or has expired");
    });
  });

  describe(`account deletion form, ${locale}`, () => {
    test(`${locale}: deleting the account with no network says "${copy.networkFailed}"`, async () => {
      expect(await deleteAccount(locale)).toBe(copy.networkFailed);
    });

    test(`${locale}: a failure on the server shows what the server said, as it is`, async () => {
      stubFetch({ "/auth/delete-account": { status: 500, body: { error: "the account could not be scheduled" } } });
      expect(await deleteAccount(locale)).toBe("the account could not be scheduled");
    });
  });
}
