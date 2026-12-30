import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import '../../../styles/index.css';

import { HostShell } from './stories/host-shell';

/**
 * The contract of `AssistantFrame` in a host's shell: `header` (own | host), `tone` (inherit | light | dark), `density` (comfortable | compact)
 * and the `notice` slot, on a light app header, a dark 4.5rem site header and a public site shell, at 1440 and at 390 (the phone sheet).
 * Each behaviour has one play; the rest are for the eye in both themes. The host declares its header tokens on `:root` (see `stories/host-shell.tsx`).
 */
const meta = {
  title: 'Widgets/Chat/Assistant/Host shells',
  component: HostShell,
  parameters: { layout: 'fullscreen', a11y: { test: 'error' } },
} satisfies Meta<typeof HostShell>;
export default meta;
type Story = StoryObj<typeof meta>;

const column = (root: HTMLElement) => within(root).getByRole('complementary', { name: 'Order assistant' });
const panelHeader = (panel: HTMLElement) => panel.querySelector<HTMLElement>('.chat-panel-header')!;
/** Relative luminance of a computed `rgb()` / `rgba()` colour, 0 (black) to 1 (white). */
function luminance(color: string): number {
  const [r = 0, g = 0, b = 0] = (color.match(/[\d.]+/g) ?? []).slice(0, 3).map((part) => {
    const c = Number(part) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** The first non-transparent background up the tree. */
function groundOf(element: Element): string {
  for (let node: Element | null = element; node; node = node.parentElement) {
    const bg = getComputedStyle(node).backgroundColor;
    if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
  }
  return 'rgb(255, 255, 255)';
}

/** A light app header (3rem), the panel's own header, the page theme. Today's look for a host that passes nothing. */
export const LightAppHeader: Story = { args: { shell: 'light-app' } };

/**
 * The host's `h2` is a condensed uppercase display face, unlayered. The title keeps the body family at `--panel-title-size`:
 * it is still a heading for assistive tech, but no host heading rule styles it.
 */
export const HostileHeadings: Story = {
  args: { shell: 'light-app', hostile: true },
  play: async ({ canvasElement }) => {
    const panel = column(canvasElement);
    const title = within(panel).getByRole('heading', { name: 'Order assistant' });
    const style = getComputedStyle(title);
    await expect(style.fontSize).toBe('14px');
    await expect(style.fontFamily).not.toMatch(/Impact/);
    await expect(style.fontFamily).toBe(getComputedStyle(panelHeader(panel)).fontFamily);
    await expect(style.letterSpacing).not.toBe(`${0.12 * 14}px`);
    await expect(title.getBoundingClientRect().height).toBeLessThan(24);
  },
};

/**
 * A dark 4.5rem site header and `header="host" tone="dark" density="compact"`: the band runs across page and panel, the two
 * hairlines are one line, title and Close take the band's ink.
 */
export const DarkSiteHeader: Story = {
  args: { shell: 'dark-app', header: 'host', tone: 'dark', density: 'compact', hostile: true, notice: true },
  globals: { theme: 'light' },
  play: async ({ canvasElement }) => {
    const host = within(canvasElement).getByTestId('host-header').getBoundingClientRect();
    const panel = column(canvasElement);
    const band = panelHeader(panel);
    const rect = band.getBoundingClientRect();
    await expect(rect.height).toBe(72);
    await expect(rect.top).toBe(host.top);
    await expect(rect.bottom).toBe(host.bottom);
    const style = getComputedStyle(band);
    await expect(style.backgroundColor).toBe(getComputedStyle(within(canvasElement).getByTestId('host-header')).backgroundColor);
    await expect(style.borderBottomColor).toBe(getComputedStyle(within(canvasElement).getByTestId('host-header')).borderBottomColor);
    // No seam: the clip takes no border width (a transparent one showed the page through the band), and the divider sits above the column, from the band down.
    const clip = panel.parentElement!;
    await expect(getComputedStyle(clip).borderLeftWidth).toBe('0px');
    const divider = getComputedStyle(clip, '::before');
    await expect(divider.zIndex).toBe('1');
    await expect(divider.top).toBe(`${rect.height}px`);
    const close = within(band).getByRole('button', { name: 'Close' });
    await expect(getComputedStyle(close).color).toBe(style.color);
    await expect(luminance(style.color)).toBeGreaterThan(0.8);
  },
};

/** `tone="dark"` in a light page: the panel and everything in it (composer, code, menus' triggers) take ui-core's dark tokens. */
export const DarkPanelInLightPage: Story = {
  args: { shell: 'light-app', tone: 'dark', long: true },
  globals: { theme: 'light' },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement).getByRole('main');
    const panel = column(canvasElement);
    await expect(luminance(groundOf(page))).toBeGreaterThan(0.8);
    await expect(luminance(groundOf(panel))).toBeLessThan(0.05);
    await expect(getComputedStyle(panel).colorScheme).toBe('dark');
    const composer = await waitFor(() => {
      const box = panel.querySelector('.composer-box');
      if (!box) throw new Error('composer not mounted');
      return box;
    });
    await expect(luminance(groundOf(composer))).toBeLessThan(0.05);
  },
};

/** `tone="light"` in a dark page: the same light tokens the page would use, scoped to the panel. */
export const LightPanelInDarkPage: Story = {
  args: { shell: 'light-app', tone: 'light', long: true },
  globals: { theme: 'dark' },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement).getByRole('main');
    const panel = column(canvasElement);
    await expect(luminance(groundOf(page))).toBeLessThan(0.05);
    await expect(luminance(groundOf(panel))).toBeGreaterThan(0.8);
    await expect(luminance(getComputedStyle(panel).color)).toBeLessThan(0.1);
  },
};

