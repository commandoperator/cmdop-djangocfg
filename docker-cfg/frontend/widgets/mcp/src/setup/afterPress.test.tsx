// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ isAuthenticated: true, isLoading: false, freshToken: async () => 'jwt' }));
vi.mock('@djangocfg/api/auth', () => ({ useAuth: () => auth }));

import { clipboard, mount } from '../stories/dom';
import { McpSetupButton } from './McpSetupButton';

const NOTE = 'Paste it only into your own agent.';
const server = { url: 'https://api.example.com/mcp/', name: 'Atlas' };
const answer = (body: unknown, status = 200) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(body, { status }));
const wait = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

let page: ReturnType<typeof mount>;
beforeEach(() => {
  vi.useFakeTimers();
  auth.isAuthenticated = true;
  page = mount();
});
afterEach(() => {
  page.unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('after the press', () => {
  it('a line with a code says whose it is until the code has ended and then that it is dead, and the button is itself again after 4 seconds', async () => {
    answer({ code: 'ABCD-EFGH-JKLM' });
    const copied = clipboard();
    await page.render(<McpSetupButton server={server} />);
    await page.press();
    expect(copied[0]).toContain('setup code: ABCD-EFGH-JKLM');
    expect(page.box.querySelector('button')!.textContent).toBe('Copied');
    expect(page.box.querySelector('[role=status]')!.textContent).toContain(NOTE);
    await wait(4_000);
    expect(page.box.querySelector('button')!.getAttribute('aria-label')).toBe('Connect your agent to Atlas');
    await wait(9 * 60_000);
    expect(page.box.textContent).toContain(NOTE);
    await wait(60_000);
    expect(page.box.textContent).not.toContain(NOTE);
    expect(page.box.querySelector('[role=status]')!.textContent).toContain('This line no longer works');
    await page.press();
    expect(page.box.textContent).toContain(NOTE);
    expect(page.box.textContent).not.toContain('no longer works');
  });

  it('is spoken once: the words stay the same element while the button turns back and the time runs', async () => {
    answer({ code: 'ABCD-EFGH-JKLM' });
    clipboard();
    await page.render(<McpSetupButton server={server} />);
    await page.press();
    const changes: MutationRecord[] = [];
    const watch = new MutationObserver((records) => changes.push(...records));
    watch.observe(page.box.querySelector('[role=status]')!, { childList: true, characterData: true, subtree: true });
    await wait(9 * 60_000);
    await page.render(<McpSetupButton server={server} />);
    expect(changes).toHaveLength(0);
    await wait(60_000);
    expect(changes.length).toBeGreaterThan(0);
    watch.disconnect();
  });

  it('a computer that slept through the ten minutes says so on coming back', async () => {
    answer({ code: 'ABCD-EFGH-JKLM' });
    clipboard();
    await page.render(<McpSetupButton server={server} />);
    await page.press();
    vi.setSystemTime(Date.now() + 11 * 60_000);
    await act(async () => void window.dispatchEvent(new Event('focus')));
    expect(page.box.textContent).toContain('no longer works');
  });

  it('a blocked clipboard keeps no dead line to copy', async () => {
    answer({ code: 'ABCD-EFGH-JKLM' });
    clipboard(false);
    await page.render(<McpSetupButton server={server} />);
    await page.press();
    await wait(10 * 60_000);
    expect(page.box.querySelector('textarea')).toBeNull();
    expect(page.box.textContent).toContain('no longer works');
  });

  it('a second press starts the ten minutes again, or takes the words away when it brings no code', async () => {
    const fetch = answer({ code: 'ABCD-EFGH-JKLM' });
    clipboard();
    await page.render(<McpSetupButton server={server} />);
    await page.press();
    await wait(9 * 60_000);
    await page.press();
    await wait(9 * 60_000);
    expect(page.box.textContent).toContain(NOTE);
    fetch.mockImplementation(async () => Response.json({}, { status: 503 }));
    await page.press();
    expect(page.box.textContent).not.toContain(NOTE);
    expect(page.box.textContent).toContain('Copied without a one-time code');
  });

  it('a guest is told where to paste, and nothing of a code', async () => {
    auth.isAuthenticated = false;
    const copied = clipboard();
    await page.render(<McpSetupButton server={server} />);
    await page.press();
    expect(copied[0]).not.toContain('setup code');
    expect(page.box.textContent).toContain('paste it into your agent’s chat');
    expect(page.box.textContent).not.toContain(NOTE);
  });

  it('a blocked clipboard shows the line, with the warning when it carries a code', async () => {
    answer({ code: 'ABCD-EFGH-JKLM' });
    clipboard(false);
    const onCopied = vi.fn();
    const onLine = vi.fn();
    await page.render(<McpSetupButton server={server} onCopied={onCopied} onLine={onLine} />);
    await page.press();
    expect(page.box.querySelector('textarea')!.value).toContain('ABCD-EFGH-JKLM');
    expect(page.box.textContent).toContain(NOTE);
    expect(onCopied).not.toHaveBeenCalled();
    expect(onLine).toHaveBeenCalledOnce();
  });

  it('a project’s no is quoted, and no line counts as made', async () => {
    answer({ error: 'refused', error_description: 'Choose a project.' }, 403);
    clipboard();
    const onLine = vi.fn();
    await page.render(<McpSetupButton server={server} onLine={onLine} />);
    await page.press();
    expect(page.box.querySelector('[role=alert]')!.textContent).toBe('Choose a project.');
    expect(onLine).not.toHaveBeenCalled();
  });
});
