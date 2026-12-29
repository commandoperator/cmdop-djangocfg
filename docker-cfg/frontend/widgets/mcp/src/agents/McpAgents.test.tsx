// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ isAuthenticated: true, isLoading: false, freshToken: async () => 'jwt' }));
vi.mock('@djangocfg/api/auth', () => ({ useAuth: () => auth }));

import { clipboard, mount } from '../stories/dom';
import { McpAgents } from './McpAgents';

const server = { url: 'https://api.example.com/mcp/', name: 'Atlas' };
const row = (id: string, client: string) => ({ id, client, client_host: '', value: `project:${id}`, created_at: '2026-12-01T09:00:00Z', last_used_at: null, expires_at: null });

/** The server: its rows may change or fail meanwhile. `lists` counts the times that the list was asked for. */
const api = { rows: [] as unknown[] | null, lists: 0 };
const wait = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
const comeBack = () => act(async () => void window.dispatchEvent(new Event('focus')));

let page: ReturnType<typeof mount>;
beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(auth, { isAuthenticated: true, isLoading: false });
  Object.assign(api, { rows: [], lists: 0 });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (!String(input).includes('/cfg/mcp/connections/')) return Response.json({ code: 'ABCD-EFGH-JKLM' });
    if (init?.method === 'DELETE') return new Response(null, { status: 204 });
    api.lists += 1;
    return api.rows ? Response.json({ connections: api.rows }) : new Response(null, { status: 503 });
  });
  clipboard();
  page = mount();
});
afterEach(() => {
  page.unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('McpAgents', () => {
  it('says whose it is, and has the button, three questions at most, the host’s part and what comes next, under no heading', async () => {
    await page.render(
      <McpAgents server={server} questions={['One?', ' ', 'Two?', 'Three?', 'Four?']}>
        <i>host part</i>
      </McpAgents>,
    );
    const text = page.box.textContent!;
    expect(text).toContain('Atlas works with the AI agent you already use');
    expect(text).toContain('Three?');
    expect(text).not.toContain('Four?');
    expect(text).toContain('Once your agent has connected, it appears here');
    expect(text.indexOf('Connect your agent')).toBeLessThan(text.indexOf('host part'));
    expect(text.indexOf('host part')).toBeLessThan(text.indexOf('Nothing is connected yet'));
    expect(page.box.querySelector('h1,h2,h3,h4,h5,h6')).toBeNull();
  });

  it('takes the host’s own sentence', async () => {
    await page.render(<McpAgents server={server} about="Ask about your orders." />);
    expect(page.box.textContent).toContain('Ask about your orders.');
    expect(page.box.textContent).not.toContain('Atlas works with');
  });

  it('names each question’s copy button by its question', async () => {
    api.rows = [row('7', 'Claude')];
    await page.render(<McpAgents server={server} questions={['What is due today?']} />);
    const button = page.box.querySelector('li button[aria-describedby]')!;
    expect(document.getElementById(button.getAttribute('aria-describedby')!)!.textContent).toBe('What is due today?');
  });

  it('a guest gets the button and no list, and nothing is asked of the server', async () => {
    auth.isAuthenticated = false;
    await page.render(<McpAgents server={server} />);
    await comeBack();
    expect(page.box.textContent).toContain('Connect your agent');
    expect(page.box.textContent).not.toContain('Connected programs');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps the place of the list while the session is not known', async () => {
    Object.assign(auth, { isAuthenticated: false, isLoading: true });
    await page.render(<McpAgents server={server} />);
    expect(page.box.querySelector('[aria-busy=true]')).not.toBeNull();
  });

  it('shows a program that connected meanwhile once the person is back, in the project’s words', async () => {
    await page.render(<McpAgents server={server} describe={({ value }) => `Reads ${value}`} />);
    api.rows = [row('7', 'Claude')];
    await wait(60_000);
    expect(api.lists).toBe(1);
    await comeBack();
    expect(page.box.textContent).toContain('Claude');
    expect(page.box.textContent).toContain('Reads project:7');
  });

  it('asks every 15 seconds for ten minutes after a press, only while seen, and no more', async () => {
    await page.render(<McpAgents server={server} />);
    await page.press();
    api.rows = [row('7', 'Claude')];
    await wait(15_000);
    expect(page.box.textContent).toContain('Claude');
    const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await wait(60_000);
    expect(api.lists).toBe(2);
    seen.mockRestore();
    await wait(9 * 60_000);
    const asked = api.lists;
    expect(asked).toBeGreaterThan(30);
    await wait(10 * 60_000);
    expect(api.lists).toBe(asked);
  });

  it('keeps the list when a later answer fails, and says so only when there never was one', async () => {
    api.rows = [row('7', 'Claude')];
    await page.render(<McpAgents server={server} />);
    api.rows = null;
    await comeBack();
    expect(page.box.textContent).toContain('Claude');
    expect(page.box.querySelector('[role=alert]')).toBeNull();
  });

  it('a list that could not be read says so, and comes by itself later', async () => {
    api.rows = null;
    await page.render(<McpAgents server={server} />);
    expect(page.box.querySelector('[role=alert]')!.textContent).toContain('The list could not be loaded.');
    api.rows = [row('7', 'Claude')];
    await comeBack();
    expect(page.box.textContent).toContain('Claude');
  });

  it('an answer that still names an ended program does not bring it back', async () => {
    api.rows = [row('7', 'Claude'), row('9', 'Codex')];
    await page.render(<McpAgents server={server} />);
    await page.press('Disconnect: Claude');
    await page.press('Disconnect');
    await comeBack();
    expect(page.box.querySelector('[aria-label="Disconnect: Claude"]')).toBeNull();
    expect(page.box.querySelector('[aria-label="Disconnect: Codex"]')).not.toBeNull();
  });

  const QUESTIONS = ['What is due today?', 'Write a report.'];
  const copies = () => page.box.querySelectorAll('button[aria-describedby]').length;
  const listFirst = () => page.box.textContent!.indexOf('Connected programs') < page.box.textContent!.indexOf('First questions');

  it('questions are plain text until a program is connected', async () => {
    for (const [rows, session] of [[[], true], [null, true], [[row('7', 'Claude')], false]] as const) {
      api.rows = rows as unknown[] | null;
      auth.isAuthenticated = session;
      await page.render(<McpAgents key={String(rows) + session} server={server} questions={QUESTIONS} />);
      expect(page.box.textContent).toContain('What is due today?');
      expect(copies()).toBe(0);
    }
  });

  it('a line made here takes the copy buttons away for its ten minutes', async () => {
    api.rows = [row('7', 'Claude')];
    await page.render(<McpAgents server={server} questions={QUESTIONS} />);
    expect(copies()).toBe(2);
    await page.press('Connect your agent to Atlas');
    expect(copies()).toBe(0);
    await wait(9 * 60_000);
    expect(copies()).toBe(0);
    await wait(60_000);
    expect(copies()).toBe(2);
    expect(page.box.textContent).toContain('This line no longer works');
  });

  it('a new program gives them back at once, and takes the words about the line away for good', async () => {
    api.rows = [row('7', 'Claude')];
    await page.render(<McpAgents server={server} questions={QUESTIONS} />);
    await page.press('Connect your agent to Atlas');
    expect(page.box.textContent).toContain('Paste it only into your own agent.');
    api.rows = [row('7', 'Claude'), row('9', 'Codex')];
    await wait(15_000);
    expect(copies()).toBe(2);
    expect(page.box.textContent).not.toContain('Paste it only');
    api.rows = [row('7', 'Claude')];
    await wait(10 * 60_000);
    expect(page.box.textContent).not.toContain('no longer works');
  });

  it('the dead line’s words go too when the program shows up late', async () => {
    await page.render(<McpAgents server={server} />);
    await page.press('Connect your agent to Atlas');
    await wait(11 * 60_000);
    expect(page.box.textContent).toContain('no longer works');
    api.rows = [row('9', 'Codex')];
    await comeBack();
    expect(page.box.textContent).not.toContain('no longer works');
  });

  it('the list stands above the questions once a program is connected, as the same elements', async () => {
    await page.render(<McpAgents server={server} questions={QUESTIONS} />);
    const [questions, programs] = [page.box.querySelector('ul')!, page.box.querySelector('[role=group]')!];
    expect(listFirst()).toBe(false);
    api.rows = [row('7', 'Claude')];
    await comeBack();
    expect(listFirst()).toBe(true);
    expect(questions.isConnected && programs.isConnected).toBe(true);
    api.rows = null;
    await comeBack();
    expect(listFirst()).toBe(true);
  });

  it('asks in place before it ends a program, and the end of the last one keeps focus in the list', async () => {
    api.rows = [row('7', 'Claude')];
    await page.render(<McpAgents server={server} questions={QUESTIONS} />);
    await page.press('Disconnect: Claude');
    expect(page.box.textContent).toContain('Disconnect Claude? It loses access at once.');
    expect(document.activeElement!.textContent).toBe('Keep');
    await page.press('Keep');
    expect(page.box.textContent).not.toContain('It loses access');
    await page.press('Disconnect: Claude');
    await page.press('Disconnect');
    expect(listFirst()).toBe(false);
    expect(copies()).toBe(0);
    expect(document.activeElement).toBe(page.box.querySelector('[role=group]'));
  });
});
