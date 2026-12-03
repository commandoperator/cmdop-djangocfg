import type { Meta, StoryObj } from '@storybook/react-vite';

import { AiAgentNotice, DefaultFooter } from '@djangocfg/layouts';
import { ThemeProvider } from '@djangocfg/ui-core/theme';

const meta: Meta<typeof AiAgentNotice> = {
  title: 'Packages/Layouts/AiAgentNotice',
  component: AiAgentNotice,
  parameters: {
    docs: {
      description: {
        component:
          'The visible AI agent notice (`BaseApp aiAgents={{ mode: "deny", policyUrl }}`). Same text for people and agents; nothing in allow mode. The footer and the auth layout render it on their own.',
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof AiAgentNotice>;

export const Deny: Story = {
  args: { policy: { mode: 'deny', policyUrl: '/ai-policy' } },
};

export const CustomText: Story = {
  args: { policy: { mode: 'deny', policyUrl: '/ai-policy', notice: 'This site is for people only. Automated agents may not use it.' } },
};

export const Allow: Story = {
  args: { policy: { mode: 'allow' } },
};

export const InFooter: Story = {
  render: () => (
    <ThemeProvider defaultTheme="dark">
      <DefaultFooter
        config={{ variant: 'simple', aiAgents: { mode: 'deny', policyUrl: '/ai-policy' }, meta: { copyright: '© 2026 Example' } }}
      />
    </ThemeProvider>
  ),
};
