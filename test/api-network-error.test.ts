// @ts-expect-error Bun provides this test module at runtime.
import { afterAll, afterEach, describe, expect, mock, test } from "bun:test";
import { ApiError } from "@/lib/api";

// The tests below replace this module for the rest of the run, so keep the current one to put back afterwards.
const realBrowserEnv = { ...(await import("@/lib/browser/env")) };

afterAll(() => {
  mock.module("@/lib/browser/env", () => realBrowserEnv);
});

function importApiModule() {
  return import(`../lib/api.ts?test=${Date.now()}-${Math.random()}`);
}

/** Makes the API client see a Firefox or a Chromium build, whatever the environment the tests run in. */
function stubBrowserBuild(build: "firefox" | "chromium") {
  const firefox = build === "firefox";
  mock.module("@/lib/browser/env", () => ({
    isFirefoxBuild: () => firefox,
    getBrowserBuild: () => (firefox ? "firefox" : "chrome"),
    isChromiumBuild: () => !firefox,
  }));
}

const originalChrome = (globalThis as { chrome?: unknown }).chrome;
const originalFetch = globalThis.fetch;

/** Stands in for the network: fetch answers as the handler says. */
function stubFetch(handler: () => Promise<Response>) {
  const fetchMock = mock(handler);
  Reflect.set(globalThis, "fetch", fetchMock);
  return fetchMock;
}

/** Stubs Firefox's answer to permissions.contains({ data_collection }). */
function stubAccountDataConsent(granted: boolean) {
  const contains = mock(async () => granted);
  (globalThis as { chrome?: unknown }).chrome = { permissions: { contains } };
  return contains;
}

afterEach(() => {
  (globalThis as { chrome?: unknown }).chrome = originalChrome;
  globalThis.fetch = originalFetch;
});

describe("api Firefox network error diagnostics", () => {
  test("maps Firefox fetch failures to an actionable ApiError", async () => {
    stubBrowserBuild("firefox");
    stubAccountDataConsent(true);

    stubFetch(async () => {
      throw new TypeError("Failed to fetch");
    });

    const { api } = await importApiModule();

    await expect(
      api.login("https://sync.tabslate.com", "user@example.test", "not-a-real-password"),
    ).rejects.toMatchObject({
      name: "ApiError",
      status: 0,
      code: "network_failed_firefox",
      message:
        "Network request failed. If you are using Firefox, ensure the server allows requests from Firefox extension origins (moz-extension://...).",
    } satisfies Partial<ApiError>);
  });
});

describe("api Firefox data collection consent", () => {
  test("never contacts the sync server before account data consent is granted", async () => {
    stubBrowserBuild("firefox");
    const contains = stubAccountDataConsent(false);
    const fetchMock = stubFetch(async () => new Response("{}"));

    const { api, searchBookmarks } = await importApiModule();

    const consentRequired = {
      name: "ApiError",
      status: 0,
      code: "account_data_consent_required",
      message: "Firefox hasn't allowed TabSlate to send account data to the sync server yet.",
    } satisfies Partial<ApiError>;
    await expect(
      api.login("https://sync.tabslate.com", "user@example.test", "not-a-real-password"),
    ).rejects.toMatchObject(consentRequired);
    await expect(
      searchBookmarks("https://sync.tabslate.com", "access-token", "private query"),
    ).rejects.toMatchObject(consentRequired);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(contains).toHaveBeenCalledWith({
      data_collection: [
        "authenticationInfo",
        "personallyIdentifyingInfo",
        "searchTerms",
        "websiteContent",
      ],
    });
  });
});

/**
 * The client names the failures it detects itself with a code, so the interface can show each in its own language:
 * the message stays the English sentence that logs and analytics read, the status stays 0. A failure the server
 * answered carries the server's text and no code.
 */
describe("api failures the client detects before the server answers", () => {
  test("an empty server URL is server_url_missing", async () => {
    stubBrowserBuild("chromium");
    const fetchMock = stubFetch(async () => new Response("{}"));

    const { api } = await importApiModule();

    await expect(api.login("", "user@example.test", "not-a-real-password")).rejects.toMatchObject({
      name: "ApiError",
      status: 0,
      code: "server_url_missing",
      message: "Server URL is not configured. Open Advanced settings and enter your server URL.",
    } satisfies Partial<ApiError>);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("a server URL over plain http is server_url_insecure, whether the request goes through request() or searchBookmarks()", async () => {
    stubBrowserBuild("chromium");
    const fetchMock = stubFetch(async () => new Response("{}"));

    const { api, searchBookmarks } = await importApiModule();

    const insecure = {
      name: "ApiError",
      status: 0,
      code: "server_url_insecure",
      message: "Server URL must use https://, or http:// for localhost/127.0.0.1 only.",
    } satisfies Partial<ApiError>;
    await expect(
      api.login("http://sync.example.test", "user@example.test", "not-a-real-password"),
    ).rejects.toMatchObject(insecure);
    await expect(
      searchBookmarks("http://sync.example.test", "access-token", "query"),
    ).rejects.toMatchObject(insecure);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("fetch throwing in a Chromium build is network_failed", async () => {
    stubBrowserBuild("chromium");
    stubFetch(async () => {
      throw new TypeError("Failed to fetch");
    });

    const { api } = await importApiModule();

    await expect(
      api.login("https://sync.tabslate.com", "user@example.test", "not-a-real-password"),
    ).rejects.toMatchObject({
      name: "ApiError",
      status: 0,
      code: "network_failed",
      message: "Network request failed. Check your server URL and network connection.",
    } satisfies Partial<ApiError>);
  });

  test("an error the server answered has the server's text for its message and no code", async () => {
    stubBrowserBuild("chromium");
    stubFetch(async () => new Response(JSON.stringify({ error: "invalid email or password" }), { status: 401 }));

    const { api } = await importApiModule();

    const failure = await api
      .login("https://sync.tabslate.com", "user@example.test", "not-a-real-password")
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({ name: "ApiError", status: 401, message: "invalid email or password" });
    expect(Reflect.get(failure, "code")).toBeUndefined();
  });

  test("an error status without a text from the server says HTTP and the status, and has no code", async () => {
    stubBrowserBuild("chromium");
    stubFetch(async () => new Response("<html>Bad gateway</html>", { status: 502 }));

    const { api } = await importApiModule();

    const failure = await api
      .login("https://sync.tabslate.com", "user@example.test", "not-a-real-password")
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({ name: "ApiError", status: 502, message: "HTTP 502" });
    expect(Reflect.get(failure, "code")).toBeUndefined();
  });
});
