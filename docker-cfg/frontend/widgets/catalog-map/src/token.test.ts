import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchMapKitToken, initMapKitWithTokenUrl, resetMapKitTokenUrl } from "./token";

const answer = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

afterEach(() => resetMapKitTokenUrl());

describe("MapKit token from a URL", () => {
  it("reads the token from the JSON answer without sending cookies", async () => {
    const fetcher = answer(200, { token: "jwt", expires_at: 1 });
    await expect(fetchMapKitToken("/cfg/maps/apple/token/", fetcher)).resolves.toBe("jwt");
    expect(fetcher).toHaveBeenCalledWith("/cfg/maps/apple/token/", expect.objectContaining({ credentials: "omit" }));
  });

  it.each([
    [403, { error: "origin_not_allowed" }, "HTTP 403"],
    [200, { token: "" }, "no token"],
    [200, {}, "no token"],
  ])("refuses HTTP %s %j", async (status, body, message) => {
    await expect(fetchMapKitToken("/t", answer(status, body))).rejects.toThrow(message);
  });

  it("initialises the SDK once per page and asks again whenever MapKit needs a token", async () => {
    const init = vi.fn();
    initMapKitWithTokenUrl({ init }, "/t", "en", () => undefined);
    initMapKitWithTokenUrl({ init }, "/t", "en", () => undefined);
    expect(init).toHaveBeenCalledTimes(1);
    const { authorizationCallback, language } = init.mock.calls[0]![0];
    expect(language).toBe("en");
    const original = globalThis.fetch;
    globalThis.fetch = answer(200, { token: "fresh" });
    try {
      const token = await new Promise<string>((resolve) => authorizationCallback(resolve));
      expect(token).toBe("fresh");
    } finally {
      globalThis.fetch = original;
    }
  });

  it("reports a failed fetch so the map shows its fallback", async () => {
    const init = vi.fn();
    const onError = vi.fn();
    initMapKitWithTokenUrl({ init }, "/t", "en", onError);
    const original = globalThis.fetch;
    globalThis.fetch = answer(503, {});
    try {
      init.mock.calls[0]![0].authorizationCallback(() => undefined);
      await vi.waitFor(() => expect(onError).toHaveBeenCalled());
    } finally {
      globalThis.fetch = original;
    }
  });

  it("leaves the SDK alone when the page's loader script already carries a hand-issued token", () => {
    const init = vi.fn();
    initMapKitWithTokenUrl({ init }, "/t", "en", () => undefined, true);
    expect(init).not.toHaveBeenCalled();
  });

  it("initialises only once even when two maps name different token URLs", () => {
    const init = vi.fn();
    initMapKitWithTokenUrl({ init }, "/a", "en", () => undefined);
    initMapKitWithTokenUrl({ init }, "/b", "en", () => undefined);
    expect(init).toHaveBeenCalledTimes(1);
  });
});
