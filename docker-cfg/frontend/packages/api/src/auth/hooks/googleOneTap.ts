"use client";

import {
  cfgAccountsOauthGoogleOneTapChallengeCreate as challenge,
  cfgAccountsOauthGoogleOneTapExchangeCreate as exchange,
  getCfgAccountsOauthGoogleOneTapChallengeCreateUrl,
} from "../../_api/endpoints";
import { resolveApiUrl } from "../../runtime/api-origin";
import { auth } from "../../runtime/auth";
import { APIError } from "../../runtime/errors";
import { announceSignIn } from "../utils/analytics";
import { admitOAuthResponse } from "./oauthAdmission";

interface Identity {
  initialize(config: {
    client_id: string;
    nonce: string;
    auto_select: false;
    callback: (result: { credential?: string }) => void;
  }): void;
  prompt(): void;
  cancel(): void;
  disableAutoSelect(): void;
}

const slot = Symbol.for("djangocfg.google-one-tap.owner");
const sdk = "https://accounts.google.com/gsi/client";
type Page = Window & { [slot]?: boolean; google?: { accounts?: { id?: Identity } } };

export type GoogleOneTapExchangeState = "idle" | "pending" | "link_not_allowed" | "failed";

export interface GoogleOneTapOptions {
  /** Use a CSP nonce only for the GIS script element. */
  scriptNonce?: string;
  onSecondFactor: (sessionId: string) => void;
  onSignedIn: () => void;
  onUnavailable?: () => void;
  onExchangeStateChange?: (state: GoogleOneTapExchangeState) => void;
}

/** One GIS owner per document. Call only after consent and anonymous hydration. */
export function startGoogleOneTap(options: GoogleOneTapOptions): () => void {
  if (typeof window === "undefined") return () => {};
  const page = window as Page;
  const { status, sessionVersion } = auth.getSnapshot();
  const url = page.location.href;
  const controller = new AbortController();
  const { signal } = controller;
  let identity: Identity | undefined;
  let consumed = false;
  let timer: number | undefined;
  let script: HTMLScriptElement | undefined;
  let unsubscribe: (() => void) | undefined;
  const active = () =>
    !signal.aborted &&
    page.location.href === url &&
    auth.getSnapshot().status === "anonymous" &&
    auth.getSnapshot().sessionVersion === sessionVersion;
  function stop() {
    if (signal.aborted) return;
    controller.abort();
    if (consumed) options.onExchangeStateChange?.("idle");
    unsubscribe?.();
    page.clearTimeout(timer);
    page.removeEventListener("pagehide", stop);
    page.removeEventListener("popstate", stop);
    if (script) script.onload = script.onerror = null;
    try {
      identity?.cancel();
    } catch {
      /* Optional GIS cleanup must not interrupt sign-in. */
    }
  }
  function unavailable() {
    if (active()) options.onUnavailable?.();
    stop();
  }
  // Keep an existing same-origin proxy prefix. Split-origin deployments expose
  // these two cookie-bound operations at their standard paths on the page host.
  const request = {
    origin: "same-origin",
    credentials: "same-origin",
    headerPolicy: "explicit",
    redirect: "error",
    cache: "no-store",
    signal,
    headers: { "X-CFG-One-Tap": "1" },
  } as const;
  async function run() {
    if (!active() || status !== "anonymous" || page[slot]) return;
    const endpoint = new URL(resolveApiUrl(getCfgAccountsOauthGoogleOneTapChallengeCreateUrl(), request), url);
    if (
      auth.getRequestCredentials("same-origin") === "omit" ||
      endpoint.origin !== page.location.origin ||
      endpoint.protocol !== "https:" ||
      page.top !== page ||
      page.google?.accounts?.id ||
      document.querySelector('script[src^="' + sdk + '"]')
    ) {
      unavailable();
      return;
    }
    page[slot] = true;
    unsubscribe = auth.subscribe(() => {
      if (!active()) stop();
    });
    page.addEventListener("pagehide", stop);
    page.addEventListener("popstate", stop);
    timer = page.setTimeout(unavailable, 15000);
    const attempt = await challenge(request);
    if (!active()) return stop();
    page.clearTimeout(timer);
    timer = page.setTimeout(stop, Math.min(attempt.expires_in, 300) * 1000);
    async function accept(credential?: string) {
      if (!active() || consumed || !credential) return;
      consumed = true;
      options.onExchangeStateChange?.("pending");
      page.clearTimeout(timer);
      timer = page.setTimeout(() => exchangeFailed(), 30000);
      const result = await exchange({ attempt_id: attempt.attempt_id, credential }, request);
      if (!active()) return;
      const secondFactor = admitOAuthResponse(result);
      stop();
      if (secondFactor) options.onSecondFactor(secondFactor);
      else {
        announceSignIn("google_one_tap", result.is_new_user);
        options.onSignedIn();
      }
    }
    function exchangeFailed(error?: unknown) {
      if (!active()) return stop();
      const blocked = error instanceof APIError && error.statusCode === 403
        && error.details?.error === "link_not_allowed";
      stop();
      options.onExchangeStateChange?.(blocked ? "link_not_allowed" : "failed");
      options.onUnavailable?.();
    }
    script = document.createElement("script");
    script.src = sdk;
    script.async = true;
    if (options.scriptNonce) script.nonce = options.scriptNonce;
    script.onerror = unavailable;
    script.onload = () => {
      if (!active()) return stop();
      identity = page.google?.accounts?.id;
      if (!identity) return unavailable();
      try {
        identity.initialize({
          client_id: attempt.client_id,
          nonce: attempt.nonce,
          auto_select: false,
          callback: ({ credential }) => {
            void accept(credential).catch(exchangeFailed);
          },
        });
        identity.prompt();
      } catch {
        unavailable();
      }
    };
    document.head.append(script);
  }
  // Strict Mode disposes its first mount before this task can claim the document.
  void Promise.resolve().then(run).catch(unavailable);
  return stop;
}

/** Leave an unrelated integration alone when this app never owned GIS. */
export function suppressGoogleAutoSelect(): void {
  if (typeof window === "undefined") return;
  const page = window as Page;
  if (!page[slot]) return;
  try {
    page.google?.accounts?.id?.disableAutoSelect();
  } catch {
    /* Local logout always wins. */
  }
}
