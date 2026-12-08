import type { Meta, StoryObj } from '@storybook/react-vite';

import { expect, waitFor, within } from 'storybook/test';

import { AiAgentNotice, AiAgentPolicyProvider, DefaultFooter } from '@djangocfg/layouts';
import { AuthLayoutProvider, AuthShell, AuthTopBar, IdentifierStep, MockAuthFormProvider } from '@djangocfg/layouts/testing';
import { ThemeProvider } from '@djangocfg/ui-core/theme';

const DENY = { mode: 'deny', policyUrl: '/ai-policy' } as const;
const VIEWPORTS = {
  desktop: { name: 'Desktop (1280x800)', styles: { width: '1280px', height: '800px' }, type: 'desktop' },
} as const;

/** Text lines a block occupies, from its height and computed line height. */
function lineCount(el: HTMLElement): number {
  const style = getComputedStyle(el);
  const content = el.getBoundingClientRect().height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  return Math.round(content / parseFloat(style.lineHeight));
}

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

/**
 * A short content page: the page column is a flex column at least the viewport tall and the notice is its last child
 * with `placement="page-end"` (`mt-auto`), so it rests at the bottom as one small line, not mid-page as body text.
 */
export const ShortPage: Story = {
  tags: ['contract'],
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
  globals: { viewport: { value: 'desktop', isRotated: false } },
  render: () => (
    <AiAgentPolicyProvider value={DENY}>
      <div className="flex min-h-svh flex-col px-8 py-6">
        <h1 className="text-2xl font-semibold">Developers</h1>
        <p className="mt-2 text-sm text-muted-foreground">Create an API key to start.</p>
        <AiAgentNotice placement="page-end" />
      </div>
    </AiAgentPolicyProvider>
  ),
  play: async ({ canvasElement }) => {
    const view = canvasElement.ownerDocument.defaultView!;
    const notice = canvasElement.querySelector<HTMLElement>('[data-ai-agent-notice]')!;
    const body = within(canvasElement).getByText('Create an API key to start.');
    await expect(notice.querySelector('a')).toHaveAttribute('rel', 'terms-of-service');
    await waitFor(() => expect(notice.getBoundingClientRect().bottom).toBeGreaterThan(view.innerHeight - 48));
    await expect(notice.getBoundingClientRect().top - body.getBoundingClientRect().bottom).toBeGreaterThan(200);
    await expect(lineCount(notice)).toBe(1);
    await expect(getComputedStyle(notice).fontSize).toBe('11px');
  },
};

/** The sign-in page: the same small line under the form (`placement="under-form"`, as `AuthLayout` renders it). */
export const AuthPage: Story = {
  tags: ['contract'],
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
  globals: { viewport: { value: 'desktop', isRotated: false } },
  render: () => (
    <AiAgentPolicyProvider value={DENY}>
      <div className="h-[800px]">
        <MockAuthFormProvider step="identifier">
          <AuthLayoutProvider value={{ hideHeader: false, hasBrandPanel: false }}>
            <AuthShell variant="centered" topBar={<AuthTopBar brandPanel={false} />}>
              <IdentifierStep />
              <AiAgentNotice placement="under-form" />
            </AuthShell>
          </AuthLayoutProvider>
        </MockAuthFormProvider>
      </div>
    </AiAgentPolicyProvider>
  ),
  play: async ({ canvasElement }) => {
    const notice = canvasElement.querySelector<HTMLElement>('[data-ai-agent-notice]')!;
    const form = canvasElement.querySelector<HTMLElement>('form')!;
    await expect(notice.getBoundingClientRect().top).toBeGreaterThanOrEqual(form.getBoundingClientRect().bottom);
    await expect(getComputedStyle(notice).fontSize).toBe('11px');
    await expect(getComputedStyle(notice).textAlign).toBe('center');
    await expect(lineCount(notice)).toBeLessThanOrEqual(3);
  },
};
