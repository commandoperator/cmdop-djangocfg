"use client";

import { usePathname } from "next/navigation";
import React, { useEffect, useRef, useState } from "react";

import {
  beginTwoFactorChallenge,
  dismissOwnedTwoFactorChallenge,
  startGoogleOneTap,
  useAuth,
  useTwoFactorChallenge,
} from "@djangocfg/api/auth";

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
  const { status, routes } = useAuth();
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
    if (!eligible || new URLSearchParams(window.location.search).has("code")) return;
    return startGoogleOneTap({
      scriptNonce: config.scriptNonce,
      onUnavailable: () => unavailable.current?.(),
      onSignedIn: () => window.location.reload(),
      onSecondFactor: (sessionId) => {
        setOwned(sessionId);
        beginTwoFactorChallenge({ sessionId });
      },
    });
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

  return owned && owned === challenge?.sessionId ? (
    <TwoFactorChallengeDialog onVerified={() => window.location.reload()} />
  ) : null;
}
