import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

import { LocaleSuggestionView } from './LocaleSuggestionView';

const meta = {
  title: 'Packages/Layouts/LocaleSuggestion',
  component: LocaleSuggestionView,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The hint card `BaseApp` shows when the browser language is a site locale other than the current one. It is written in the visitor\'s language and names the target in its own. The decision and the memory are covered by unit tests; this renders the view.',
      },
    },
  },
  decorators: [(Story) => <div className="relative h-72 bg-background"><Story /></div>],
  args: { browserLanguage: 'de-DE', target: 'de', onSwitch: () => {}, onDismiss: () => {} },
} satisfies Meta<typeof LocaleSuggestionView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const German: Story = {};

export const Japanese: Story = { args: { browserLanguage: 'ja', target: 'ja' } };

/** An Arabic reader on an English page: the card is right-to-left, the page is not. */
export const ArabicRtl: Story = { args: { browserLanguage: 'ar', target: 'ar' } };

/** A language with no bundled copy falls back to English, still naming the target natively. */
export const UnbundledLanguage: Story = { args: { browserLanguage: 'cs', target: 'cs' } };

/** A site with a bar of its own at the bottom says how far up the card goes: `--cfg-hint-bottom`. */
export const AboveTheSitesBar: Story = {
  parameters: { viewport: { defaultViewport: 'iphone14' } },
  decorators: [
    (Story) => (
      <div style={{ '--cfg-hint-bottom': '5.5rem' } as React.CSSProperties}>
        <Story />
        <div data-bar className="fixed inset-x-0 bottom-0 flex h-[4.5rem] items-center justify-between border-t bg-card px-4 text-sm">
          <span>1,250 / month</span>
          <button type="button" className="rounded-md bg-primary px-3 py-2 text-primary-foreground">Request</button>
        </div>
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const card = canvasElement.querySelector('[data-locale-suggestion]')!.getBoundingClientRect();
    const bar = canvasElement.querySelector('[data-bar]')!.getBoundingClientRect();
    await expect(Math.round(bar.top - card.bottom)).toBe(16);
  },
};
