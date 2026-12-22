// @vitest-environment jsdom
import React, { StrictMode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TwoFactorSetup } from './TwoFactorSetup';

const api = vi.hoisted(() => ({
  start: vi.fn(), confirm: vi.fn(), requiredStart: vi.fn(), requiredConfirm: vi.fn(), setSession: vi.fn(),
}));
vi.mock('../../../../api/src/_api/endpoints', () => ({
  cfgTotpSetupCreate: api.start,
  cfgTotpSetupConfirmCreate: api.confirm,
  cfgTotpSetupRequiredCreate: api.requiredStart,
  cfgTotpSetupRequiredConfirmCreate: api.requiredConfirm,
}));
vi.mock('../../../../api/src/runtime/auth', () => ({ auth: { setSession: api.setSession } }));
vi.mock('../../../../api/src/auth/trace', () => ({ authTrace: vi.fn() }));
vi.mock('../../../../api/src/auth/utils/logger', () => ({ authLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@djangocfg/api/auth', async () => ({
  AUTH_CONSTANTS: { TOTP_LENGTH: 6 },
  useTwoFactorSetup: (await import('../../../../api/src/auth/hooks/useTwoFactorSetup')).useTwoFactorSetup,
}));
vi.mock('@djangocfg/i18n', () => ({ useAppT: () => (key: string) => key }));
vi.mock('@djangocfg/ui-core/components', () => ({
  Button: (props: React.ComponentProps<'button'>) => <button {...props} />,
  Alert: ({ children }: React.PropsWithChildren) => <div role="alert">{children}</div>,
  AlertDescription: ({ children }: React.PropsWithChildren) => <p>{children}</p>,
  Preloader: ({ text }: { text: string }) => <p>{text}</p>,
  Collapsible: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  CollapsibleContent: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  CollapsibleTrigger: ({ children }: React.PropsWithChildren) => <>{children}</>,
  OTPInput: ({ value, onChange }: { value: string; onChange: (value: string) => void }) =>
    <input aria-label="Verification code" value={value} onInput={e => onChange(e.currentTarget.value)} />,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const provisioned = {
  device_id: 'fixture-device', secret: 'fixture', provisioning_uri: 'fixture:enrollment',
  qr_code_base64: '', expires_in: 300,
};
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  // Any unexpected extra call remains pending so the test fails deterministically.
  api.start.mockReset().mockImplementation(() => new Promise(() => {}));
  api.confirm.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function button(key: string) {
  const found = Array.from(host.querySelectorAll('button')).find(item => item.textContent === key);
  if (!found) throw new Error(`Missing button: ${key}`);
  return found;
}

describe('two-factor enrollment', () => {
  it('retains a rejection across renders and starts once on each opening', async () => {
    api.start.mockRejectedValueOnce(new Error('Setup unavailable'));
    const open = () => root.render(<StrictMode><TwoFactorSetup onComplete={() => {}} /></StrictMode>);
    await act(async () => open());
    expect(api.start).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[role=alert]')?.textContent).toBe('Setup unavailable');
    await act(async () => open());
    expect(api.start).toHaveBeenCalledTimes(1);
    expect(button('ui.actions.retry')).toBeDefined();

    await act(async () => root.render(null));
    api.start.mockResolvedValueOnce(provisioned);
    await act(async () => open());
    expect(api.start).toHaveBeenCalledTimes(2);
    expect(host.querySelector('svg')).not.toBeNull();
    expect(host.querySelector('input')).not.toBeNull();
  });

  it('retries only on request and finishes after backup-code dismissal', async () => {
    api.start.mockRejectedValueOnce(new Error('Please retry')).mockResolvedValueOnce(provisioned);
    api.confirm.mockResolvedValueOnce({ backup_codes: ['fixture-backup'], backup_codes_warning: '' });
    const complete = vi.fn();
    await act(async () => root.render(<StrictMode><TwoFactorSetup onComplete={complete} /></StrictMode>));
    await act(async () => button('ui.actions.retry').click());
    expect(api.start).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[role=alert]')).toBeNull();

    const input = host.querySelector('input')!;
    await act(async () => {
      input.value = '123456';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('layouts.auth.setup.qrCode.button').click());
    expect(api.confirm).toHaveBeenCalledExactlyOnceWith({ device_id: 'fixture-device', code: '123456' });
    expect(host.textContent).toContain('fixture-backup');
    expect(complete).not.toHaveBeenCalled();
    await act(async () => button('layouts.auth.setup.complete.done').click());
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('finishes a waiting sign-in only after the backup codes, also when the dialog is closed there', async () => {
    const signInApi = { access_token: 'access', refresh_token: 'refresh', backup_codes: ['fixture-backup'], backup_codes_warning: '' };
    api.requiredStart.mockReset().mockResolvedValue(provisioned);
    api.requiredConfirm.mockReset().mockResolvedValue(signInApi);
    api.setSession.mockReset();
    const complete = vi.fn();
    const finishRef: React.RefObject<(() => void) | null> = { current: null };
    await act(async () =>
      root.render(<TwoFactorSetup setupSessionId="setup-1" finishRef={finishRef} onComplete={complete} />));
    expect(api.requiredStart).toHaveBeenCalledWith({ setup_session_id: 'setup-1', device_name: undefined });
    expect(api.start).not.toHaveBeenCalled();
    expect(finishRef.current).toBeNull();

    const input = host.querySelector('input')!;
    await act(async () => {
      input.value = '123456';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('layouts.auth.setup.qrCode.button').click());
    expect(host.textContent).toContain('fixture-backup');
    expect(api.setSession).not.toHaveBeenCalled();

    await act(async () => finishRef.current!());
    expect(api.setSession).toHaveBeenCalledExactlyOnceWith({ access: 'access', refresh: 'refresh' }, { newSession: true });
    expect(complete).toHaveBeenCalledTimes(1);
  });
});
