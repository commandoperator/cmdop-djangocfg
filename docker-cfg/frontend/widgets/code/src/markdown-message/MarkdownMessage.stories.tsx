import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';

import { MarkdownMessage } from './index';

const meta = {
  title: 'Widgets/Code/MarkdownMessage',
  component: MarkdownMessage,
} satisfies Meta<typeof MarkdownMessage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The table of emoji names loads for this text and for no text without a name. */
export const EmojiNames: Story = {
  args: { content: '**Released** :rocket:\n\n- tests :white_check_mark:\n- at 10:30:45' },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement).toHaveTextContent('Released 🚀'));
    await expect(canvasElement).toHaveTextContent('tests ✅');
    await expect(canvasElement).toHaveTextContent('at 10:30:45');
  },
};