/** `density="compact"`: messages at 14px with 1.5 leading and a 2rem composer control, matching a 14px product body. */
export const Compact: Story = {
  args: { shell: 'light-app', density: 'compact', long: true },
  play: async ({ canvasElement }) => {
    const panel = column(canvasElement);
    const surface = await waitFor(() => {
      const node = panel.querySelector<HTMLElement>('.chat-surface');
      if (!node) throw new Error('transcript not mounted');
      return node;
    });
    await expect(getComputedStyle(surface).fontSize).toBe('14px');
    await expect(getComputedStyle(surface).lineHeight).toBe('21px');
    const send = panel.querySelector<HTMLElement>('.composer-box button');
    if (send) await expect(send.getBoundingClientRect().height).toBeLessThanOrEqual(32);
  },
};

/** Scrolled away from the newest answer, the jump button sits in its own gutter above the composer, never over a line of text, and stays. */
export const ScrollButtonInGutter: Story = {
  args: { shell: 'light-app', long: true },
  play: async ({ canvasElement }) => {
    const panel = column(canvasElement);
    const log = await within(panel).findByRole('log');
    await waitFor(() => expect(log.scrollHeight).toBeGreaterThan(log.clientHeight + 400));
    // Scroll up the way a reader does: the wheel is what tells the follow engine the reader left (a bare scrollTop is taken back).
    await new Promise((resolve) => setTimeout(resolve, 600));
    log.dispatchEvent(new WheelEvent('wheel', { deltaY: -800, bubbles: true }));
    log.scrollTop = 0;
    const jump = await within(panel).findByRole('button', { name: /latest|newest|bottom/i }, { timeout: 3000 });
    const button = jump.getBoundingClientRect();
    const viewport = log.getBoundingClientRect();
    await expect(button.top).toBeGreaterThanOrEqual(viewport.bottom - 0.5);
    const composer = panel.querySelector('.composer-box')!.getBoundingClientRect();
    await expect(button.bottom).toBeLessThanOrEqual(composer.top + 0.5);
    // The gutter took its height from the transcript; the pin state did not flip back.
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(within(panel).getByRole('button', { name: /latest|newest|bottom/i })).toBeVisible();
    await userEvent.click(jump);
    await waitFor(() => expect(within(panel).queryByRole('button', { name: /latest|newest|bottom/i })).toBeNull());
  },
};

