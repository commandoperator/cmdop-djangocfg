// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://app.example.com/"}
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { startGoogleOneTap, suppressGoogleAutoSelect } from "../hooks/googleOneTap";

import { APIError } from "../../runtime/errors";

const stub = vi.hoisted(() => ({
  snapshot: { status: "anonymous", sessionVersion: 1 },
  setSession: vi.fn(),
  challenge: vi.fn(),
  exchange: vi.fn(),
  credentials: vi.fn(),
  cancel: vi.fn(),
  disable: vi.fn(),
  prompt: vi.fn(),
  init: vi.fn(),
  signedIn: vi.fn(),
  otp: vi.fn(),
  unavailable: vi.fn(),
  feedback: vi.fn(),
}));
vi.mock("../../_api/endpoints", () => ({
  cfgAccountsOauthGoogleOneTapChallengeCreate: stub.challenge,
  cfgAccountsOauthGoogleOneTapExchangeCreate: stub.exchange,
  getCfgAccountsOauthGoogleOneTapChallengeCreateUrl: () => "/challenge/",
}));
vi.mock("../../runtime/api-origin", () => ({ resolveApiUrl: (url: string) => url }));
vi.mock("../../runtime/auth", () => ({
  auth: {
    getSnapshot: () => stub.snapshot,
    subscribe: () => () => {},
    setSession: stub.setSession,
    getRequestCredentials: stub.credentials,
  },
}));
vi.mock("../trace", () => ({ authTrace: vi.fn() }));

const options = {
  onSignedIn: stub.signedIn,
  onSecondFactor: stub.otp,
  onUnavailable: stub.unavailable,
  onExchangeStateChange: stub.feedback,
};
let stop: () => void;
beforeEach(() => {
  vi.resetAllMocks();
  stub.snapshot = { status: "anonymous", sessionVersion: 1 };
  stub.credentials.mockReturnValue("same-origin");
  stub.challenge.mockResolvedValue({
    client_id: "web",
    nonce: "fresh",
    attempt_id: "attempt",
    expires_in: 300,
  });
  stub.exchange.mockResolvedValue({ access: "access", refresh: "refresh" });
});
afterEach(() => {
  stop?.();
  vi.unstubAllGlobals();
  document.querySelectorAll("script").forEach((s) => s.remove());
  Reflect.deleteProperty(window, Symbol.for("djangocfg.google-one-tap.owner"));
});
async function start() {
  startGoogleOneTap(options)();
  stop = startGoogleOneTap(options);
  await vi.waitFor(() => expect(document.querySelector("script")).toBeTruthy());
  vi.stubGlobal("google", {
    accounts: {
      id: {
        initialize: stub.init,
        prompt: stub.prompt,
        cancel: stub.cancel,
        disableAutoSelect: stub.disable,
      },
    },
  });
  document.querySelector("script")!.dispatchEvent(new Event("load"));
  expect(stub.init).toHaveBeenCalledWith(
    expect.objectContaining({ client_id: "web", nonce: "fresh", auto_select: false })
  );
  return () => stub.init.mock.calls[0][0].callback({ credential: "fixture" });
}
it("claims once and admits exactly one session for duplicate callbacks", async () => {
  const respond = await start();
  startGoogleOneTap(options);
  respond();
  respond();
  await vi.waitFor(() => expect(stub.signedIn).toHaveBeenCalledOnce());
  expect(stub.feedback.mock.calls).toEqual([["pending"], ["idle"]]);
  expect(stub.challenge).toHaveBeenCalledOnce();
  expect(stub.exchange).toHaveBeenCalledOnce();
  expect(stub.setSession).toHaveBeenCalledExactlyOnceWith(
    { access: "access", refresh: "refresh" },
    { newSession: true }
  );
  suppressGoogleAutoSelect();
  expect(stub.disable).toHaveBeenCalledOnce();
});
it("hands off the second factor without admitting a pair", async () => {
  stub.exchange.mockResolvedValue({ requires_2fa: true, session_id: "otp" });
  (await start())();
  await vi.waitFor(() => expect(stub.otp).toHaveBeenCalledWith("otp"));
  expect(stub.feedback.mock.calls).toEqual([["pending"], ["idle"]]);
  expect(stub.setSession).not.toHaveBeenCalled();
});
it("discards a response after another login won", async () => {
  const respond = await start();
  respond();
  stub.snapshot.sessionVersion++;
  await Promise.resolve();
  expect(stub.setSession).not.toHaveBeenCalled();
});
it("ignores a callback after disposal", async () => {
  const respond = await start();
  stop();
  respond();
  expect(stub.exchange).not.toHaveBeenCalled();
});
it("skips the SDK when the transport cannot carry the binding cookie", async () => {
  stub.credentials.mockReturnValue("omit");
  stop = startGoogleOneTap(options);
  await vi.waitFor(() => expect(stub.unavailable).toHaveBeenCalledOnce());
  expect(stub.challenge).not.toHaveBeenCalled();
  expect(document.querySelector("script")).toBeNull();
});

it.each([
  [403, "link_not_allowed", "link_not_allowed"],
  [403, "account_inactive", "failed"],
  [502, "provider_unavailable", "failed"],
])("reports only the public fallback for %s/%s", async (status, code, expected) => {
  stub.exchange.mockRejectedValue(new APIError(Number(status), { error: code }, "/exchange/"));
  const respond = await start();
  expect(stub.feedback).not.toHaveBeenCalled();
  respond();
  await vi.waitFor(() => expect(stub.feedback).toHaveBeenLastCalledWith(expected));
  expect(stub.feedback).toHaveBeenCalledWith("pending");
  expect(stub.unavailable).toHaveBeenCalledOnce();
  expect(stub.setSession).not.toHaveBeenCalled();
});
