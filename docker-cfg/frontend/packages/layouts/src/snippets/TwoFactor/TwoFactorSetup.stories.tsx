import type { Meta, StoryObj } from '@storybook/react-vite';

import { TwoFactorSetup, accountApiMock } from '@djangocfg/layouts/testing';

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
