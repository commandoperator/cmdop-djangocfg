"use client";

import { usePathname } from "next/navigation";
import React, { useEffect, useRef, useState } from "react";

import { BOTTOM_HINT_CLASS } from "../../shared/bottomHint";

import {
  beginTwoFactorChallenge,
  dismissOwnedTwoFactorChallenge,
  startGoogleOneTap,
  type GoogleOneTapExchangeState,
  useAuth,
  useCfgRouter,
  useTwoFactorChallenge,
} from "@djangocfg/api/auth";

import { useAppT } from "@djangocfg/i18n";
import { Preloader } from "@djangocfg/ui-core/components";

import { TwoFactorChallengeDialog } from "../../snippets/TwoFactor";

export interface GoogleOneTapConfig {
  /** Explicit consent for loading Google Identity Services. */
  consent: boolean;
  /** Exact public paths, including any locale prefix. */
  paths: readonly string[];
  scriptNonce?: string;
  onUnavailable?: () => void;
}

export function GoogleOneTapMount({ config }: { config: GoogleOneTapConfig }) {
  const pathname = usePathname();
  const { status, routes, saveRedirectUrl } = useAuth();
  const router = useCfgRouter();
  const t = useAppT();
  const [exchange, setExchange] = useState<GoogleOneTapExchangeState>("idle");
  const challenge = useTwoFactorChallenge();
  const [owned, setOwned] = useState<string>();
  const unavailable = useRef(config.onUnavailable);
  unavailable.current = config.onUnavailable;
  const eligible =
    config.consent &&
    !!pathname &&
    config.paths.includes(pathname) &&
    pathname !== routes.auth &&
    !/(^|\/)(auth|logout|callback|2fa)(\/|$)/i.test(pathname) &&
    status === "anonymous" &&
    !challenge;

  useEffect(() => {
    setExchange("idle");
    if (!eligible || new URLSearchParams(window.location.search).has("code")) return;
    let pendingTimer: number | undefined;
    const stop = startGoogleOneTap({
      onExchangeStateChange(state) {
        window.clearTimeout(pendingTimer);
        if (state === "pending") pendingTimer = window.setTimeout(() => setExchange("pending"), 300);
        else setExchange(state);
      },
      scriptNonce: config.scriptNonce,
      onUnavailable: () => unavailable.current?.(),
      onSignedIn: () => window.location.reload(),
      onSecondFactor: (sessionId) => {
        setOwned(sessionId);
        beginTwoFactorChallenge({ sessionId });
      },
    });
    return () => {
      window.clearTimeout(pendingTimer);
      stop();
    };
  }, [eligible, pathname, config.scriptNonce]);

  useEffect(() => {
    if (owned) return () => dismissOwnedTwoFactorChallenge(owned);
  }, [owned, pathname]);

  useEffect(() => {
    if (
      owned &&
      owned === challenge?.sessionId &&
      (!config.consent || status === "authenticated")
    ) {
      dismissOwnedTwoFactorChallenge(owned);
    }
  }, [owned, challenge, config.consent, status]);

  // One Tap could not finish (the account needs another method, or the exchange failed): take the
  // person straight to the sign-in page, back here afterwards. A notice they must notice and click
  // was easy to miss and only added a step (owner, 2026-12-14).
  useEffect(() => {
    if (!eligible || (exchange !== "link_not_allowed" && exchange !== "failed")) return;
    const { pathname: path, search, hash } = window.location;
    saveRedirectUrl(path + search + hash);
    setExchange("idle");
    router.push(routes.auth);
  }, [eligible, exchange, router, routes.auth, saveRedirectUrl]);

  if (owned && owned === challenge?.sessionId) {
    return <TwoFactorChallengeDialog onVerified={() => window.location.reload()} />;
  }
  if (!eligible || exchange !== "pending") return null;

  return (
    <div className={`fixed inset-x-4 ${BOTTOM_HINT_CLASS} z-50 mx-auto w-fit max-w-sm rounded-lg border bg-popover p-4 text-sm text-popover-foreground shadow-lg`}>
      <Preloader
        variant="inline"
        size="sm"
        text={t("layouts.auth.oauth.signingIn")}
        spinnerClassName="motion-reduce:animate-none"
      />
    </div>
  );
}
