'use client';

import React, { useEffect, useState } from 'react';

import {
  isOAuthProviderId,
  type OAuthProviderId,
  useOAuthConnections,
  useOAuthProviders,
  useTwoFactorStatus,
} from '@djangocfg/api/auth';
import {
  Alert,
  AlertDescription,
  Button,
  OTPInput,
  SettingRow,
  SettingsBlock,
} from '@djangocfg/ui-core/components';

import { providerName } from '../../../AuthLayout/components/oauth/providers';
import { useRefusedCode } from '../../../../shared/useRefusedCode';
import { fill, useSettingsCopy } from '../../i18n';

/**
 * Sign-in methods connected to this account (Google, GitHub, ...).
 *
 * Connecting is the only way a provider becomes a sign-in for a staff account:
 * sign-in itself never links by email. With an authenticator the current code
 * is asked inline first (the server checks it); then the browser leaves for the
 * provider and `/auth` brings it back here.
 */
export const ConnectionsSection: React.FC = () => {
  const copy = useSettingsCopy().connections;
  const { providers } = useOAuthProviders();
  const { connections, errorCode, error, connect, disconnect, clearError } = useOAuthConnections();
  const { has2FAEnabled, fetchStatus } = useTwoFactorStatus();
  const [asking, setAsking] = useState<OAuthProviderId | null>(null);
  const [busy, setBusy] = useState<OAuthProviderId | null>(null);
  const [code, setCode] = useState('');
  const codeRef = useRefusedCode({ checking: busy !== null, error, clear: () => setCode('') });

  useEffect(() => { fetchStatus(); }, [fetchStatus]);

  const ids = providers.map((p) => p.id).filter(isOAuthProviderId);
  if (ids.length === 0) return null;

  const begin = async (provider: OAuthProviderId, value = '') => {
    setBusy(provider);
    const left = await connect(provider, value);
    // On success the tab is leaving for the provider: keep the button busy.
    if (!left) setBusy(null);
  };

  const onConnect = (provider: OAuthProviderId) => {
    clearError();
    if (has2FAEnabled) {
      setCode('');
      setAsking(provider);
    } else {
      void begin(provider);
    }
  };

  const message = errorCode === 'second_factor_required' && !has2FAEnabled ? copy.needsTwoFactor : error;

  return (
    <SettingsBlock title={copy.title}>
      {ids.map((provider) => {
        const name = providerName(provider);
        const connection = connections.find((c) => c.provider === provider);
        return (
          <div key={provider}>
            <SettingRow
              label={name}
              description={
                connection
                  ? fill(copy.connected, { email: connection.provider_email || connection.provider_username || name })
                  : copy.notConnected
              }
              action={
                connection ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={async () => {
                      setBusy(provider);
                      await disconnect(provider);
                      setBusy(null);
                    }}
                  >
                    {copy.disconnect}
                  </Button>
                ) : (
                  <Button size="sm" disabled={busy !== null || asking === provider} onClick={() => onConnect(provider)}>
                    {copy.connect}
                  </Button>
                )
              }
            />
            {asking === provider && (
              <div ref={codeRef} className="mt-3 space-y-3 rounded-lg border p-4">
                <p className="text-[13px] text-muted-foreground">{fill(copy.codeHint, { provider: name })}</p>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <OTPInput
                    aria-label={fill(copy.codeHint, { provider: name })}
                    length={6}
                    validationMode="numeric"
                    pasteBehavior="clean"
                    value={code}
                    onChange={setCode}
                    disabled={busy !== null}
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => setAsking(null)}>
                      {copy.cancel}
                    </Button>
                    <Button size="sm" disabled={busy !== null || code.length !== 6} onClick={() => void begin(provider, code)}>
                      {copy.continue}
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}
      {message && (
        <Alert variant="destructive" className="mt-3">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}
    </SettingsBlock>
  );
};
