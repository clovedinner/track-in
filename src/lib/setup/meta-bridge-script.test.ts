import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

import { buildMetaBridgeScript, buildMetaBridgeTag } from "./meta-bridge-script";

type StorageStub = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
};

function createStorage(initial: Record<string, string> = {}): StorageStub {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

type FakeBrowser = {
  window: Record<string, unknown>;
  document: { cookie: string };
  localStorage: StorageStub;
  sessionStorage: StorageStub;
  fetch: ReturnType<typeof vi.fn>;
  runScript: (code: string) => void;
};

function createFakeBrowser(options: {
  url: string;
  cookie?: string;
  localStorage?: Record<string, string>;
  sessionStorage?: Record<string, string>;
  fetchImpl?: (input: string, init?: Record<string, unknown>) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;
}): FakeBrowser {
  const parsed = new URL(options.url);
  const localStorage = createStorage(options.localStorage);
  const sessionStorage = createStorage(options.sessionStorage);
  const cookieJar = new Map<string, string>();
  if (options.cookie) {
    for (const pair of options.cookie.split("; ")) {
      const idx = pair.indexOf("=");
      if (idx > 0) cookieJar.set(pair.slice(0, idx), pair.slice(idx + 1));
    }
  }

  const document = {
    get cookie() {
      return [...cookieJar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    },
    set cookie(raw: string) {
      const firstPart = raw.split(";")[0] ?? "";
      const idx = firstPart.indexOf("=");
      if (idx > 0) cookieJar.set(firstPart.slice(0, idx).trim(), firstPart.slice(idx + 1));
    },
  };

  const fetch = vi.fn(
    options.fetchImpl ??
      (async () => ({
        ok: true,
        json: async () => ({}),
      })),
  );

  const windowObj: Record<string, unknown> = {
    location: {
      href: parsed.href,
      origin: parsed.origin,
      pathname: parsed.pathname,
      search: parsed.search,
      protocol: parsed.protocol,
    },
    localStorage,
    sessionStorage,
    fetch,
    URLSearchParams,
    Image: class FakeImage {
      public src = "";
    },
  };
  windowObj.window = windowObj;

  const context = vm.createContext({
    window: windowObj,
    document,
    URLSearchParams,
    encodeURIComponent,
    decodeURIComponent,
    Image: windowObj.Image,
    Proxy,
    Reflect,
    WeakMap,
    Date,
    Math,
    Number,
    Object,
    Array,
    String,
    isFinite,
  });

  return {
    window: windowObj,
    document,
    localStorage,
    sessionStorage,
    fetch,
    runScript: (code: string) => {
      vm.runInContext(code, context);
    },
  };
}

describe("Meta Pixel + CAPI bridge script", () => {
  it("builds a clean normalized <head> script tag and rejects non-HTTP(S) URLs", () => {
    expect(buildMetaBridgeTag("https://trc01.trakio.org/")).toBe(
      '<script src="https://trc01.trakio.org/g/meta.js"></script>',
    );
    expect(() => buildMetaBridgeTag("javascript:alert(1)")).toThrow();
  });

  it("handles direct ad clicks, buffers early fbq calls, injects shared eventID, and routes PageView to /g/land", async () => {
    let resolveClick: ((value: { ok: boolean; json: () => Promise<unknown> }) => void) | null = null;
    const browser = createFakeBrowser({
      url: "https://money.example.com/landing?cpid=camp-1&oid=offer-1&fbclid=IwAR_test_fbclid",
      cookie: "_fbp=fb.1.1700000000.99999",
      fetchImpl: (url) => {
        if (url.includes("/g/click?")) {
          return new Promise((resolve) => {
            resolveClick = resolve;
          });
        }
        return Promise.resolve({ ok: true, json: async () => ({}) });
      },
    });

    // Load /g/meta.js BEFORE Meta Pixel snippet!
    browser.runScript(buildMetaBridgeScript("https://trc01.trakio.org"));

    // Meta Pixel snippet starts with `if (window.fbq) return;` — must be falsy before Meta loads.
    expect(browser.window.fbq).toBeUndefined();

    // Simulate Meta Pixel defining window.fbq
    const receivedCalls: unknown[][] = [];
    const realFbq = function (...args: unknown[]) {
      receivedCalls.push(args);
    };
    browser.window.fbq = realFbq;
    const fbq = browser.window.fbq as (...args: unknown[]) => void;

    // Early calls fired while /g/click is still in flight
    fbq("init", "123456789012345");
    fbq("track", "PageView");
    fbq("track", "PageView"); // Duplicate PageView should only send /g/land once
    fbq("track", "Purchase", { value: 500000, currency: "IDR" });
    fbq("trackCustom", "FirstDeposit", { value: 19.95, currency: "USD" }, { eventID: "existing_evt_42" });

    // Only /g/click should have been called so far
    expect(browser.fetch).toHaveBeenCalledTimes(1);
    expect(browser.fetch.mock.calls[0][0]).toBe(
      "https://trc01.trakio.org/g/click?cpid=camp-1&oid=offer-1&fbclid=IwAR_test_fbclid",
    );

    // Resolve /g/click with opaque click ID
    resolveClick!({ ok: true, json: async () => ({ cid: "cid_meta_123" }) });
    await new Promise((resolve) => setTimeout(resolve, 10));

    // Verify cid stored in cookie & localStorage
    expect(browser.localStorage.getItem("trackin_cid")).toBe("cid_meta_123");
    expect(browser.document.cookie).toContain("trackin_cid=cid_meta_123");

    // Verify real fbq received injected eventID on Purchase and preserved eventID on FirstDeposit
    const purchaseCall = receivedCalls.find((call) => call[1] === "Purchase");
    expect(purchaseCall).toBeDefined();
    const purchaseOptions = purchaseCall?.[3] as { eventID?: string } | undefined;
    expect(purchaseOptions?.eventID).toMatch(/^tk_/);

    const depositCall = receivedCalls.find((call) => call[1] === "FirstDeposit");
    expect((depositCall?.[3] as { eventID?: string } | undefined)?.eventID).toBe("existing_evt_42");

    // Verify network beacons: 1x /g/click, 1x /g/land, 1x Purchase postback, 1x FirstDeposit postback
    const calledUrls = browser.fetch.mock.calls.map((call) => String(call[0]));
    expect(calledUrls.filter((u) => u.includes("/g/land"))).toEqual([
      "https://trc01.trakio.org/g/land?cid=cid_meta_123",
    ]);

    const postbacks = calledUrls.filter((u) => u.includes("/postback?")).map((u) => new URL(u));
    expect(postbacks).toHaveLength(2);

    expect(postbacks[0].searchParams.get("cid")).toBe("cid_meta_123");
    expect(postbacks[0].searchParams.get("et")).toBe("Purchase");
    expect(postbacks[0].searchParams.get("txid")).toBe(purchaseOptions?.eventID);
    expect(postbacks[0].searchParams.get("value_minor")).toBe("500000");
    expect(postbacks[0].searchParams.get("currency")).toBe("IDR");
    expect(postbacks[0].searchParams.get("fbp")).toBe("fb.1.1700000000.99999");
    expect(postbacks[0].searchParams.get("fbc")).toMatch(/^fb\.1\.\d+\.IwAR_test_fbclid$/);
    expect(postbacks[0].searchParams.get("src_url")).toBe("https://money.example.com/landing");

    expect(postbacks[1].searchParams.get("et")).toBe("FirstDeposit");
    expect(postbacks[1].searchParams.get("txid")).toBe("existing_evt_42");
    expect(postbacks[1].searchParams.get("value_minor")).toBe("1995");
    expect(postbacks[1].searchParams.get("currency")).toBe("USD");
  });

  it("hooks pre-existing Meta Pixel fbq and inspects queued PageView when loaded after Meta Pixel", () => {
    const browser = createFakeBrowser({
      url: "https://money.example.com/checkout",
      cookie: "trackin_cid=cid_returning_77; _fbc=fb.1.1700000000.CookieFbc",
    });

    const queue: unknown[][] = [
      ["init", "123456789012345"],
      ["track", "PageView"],
    ];
    const stubFbq = Object.assign(
      function (...args: unknown[]) {
        queue.push(args);
      },
      { queue, loaded: true, version: "2.0" },
    );
    browser.window.fbq = stubFbq;

    browser.runScript(buildMetaBridgeScript("https://trc01.trakio.org"));

    const fbq = browser.window.fbq as ((...args: unknown[]) => void) & { loaded: boolean; version: string };
    expect(fbq.loaded).toBe(true);
    expect(fbq.version).toBe("2.0");

    fbq("track", "CompleteRegistration");

    const calledUrls = browser.fetch.mock.calls.map((call) => String(call[0]));
    expect(calledUrls).toContain("https://trc01.trakio.org/g/land?cid=cid_returning_77");
    const regPostback = calledUrls.find((u) => u.includes("/postback?"));
    expect(regPostback).toBeDefined();
    const parsed = new URL(regPostback!);
    expect(parsed.searchParams.get("cid")).toBe("cid_returning_77");
    expect(parsed.searchParams.get("et")).toBe("CompleteRegistration");
    expect(parsed.searchParams.get("fbc")).toBe("fb.1.1700000000.CookieFbc");
  });

  it("does not track organic visitors when neither cpid nor trackin_cid exists", () => {
    const browser = createFakeBrowser({
      url: "https://money.example.com/organic-page",
    });

    const receivedCalls: unknown[][] = [];
    browser.runScript(buildMetaBridgeScript("https://trc01.trakio.org"));
    browser.window.fbq = function (...args: unknown[]) {
      receivedCalls.push(args);
    };

    const fbq = browser.window.fbq as (...args: unknown[]) => void;
    fbq("track", "PageView");
    fbq("track", "Purchase", { value: 100, currency: "USD" });

    expect(browser.fetch).not.toHaveBeenCalled();
    expect(receivedCalls).toEqual([
      ["track", "PageView"],
      ["track", "Purchase", { value: 100, currency: "USD" }],
    ]);
  });
});
