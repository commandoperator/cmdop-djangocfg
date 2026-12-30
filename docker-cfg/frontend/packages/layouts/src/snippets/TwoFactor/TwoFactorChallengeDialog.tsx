'use client';

import React, { type ComponentType, lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  AUTH_CONSTANTS,
  useAfterSignIn,
  endTwoFactorChallenge,
  useTwoFactorChallenge,
  useTwoFactorVerify,
} from '@djangocfg/api/auth';
import { useAppT } from '@djangocfg/i18n';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  OTPInput,
  Preloader,
} from '@djangocfg/ui-core/components';

import { useRefusedCode } from '../../shared/useRefusedCode';
import type { TwoFactorSetupProps } from './TwoFactorSetup';
import { fill, useShellCopy } from '../../shared/shell-copy';

/** The file did not come (a new release, a bad line). The page anew brings the present files, and the sign-in begins again: only this window knew of it. */
function Lost() {
  useEffect(() => window.location.reload(), []);
  return null;
}

/** The QR code and the steps of the setup: only for an account that must set a factor up now. */
const TwoFactorSetup = lazy<ComponentType<TwoFactorSetupProps>>(() => import('./TwoFactorSetup').then((m) => ({ default: m.TwoFactorSetup }), () => ({ default: Lost })));

export interface TwoFactorChallengeDialogProps {
  /** Runs once the code is accepted and the session is stored. Without it the dialog navigates itself. */
  onVerified?: () => void;
  /** Runs when the user abandons the challenge. */
  onCancel?: () => void;
  /** Where the dialog navigates after success when `onVerified` is absent. */
  redirectUrl?: string;
}

/**
 * Second-factor prompt over whatever page started the sign-in.
 *
 * Opens when a sign-in step calls `beginTwoFactorChallenge` and owns everything
 * from there: code entry, backup-code fallback, lockout hints, or the setup of a
 * factor the project requires. The sign-in form does not know it exists.
 */
function TwoFactorChallengeDialogRaw(props: TwoFactorChallengeDialogProps) {
  const challenge = useTwoFactorChallenge();
  const { onCancel } = props;
  const finishRef = useRef<(() => void) | null>(null);

  const handleOpenChange = useCallback(
    (open: boolean) => {
      if (open) return;
      if (finishRef.current) return finishRef.current();
      endTwoFactorChallenge();
      onCancel?.();
    },
    [onCancel],
  );

  return (
    <Dialog open={challenge !== null} onOpenChange={handleOpenChange}>
      {/* A stray click must not discard a verified password or email code. */}
      <DialogContent className="max-w-sm" onInteractOutside={(e) => e.preventDefault()}>
        {challenge?.setup && (
          <RequiredSetup key={challenge.sessionId} sessionId={challenge.sessionId} finishRef={finishRef} {...props} />
        )}
        {challenge && !challenge.setup && <Challenge key={challenge.sessionId} sessionId={challenge.sessionId} {...props} />}
      </DialogContent>
    </Dialog>
  );
}

/** The project requires a second factor and the account has none: set it up here, then the sign-in goes on. */
function RequiredSetup({
  sessionId,
  finishRef,
  onVerified,
  redirectUrl,
}: TwoFactorChallengeDialogProps & { sessionId: string } & Pick<TwoFactorSetupProps, 'finishRef'>) {
  const t = useAppT();
  const goAfterSignIn = useAfterSignIn();

  const handleComplete = useCallback(() => {
    endTwoFactorChallenge();
    if (onVerified) onVerified();
    else goAfterSignIn(redirectUrl);
  }, [onVerified, redirectUrl, goAfterSignIn]);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('layouts.auth.setup.required.title')}</DialogTitle>
        <DialogDescription>{t('layouts.auth.setup.required.subtitle')}</DialogDescription>
      </DialogHeader>
      <Suspense fallback={<Preloader variant="inline" size="sm" />}>
        <TwoFactorSetup setupSessionId={sessionId} finishRef={finishRef} onComplete={handleComplete} />
      </Suspense>
    </>
  );
}