/** The host's demo disclaimer and its "share the current order" switch live in the `notice` slot, one quiet line under the header. */
export const Notice: Story = {
  args: { shell: 'light-app', notice: true },
  play: async ({ canvasElement }) => {
    const panel = column(canvasElement);
    const note = within(panel).getByRole('note');
    await expect(panelHeader(panel).nextElementSibling).toBe(note);
    const share = within(note).getByRole('checkbox', { name: 'Share the current order' });
    await expect(share).toBeChecked();
    await userEvent.click(share);
    await expect(share).not.toBeChecked();
    await userEvent.click(within(note).getByRole('button', { name: 'Hide notice' }));
    await waitFor(() => expect(within(panel).queryByRole('note')).toBeNull());
  },
};

/**
 * A plain notice (a bare string, no `AssistantNotice`) of about three lines at 400 px: clamped to two, and the third line is cut at the
 * line box. The clamp sits on an unpadded box; a clamp on the padded slot showed the top of the third line in the bottom padding.
 */
export const PlainNoticeClamped: Story = {
  args: { shell: 'light-app', notice: 'plain' },
  play: async ({ canvasElement }) => {
    const panel = column(canvasElement);
    const note = within(panel).getByRole('note');
    await expect(note).toHaveTextContent(/resets tonight/);
    const clamped = [note, ...note.querySelectorAll<HTMLElement>('*')].find((node) => getComputedStyle(node).webkitLineClamp === '2');
    await expect(clamped).toBeDefined();
    const style = getComputedStyle(clamped!);
    // The clipping box is the content box: nothing of a third line can show in padding.
    await expect(style.overflow).toBe('hidden');
    await expect(style.paddingTop).toBe('0px');
    await expect(style.paddingBottom).toBe('0px');
    const line = parseFloat(style.lineHeight);
    await expect(clamped!.scrollHeight).toBeGreaterThan(clamped!.clientHeight);
    await expect(clamped!.getBoundingClientRect().height).toBeLessThanOrEqual(2 * line + 0.5);
    // The slot still pads the text and runs the hairline across the panel.
    const slot = getComputedStyle(note);
    await expect(slot.paddingTop).toBe('8px');
    await expect(note.getBoundingClientRect().width).toBe(panel.getBoundingClientRect().width);
  },
};

/** A public site shell (4rem light header) with the band continued; the page theme decides the tone. */
export const SiteShell: Story = { args: { shell: 'site', header: 'host', notice: true } };

/** The document scrolls: the column stays beside it, with the band continued too. */
export const SiteShellScrolled: Story = {
  args: { shell: 'site', header: 'host', scrolls: true },
  play: async ({ canvasElement }) => {
    const panel = column(canvasElement);
    window.scrollTo(0, 900);
    await waitFor(() => expect(window.scrollY).toBe(900));
    await expect(Math.round(panel.getBoundingClientRect().top)).toBe(0);
    window.scrollTo(0, 0);
  },
};

/** The phone sheet in the dark site shell: the same header band, tone and notice reach the portalled sheet. */
export const PhoneDarkSiteHeader: Story = {
  args: { shell: 'dark-app', header: 'host', tone: 'dark', density: 'compact', width: 'phone', notice: true },
  globals: { theme: 'light' },
  parameters: { viewport: { defaultViewport: 'iphone14' } },
  play: async ({ canvasElement }) => {
    const sheet = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Order assistant' });
    await expect(sheet).toHaveClass('dark');
    await expect(sheet).toHaveClass('chat-header-host');
    const band = panelHeader(sheet);
    await expect(band.getBoundingClientRect().height).toBe(72);
    await expect(luminance(getComputedStyle(band).color)).toBeGreaterThan(0.8);
    await expect(within(sheet).getByRole('note')).toBeVisible();
  },
};

/** The phone sheet with `tone="light"` in a dark page. */
export const PhoneLightPanel: Story = {
  args: { shell: 'light-app', tone: 'light', width: 'phone' },
  globals: { theme: 'dark' },
  parameters: { viewport: { defaultViewport: 'iphone14' } },
};

/** The site shell on a phone, page theme. */
export const PhoneSiteShell: Story = {
  args: { shell: 'site', header: 'host', width: 'phone', notice: true },
  parameters: { viewport: { defaultViewport: 'iphone14' } },
};
