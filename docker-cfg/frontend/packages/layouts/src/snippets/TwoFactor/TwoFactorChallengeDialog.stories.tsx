import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect } from 'react';

import {
  accountApiMock,
  beginTwoFactorChallenge,
  endTwoFactorChallenge,
  secondFactorSession,
  TwoFactorChallengeDialog,
} from '@djangocfg/layouts/testing';

function Harness({ setup = false }: { setup?: boolean }) {
  useEffect(() => {
    if (setup) secondFactorSession({ requires_2fa_setup: true, setup_session_id: 'mock-session-id' });
    beginTwoFactorChallenge({ sessionId: 'mock-session-id' });
    return () => endTwoFactorChallenge();
  }, [setup]);

  return <TwoFactorChallengeDialog onVerified={() => {}} />;
}

const meta = {
  title: 'Packages/Layouts/TwoFactorChallengeDialog',
  component: Harness,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Second-factor prompt that opens over the page when a sign-in step begins a challenge. Verification calls the real endpoint, so a submitted code shows the server error here.',
      },
    },
  },
} satisfies Meta<typeof Harness>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {};

/** The project requires a second factor and the account has none: the sign-in goes on after the setup. */
export const RequiredSetup: Story = { args: { setup: true }, beforeEach: accountApiMock() };