function Challenge({
  sessionId,
  onVerified,
  redirectUrl,
}: TwoFactorChallengeDialogProps & { sessionId: string }) {
  const t = useAppT();
  const [code, setCode] = useState('');
  const [useBackupCode, setUseBackupCode] = useState(false);
  const words = useShellCopy();

  const verify = useTwoFactorVerify({
    onSuccess: () => {
      endTwoFactorChallenge();
      onVerified?.();
    },
    redirectUrl,
    skipRedirect: Boolean(onVerified),
  });

  const content = useMemo(
    () => ({
      title: t('layouts.auth.twoFactor.title'),
      subtitle: {
        totp: t('layouts.auth.twoFactor.subtitle.totp'),
        backup: t('layouts.auth.twoFactor.subtitle.backup'),
      },
      placeholder: t('layouts.auth.twoFactor.placeholder.backup'),
      button: t('layouts.auth.twoFactor.button'),
      toggle: {
        toBackup: t('layouts.auth.twoFactor.toggle.toBackup'),
        toTotp: t('layouts.auth.twoFactor.toggle.toTotp'),
      },
    }),
    [t],
  );

  const { isLoading, error, warning, attemptsRemaining, verifyTOTP, verifyBackupCode, clearError } = verify;
  // Only the six digits: a mistyped backup code is long, and one letter of it is easier to correct than to type again.
  const codeRef = useRefusedCode({ checking: isLoading, error: useBackupCode ? null : error, clear: () => setCode('') });

  const switchMode = useCallback(() => {
    setUseBackupCode((prev) => !prev);
    setCode('');
    clearError();
  }, [clearError]);

  const handleTotpComplete = useCallback(
    (value: string) => {
      if (!isLoading) void verifyTOTP(sessionId, value);
    },
    [isLoading, sessionId, verifyTOTP],
  );

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (isLoading) return;
      void (useBackupCode ? verifyBackupCode(sessionId, code) : verifyTOTP(sessionId, code));
    },
    [code, isLoading, sessionId, useBackupCode, verifyBackupCode, verifyTOTP],
  );

  const canSubmit = useBackupCode ? code.length > 0 : code.length === AUTH_CONSTANTS.TOTP_LENGTH;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{content.title}</DialogTitle>
        <DialogDescription>
          {useBackupCode ? content.subtitle.backup : content.subtitle.totp}
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="space-y-4">
        {useBackupCode ? (
          <Input
            aria-label={content.subtitle.backup}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder={content.placeholder}
            disabled={isLoading}
            maxLength={AUTH_CONSTANTS.BACKUP_CODE_MAX_LENGTH}
            autoComplete="off"
            autoFocus
          />
        ) : (
          <div ref={codeRef} className="flex justify-center">
            <OTPInput
              aria-label={content.subtitle.totp}
              length={AUTH_CONSTANTS.TOTP_LENGTH}
              validationMode="numeric"
              slotClassName="max-sm:h-9 max-sm:w-9"
              pasteBehavior="clean"
              value={code}
              onChange={setCode}
              onComplete={handleTotpComplete}
              disabled={isLoading}
              autoFocus
            />
          </div>
        )}

        {warning && <p className="text-sm text-muted-foreground">{warning}</p>}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {attemptsRemaining !== null && attemptsRemaining <= 3 && (
          <p className="text-sm text-muted-foreground">
            {fill(words.attemptsLeft, { count: String(attemptsRemaining) })}
          </p>
        )}

        <Button type="submit" className="w-full" disabled={!canSubmit || isLoading}>
          {content.button}
        </Button>

        <Button
          type="button"
          variant="link"
          className="w-full"
          onClick={switchMode}
          disabled={isLoading}
        >
          {useBackupCode ? content.toggle.toTotp : content.toggle.toBackup}
        </Button>
      </form>
    </>
  );
}

export const TwoFactorChallengeDialog = memo(TwoFactorChallengeDialogRaw);
