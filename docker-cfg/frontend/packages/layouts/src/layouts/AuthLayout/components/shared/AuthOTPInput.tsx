'use client';

import React, { memo } from 'react';

import { useAppT } from '@djangocfg/i18n';
import { OTPInput } from '@djangocfg/ui-core/components';

import { AUTH } from '../../constants';

export interface AuthOTPInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Accessible name of the field, translated. Default: the title of the code step. */
  label?: string;
  onComplete?: (value: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  /** Marks the cells as wrong and, when it turns on, puts the focus back in them for the next code. */
  error?: boolean;
  /** The id of the message that explains the error (`aria-describedby`). */
  errorId?: string;
  size?: 'sm' | 'default' | 'lg';
  length?: number;
}

/** Six cells fit a 320 px screen. */
const NARROW_SLOT = 'max-sm:h-10 max-sm:w-10';

/**
 * AuthOTPInput - Reusable OTP input with consistent styling.
 *
 * Used in: OTPStep (email, 4 or 6 digits).
 *
 * Memoised: re-renders only when value, label, disabled, autoFocus, size or
 * length change. `onChange` and `onComplete` are compared by reference — callers
 * should stabilise them with useCallback.
 */
function AuthOTPInputRaw({
  value,
  onChange,
  label,
  onComplete,
  disabled = false,
  autoFocus = true,
  error = false,
  errorId,
  size,
  length = AUTH.TOTP_LENGTH,
}: AuthOTPInputProps) {
  const t = useAppT();
  const containerRef = React.useRef<HTMLDivElement>(null);

  // The field is disabled while the code is checked, which drops the focus; when the answer is "wrong", put it back
  // so the next code can be typed at once. The error id names the reason for a screen reader on the field itself.
  React.useEffect(() => {
    const input = containerRef.current?.querySelector('input');
    if (!input) return;
    if (errorId) input.setAttribute('aria-describedby', errorId);
    else input.removeAttribute('aria-describedby');
    input.setAttribute('aria-invalid', error ? 'true' : 'false');
    if (error && !disabled) input.focus();
  }, [error, errorId, disabled]);

  return (
    <div className="auth-otp-container" ref={containerRef}>
      <OTPInput
        aria-label={label ?? t('layouts.auth.otp.title')}
        length={length}
        validationMode="numeric"
        pasteBehavior="clean"
        value={value}
        onChange={onChange}
        onComplete={onComplete}
        disabled={disabled}
        autoFocus={autoFocus}
        error={error}
        size={size}
        slotClassName={length > 4 ? NARROW_SLOT : undefined}
      />
    </div>
  );
}

export const AuthOTPInput = memo(AuthOTPInputRaw);
