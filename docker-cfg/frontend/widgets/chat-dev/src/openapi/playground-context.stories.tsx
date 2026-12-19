import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { CFG_KEYS } from '@djangocfg/api/storage';

import { PlaygroundProvider, usePlaygroundContext } from './context/PlaygroundContext';
import type { ApiKey, PlaygroundConfig } from './types';

// Safety contract for the playground state (widgets/@dev/completed/complex-widgets-safety, step 4). No UI of its own:
// a small probe reads and drives the context, and `fetch` is replaced for the story so nothing leaves the page.

const meta = {
  title: 'Widgets/Chat Dev/Playground Context',
  parameters: { layout: 'padded' },
} satisfies Meta<typeof PlaygroundProvider>;
export default meta;
type Story = StoryObj<typeof meta>;

const KEYS: ApiKey[] = [
  { id: 'k1', name: 'First', secret: 'secret-1' } as ApiKey,
  { id: 'k2', name: 'Second', secret: 'secret-2' } as ApiKey,
];

type Sent = { url: string; authorization: string | null };
const sent: Sent[] = [];
let realFetch: typeof fetch | null = null;
let answer: (url: string) => Promise<Response> = async () => new Response('{}');

function installFetch() {
  realFetch ??= window.fetch;
  sent.length = 0;
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    sent.push({ url, authorization: headers.get('Authorization') });
    const signal = init?.signal;
    const response = await answer(url);
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    return response;
  }) as typeof fetch;
}
function restoreFetch() {
  if (realFetch) window.fetch = realFetch;
}

function Probe() {
  const { state, setRequestUrl, sendRequest } = usePlaygroundContext();
  const [url, setUrl] = useState('');
  return (
    <div className="space-y-2 font-mono text-xs">
      <output aria-label="Selected key">{state.selectedApiKey ?? 'none'}</output>
      <output aria-label="Response">{state.response ? JSON.stringify(state.response.data ?? state.response.error) : ''}</output>
      <output aria-label="Loading">{String(state.loading)}</output>
      <input aria-label="URL" value={url} onChange={(e) => setUrl(e.target.value)} />
      <button type="button" onClick={() => setRequestUrl(url)}>
        Set URL
      </button>
      <button type="button" onClick={() => void sendRequest()}>
        Send
      </button>
    </div>
  );
}

/**
 * A key chosen earlier in the tab survives a reload where the keys load asynchronously: the header sync found the
 * stored id in the still-empty list, cleared the selection and wrote `null` back over the stored choice.
 */
export const StoredKeySafety: Story = {
  tags: ['contract'],
  beforeEach: () => {
    window.sessionStorage.setItem(CFG_KEYS.agentPlaygroundApiKeyId.key, JSON.stringify('k2'));
    return () => window.sessionStorage.removeItem(CFG_KEYS.agentPlaygroundApiKeyId.key);
  },
  render: () => {
    function Host() {
      const [loaded, setLoaded] = useState(false);
      useEffect(() => {
        const timer = setTimeout(() => setLoaded(true), 150);
        return () => clearTimeout(timer);
      }, []);
      const config: PlaygroundConfig = { schemas: [], apiKeys: loaded ? KEYS : [], apiKeysLoading: !loaded };
      return (
        <PlaygroundProvider config={config}>
          <Probe />
        </PlaygroundProvider>
      );
    }
    return <Host />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(canvas.getByRole('status', { name: 'Selected key' })).toHaveTextContent('k2');
  },
};

/**
 * The site's own sign-in token (localStorage `auth_token`) goes only to the page's origin and the configured API
 * origins; a URL typed to another host gets no Authorization header. A token typed into the playground is explicit
 * and goes wherever the visitor sends it.
 */
export const TokenScopeSafety: Story = {
  tags: ['contract'],
  beforeEach: () => {
    window.localStorage.setItem('auth_token', 'site-token');
    answer = async () => new Response('{"ok":true}', { headers: { 'Content-Type': 'application/json' } });
    installFetch();
    return () => {
      window.localStorage.removeItem('auth_token');
      restoreFetch();
    };
  },
  render: () => (
    <PlaygroundProvider config={{ schemas: [], baseUrl: 'https://api.example.test' }}>
      <Probe />
    </PlaygroundProvider>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const send = async (url: string) => {
      const input = canvas.getByRole('textbox', { name: 'URL' });
      await userEvent.clear(input);
      await userEvent.type(input, url);
      await userEvent.click(canvas.getByRole('button', { name: 'Set URL' }));
      const before = sent.length;
      await userEvent.click(canvas.getByRole('button', { name: 'Send' }));
      await waitFor(() => expect(sent.length).toBe(before + 1));
      return sent[sent.length - 1]!;
    };
    await expect((await send('/api/ping')).authorization).toBe('Bearer site-token');
    await expect((await send('https://api.example.test/ping')).authorization).toBe('Bearer site-token');
    await expect((await send('https://elsewhere.example.test/steal')).authorization).toBeNull();
  },
};

/** A second Send while the first is in flight: the first answer never replaces the second's. */
export const RequestRaceSafety: Story = {
  tags: ['contract'],
  beforeEach: () => {
    // The first answer's body arrives after the second request has started.
    answer = async (url) => {
      if (url.endsWith('/slow')) {
        return new Response(
          new ReadableStream({
            start(controller) {
              setTimeout(() => {
                controller.enqueue(new TextEncoder().encode('"first"'));
                controller.close();
              }, 300);
            },
          }),
        );
      }
      return new Response('"second"');
    };
    installFetch();
    return restoreFetch;
  },
  render: () => (
    <PlaygroundProvider config={{ schemas: [] }}>
      <Probe />
    </PlaygroundProvider>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole('textbox', { name: 'URL' });
    await userEvent.type(input, '/api/slow');
    await userEvent.click(canvas.getByRole('button', { name: 'Set URL' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(sent.length).toBe(1));
    await userEvent.clear(input);
    await userEvent.type(input, '/api/fast');
    await userEvent.click(canvas.getByRole('button', { name: 'Set URL' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(canvas.getByRole('status', { name: 'Response' })).toHaveTextContent('"second"'));
    await new Promise((resolve) => setTimeout(resolve, 600));
    await expect(canvas.getByRole('status', { name: 'Response' })).toHaveTextContent('"second"');
  },
};
