import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { expect, screen, waitFor } from 'storybook/test';

import {
  accountApiMock,
  beginTwoFactorChallenge,
  endTwoFactorChallenge,
  secondFactorSession,
  TwoFactorChallengeDialog,
  TwoFactorSetup,
} from '@djangocfg/layouts/testing';

import { TwoFactorSetupDialog } from '../../layouts/SettingsLayout/components/TwoFactorSection/TwoFactorSetupDialog';

const meta = {
  title: 'Packages/Layouts/TwoFactorSetup',
  component: TwoFactorSetup,
  beforeEach: accountApiMock(),
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Enable-2FA flow (QR, confirmation code, backup codes). The setup endpoint is answered by `accountApiMock` (a fixed secret), so the story is the same everywhere; a failed start shows the error with a Retry action.',
      },
    },
  },
} satisfies Meta<typeof TwoFactorSetup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { onComplete: () => {}, onSkip: () => {} },
};

/** Presses the mouse where a person would: on whatever the browser finds at that point, not on an element we chose. */
function mouse(type: 'down' | 'move' | 'up', x: number, y: number) {
  const target = document.elementFromPoint(x, y);
  if (!target) throw new Error(`Nothing at ${x}, ${y}`);
  const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0 };
  target.dispatchEvent(new PointerEvent(`pointer${type}`, { ...init, pointerType: 'mouse' }));
  target.dispatchEvent(new MouseEvent(`mouse${type}`, init));
  // The dialog decides about a press outside on the click that ends it.
  if (type === 'up') target.dispatchEvent(new MouseEvent('click', init));
}

const findCode = () =>
  waitFor(() => {
    const code = document.querySelector('[role="dialog"] [data-scannable-code]');
    if (!code) throw new Error('The code is not shown yet');
    return code;
  });

/** What a QR scanner of the browser does: a layer over the whole page, added to `<body>`, where a box is drawn. */
async function drawBoxAroundCode() {
  const code = await findCode();
  const layer = document.createElement('div');
  layer.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(255,255,255,.6);cursor:crosshair';
  const seen: string[] = [];
  for (const type of ['mousedown', 'mousemove', 'mouseup']) layer.addEventListener(type, () => seen.push(type));
  document.body.append(layer);
  try {
    const { left, top, right, bottom } = code.getBoundingClientRect();
    mouse('down', left - 4, top - 4);
    mouse('move', right, bottom);
    mouse('up', right + 4, bottom + 4);
    // As long as such a layer stays before it hides itself for the picture; a dialog that closes has begun to by then.
    await new Promise((resolve) => setTimeout(resolve, 100));
  } finally {
    layer.remove();
  }
  await expect(seen).toEqual(['mousedown', 'mousemove', 'mouseup']);
  await expect(code.closest('[role="dialog"]')).toHaveAttribute('data-state', 'open');
}

function RequiredAtSignIn() {
  useEffect(() => {
    secondFactorSession({ requires_2fa_setup: true, setup_session_id: 'mock-session-id' });
    beginTwoFactorChallenge({ sessionId: 'mock-session-id' });
    return () => endTwoFactorChallenge();
  }, []);
  return <TwoFactorChallengeDialog onVerified={() => {}} />;
}

/** A browser extension can draw its box around the code of the sign-in dialog. */
export const ScannedAtSignIn: Story = {
  render: () => <RequiredAtSignIn />,
  play: drawBoxAroundCode,
};

function OpenInSettings() {
  const [open, setOpen] = useState(true);
  return <TwoFactorSetupDialog open={open} onOpenChange={setOpen} onComplete={() => {}} />;
}

/** The same over the dialog of the settings, which stays open under the box and still closes by its own backdrop. */
export const ScannedInSettings: Story = {
  render: () => <OpenInSettings />,
  play: async () => {
    await drawBoxAroundCode();
    mouse('down', 4, 4);
    mouse('up', 4, 4);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  },
};
