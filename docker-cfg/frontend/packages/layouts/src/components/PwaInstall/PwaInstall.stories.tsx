import type { Meta, StoryObj } from '@storybook/react-vite';
import { MessageCircle } from 'lucide-react';

import { PwaInstallSheet, PwaInstallView } from './PwaInstallView';
import { PWA_INSTALL_DICTIONARIES } from './i18n';

const en = PWA_INSTALL_DICTIONARIES.en;
const noop = () => {};

const Page = ({ children }: { children?: React.ReactNode }) => (
  <div className="min-h-svh space-y-3 bg-background p-4 text-foreground">
    <h1 className="text-lg font-semibold">Orders</h1>
    {Array.from({ length: 14 }, (_, i) => (
      <div key={i} className="rounded-lg border p-4 text-sm">Order {1042 + i}</div>
    ))}
    {children}
  </div>
);

const meta = {
  title: 'Packages/Layouts/PwaInstall',
  component: PwaInstallView,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The offer `BaseApp pwaInstall` shows to install the site as an app. When it appears and what it remembers is covered by unit tests; this renders the looks.',
      },
    },
  },
  decorators: [(Story) => <Page><Story /></Page>],
  args: { variant: 'bar', route: 'native', name: 'Acme', copy: en, onAct: noop, onDismiss: noop, onNever: noop },
} satisfies Meta<typeof PwaInstallView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Bar: Story = {};

export const BarIphone: Story = { args: { route: 'ios-steps' } };

export const BarInsideAnotherApp: Story = { args: { route: 'open-in-safari' } };

export const BarLongName: Story = { args: { name: 'International Freight Forwarding Portal', route: 'ios-steps' } };

export const Card: Story = { args: { variant: 'card' } };

export const CardIpad: Story = { args: { variant: 'card', route: 'ios-steps' } };

export const Russian: Story = { args: { copy: PWA_INSTALL_DICTIONARIES.ru, route: 'ios-steps' } };

export const ArabicRtl: Story = {
  args: { copy: PWA_INSTALL_DICTIONARIES.ar },
  decorators: [(Story) => <div dir="rtl" lang="ar"><Story /></div>],
};

/** The site has its own bottom bar: `offsetBottom` lifts the offer above it. */
export const AboveATabBar: Story = {
  args: { offsetBottom: '3.5rem' },
  decorators: [
    (Story) => (
      <>
        <Story />
        <nav className="fixed inset-x-0 bottom-0 z-40 flex h-14 items-center justify-around border-t bg-background text-sm">
          <span>Home</span><span>Orders</span><span>Profile</span>
        </nav>
      </>
    ),
  ],
};

/** A fixed button of the page adds `--pwa-install-h` to its distance, as the assistant's button does. */
export const WithAFloatingButton: Story = {
  decorators: [
    (Story) => (
      <>
        <Story />
        <span
          aria-hidden
          className="fixed end-4 z-40 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg"
          style={{ bottom: 'max(1rem, calc(var(--pwa-install-h, 0px) + 0.75rem))' }}
        >
          <MessageCircle />
        </span>
      </>
    ),
  ],
};

export const IphoneSteps: Story = {
  render: () => <PwaInstallSheet open route="ios-steps" name="Acme" copy={en} onOpenChange={noop} onNever={noop} />,
};
