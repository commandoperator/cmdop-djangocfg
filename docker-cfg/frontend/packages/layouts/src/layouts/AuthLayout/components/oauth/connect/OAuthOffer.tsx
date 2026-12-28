'use client';

import React, { memo, useCallback, useEffect, useState } from 'react';

import { isOAuthProviderId, type OAuthProviderId, useAuth, useOAuthConnections, useTwoFactorStatus } from '@djangocfg/api/auth';

import { AUTH } from '../../../constants';
import { useAuthFormContext } from '../../../context';
import type { OAuthLinkEnd } from '../../../types';
import { AuthButton, AuthContainer, AuthError, AuthHeader, AuthLink, AuthOTPInput } from '../../shared';
import { providerName } from '../providers/registry';
import { useOAuthOfferCopy } from './copy';

const fill = (text: string, values: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (all, key: string) => values[key] ?? all);

/**
 * Between a finished sign-in and the page the person was going to: they came with a provider that their account does not have yet, so it is
 * offered once. Back from the provider, the same place says which of its accounts is connected now, with a way to undo it: the browser may
 * hold another one than the person meant, and the provider sends them straight back without a question.
 *
 * Nothing starts by itself. Connecting is the way from inside: a state bound to the signed-in person, a second factor, checked by the server. Whoever
 * has just signed in with a code of their authenticator is not asked for another; the field comes only when the server wants one.
 */
function OAuthOfferRaw() {
  const { oauthOffer, closeOAuthOffer, identifier } = useAuthFormContext();
  const { user } = useAuth();
  const { connections, isLoading, connect, disconnect, errorCode, error } = useOAuthConnections();
  const { has2FAEnabled, fetchStatus } = useTwoFactorStatus();
  const provider = oauthOffer && isOAuthProviderId(oauthOffer.provider) ? oauthOffer.provider : null;
  const end = oauthOffer && 'end' in oauthOffer ? oauthOffer.end : undefined;

  useEffect(() => {
    if (!end) void fetchStatus();
  }, [end, fetchStatus]);

  // Nothing to offer: a provider that this client cannot run, or one that the account has after all.
  const pointless = !provider || (!end && !isLoading && connections.some((one) => one.provider === provider));
  useEffect(() => {
    if (pointless) closeOAuthOffer();
  }, [pointless, closeOAuthOffer]);

  if (!provider || pointless) return null;
  return (
    <OAuthOfferView
      key={end ? 'end' : 'offer'}
      provider={provider}
      email={user?.email || identifier}
      end={end}
      loading={!end && isLoading}
      hasAuthenticator={Boolean(has2FAEnabled)}
      errorCode={errorCode}
      error={error}
      onConnect={(code) => connect(provider, code, { fromSignIn: true })}
      onUndo={() => disconnect(provider)}
      onContinue={closeOAuthOffer}
    />
  );
}

export const OAuthOffer = memo(OAuthOfferRaw);

export interface OAuthOfferViewProps {
  provider: OAuthProviderId;
  /** The account that the person is in: it may be another one than the provider was refused for. */
  email: string;
  end?: OAuthLinkEnd;
  loading?: boolean;
  /** The account has an authenticator: when the server wants a code, the field for it opens. */
  hasAuthenticator?: boolean;
  errorCode?: string | null;
  /** The server's words, for an undo that did not go through. */
  error?: string | null;
  /** Resolves `false` when the server refused; otherwise the page is leaving for the provider. */
  onConnect: (code: string) => Promise<boolean>;
  onUndo: () => Promise<boolean>;
  onContinue: () => void;
}

export function OAuthOfferView({ provider, email, end, loading = false, hasAuthenticator = false, errorCode, error, onConnect, onUndo, onContinue }: OAuthOfferViewProps) {
  const copy = useOAuthOfferCopy();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);
  const [asked, setAsked] = useState(false);
  const asksCode = asked || (hasAuthenticator && refused && errorCode === 'second_factor_required');
  // Being asked for a code is no error; the code that was typed and refused is.
  const wrong = refused && (asked || !asksCode);
  const values = { provider: providerName(provider), email };

  const start = useCallback(
    async (value: string) => {
      setBusy(true);
      setAsked(asksCode);
      setRefused(false);
      if (await onConnect(value)) return; // the page is leaving
      setBusy(false);
      setRefused(true);
      setCode('');
    },
    [onConnect, asksCode],
  );

  const undo = async () => {
    setBusy(true);
    setRefused(false);
    if (await onUndo()) return onContinue();
    setBusy(false);
    setRefused(true);
  };

  if (loading) return <AuthContainer step="success"><div className="min-h-48" aria-busy="true" /></AuthContainer>;

  if (end) {
    const { connection } = end;
    const name = [values.provider, connection?.provider_username || connection?.provider_email].filter(Boolean).join(' ');
    const reason = end.code === 'already_linked' ? copy.taken : copy.failed;
    return (
      <AuthContainer step="success">
        <AuthHeader title={connection ? fill(copy.done, { name }) : fill(reason, values)} subtitle={connection ? email : undefined} />
        <div className="auth-form-group">
          <AuthError message={refused ? error || fill(copy.failed, values) : null} align="center" />
          <AuthButton type="button" disabled={busy} onClick={onContinue}>
            {copy.next}
          </AuthButton>
          {connection && (
            <div className="auth-actions">
              <AuthLink disabled={busy} onClick={() => void undo()}>
                {copy.undo}
              </AuthLink>
            </div>
          )}
        </div>
      </AuthContainer>
    );
  }

  const message = !wrong ? null : errorCode === 'second_factor_required' ? (asksCode ? copy.wait : copy.needsTwoFactor) : errorCode === 'already_linked' ? copy.taken : copy.failed;
  return (
    <AuthContainer step="success">
      <AuthHeader title={fill(copy.title, values)} subtitle={fill(copy.body, values)} />
      <form
        className="auth-form-group"
        onSubmit={(event) => {
          event.preventDefault();
          void start(code);
        }}
      >
        {asksCode && (
          <>
            <p className="text-center text-sm text-muted-foreground">{copy.code}</p>
            <AuthOTPInput value={code} onChange={setCode} label={copy.code} disabled={busy} error={wrong} errorId={wrong ? 'auth-offer-error' : undefined} size="default" />
          </>
        )}
        <AuthError id="auth-offer-error" message={message && fill(message, values)} align="center" />
        <AuthButton loading={busy} disabled={asksCode && code.length !== AUTH.TOTP_LENGTH}>
          {fill(copy.connect, values)}
        </AuthButton>
        <div className="auth-actions">
          <AuthLink disabled={busy} onClick={onContinue}>
            {copy.notNow}
          </AuthLink>
        </div>
      </form>
    </AuthContainer>
  );
}
