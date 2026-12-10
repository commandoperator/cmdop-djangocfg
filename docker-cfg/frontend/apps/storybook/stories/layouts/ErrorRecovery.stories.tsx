import type { Meta, StoryObj } from '@storybook/nextjs-vite';

import { AppErrorFallback } from '@djangocfg/layouts/components';

/**
 * Generic React crash fallback, independent of the app's route shell.
 * A 404 is a different, consumer-owned Next not-found page.
 */
const meta = {
  title: 'Layouts/Crash recovery',
  component: AppErrorFallback,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof AppErrorFallback>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Backwards compatible: hard Refresh only, no fake support address. */
export const ReloadOnly: Story = {
  args: {},
};

/** One optional native route away from a broken provider/router. */
export const RecoveryLink: Story = {
  args: {
    recoveryHref: '/en/catalog/',
  },
};

/** Product-specific copy remains plain text, with optional actual support. */
export const CustomLabelAndSupport: Story = {
  args: {
    recoveryHref: '/en/catalog/',
    recoveryLabel: 'Browse catalog',
    supportEmail: 'help@example.com',
  },
};

/** An invalid route disappears instead of becoming an open redirect. */
export const UnsafeRecoveryIgnored: Story = {
  args: {
    recoveryHref: '//other.example',
  },
};
