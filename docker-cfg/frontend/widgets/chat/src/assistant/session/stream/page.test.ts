import assert from 'node:assert/strict';
import { afterEach, test, vi } from 'vitest';

import { askAssistant, clearAskedSubject, onAsk, pendingAsk, subscribeAsked, takePendingAsk, type SendRequest, type StreamChunk } from '../../../chat/core';
import { internalPath, isSitePage, opensInNewTab, safeHref } from '../../../chat/core/links';
import type { Frame } from '../../wire/frames';
import { ChatHttpError, type ChatTransport, type SendInput } from '../../wire/transport';
import { createStreamAdapter } from './adapter';
import { createPageShare, isPageMuted, isPageShared, isSecretPath, readPage, redactPath, refusesPage, setPageMuted, withClient, withPage } from './page';

const UUID = '1f0c6b2e-8d4a-4f5e-9a1b-2c3d4e5f6a7b';

/** A minimal browser: the fields `readPage` reads, nothing else. */
function browser(path: string, opts: { title?: string; h1?: string; lang?: string; subject?: [string, string]; context?: string } = {}) {
  const h1 = opts.h1 === undefined ? [] : [{ textContent: opts.h1, closest: () => null }];
  const subjectEl = opts.subject ? { getAttribute: (name: string) => (name === 'data-ai-subject' ? opts.subject![0] : opts.subject![1]) } : null;
  Object.assign(globalThis, {
    window: { location: { origin: 'https://shop.test', pathname: path, protocol: 'https:' } },
    document: {
      title: opts.title ?? '',
      documentElement: { lang: opts.lang ?? '' },
      querySelectorAll: () => h1,
      querySelector: (selector: string) => (selector === '[data-ai-context]' ? (opts.context === undefined ? null : { getAttribute: () => opts.context }) : subjectEl),
    },
  });
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
  delete (globalThis as { document?: unknown }).document;
});

test('the address goes without query, hash and ids; secrets send the title only', () => {
  assert.equal(redactPath(`/en/quote/${UUID}`), '/en/quote/:id');
  assert.equal(redactPath('/en/catalog/opel/meriva'), '/en/catalog/opel/meriva');
  assert.ok(isSecretPath('/en/auth/reset/abc') && isSecretPath('/connect/mcp/authorize') && !isSecretPath('/en/private'));

  browser(`/en/private/orders/${UUID}`, { title: 'Orders | GitPromo', h1: 'Order', lang: 'en' });
  assert.deepEqual(readPage(), { url: 'https://shop.test/en/private/orders/:id', title: 'Orders | GitPromo', heading: 'Order', lang: 'en' });

  browser('/en/auth/reset/abc', { title: 'Reset password' });
  assert.deepEqual(readPage(), { title: 'Reset password' });
});

test('a page declares its subject', () => {
  browser('/catalog/opel/meriva/x', { title: 'Opel Meriva', subject: ['vehicle', 'Opel Meriva 2003'] });
  assert.deepEqual(readPage()?.subject, { kind: 'vehicle', label: 'Opel Meriva 2003' });
});

test('withPage adds _page beside the host context; false and a host _page win; a function shapes or drops it', () => {
  browser('/en/x', { title: 'X' });
  assert.deepEqual(withPage({ page: 'vehicle' }, undefined), { page: 'vehicle', _page: { url: 'https://shop.test/en/x', title: 'X' } });
  assert.deepEqual(withPage({ page: 'vehicle' }, false), { page: 'vehicle' });
  assert.deepEqual(withPage({ _page: { title: 'mine' } }, true), { _page: { title: 'mine' } });
  assert.deepEqual(withPage(undefined, (p) => ({ title: p.title })), { _page: { title: 'X' } });
  assert.equal(withPage(undefined, () => null), undefined);
});

test('outside a browser nothing is added', () => {
  assert.equal(readPage(), undefined);
  assert.equal(withPage(undefined, true), undefined);
});

test('an older server refusing _page is recognised; other refusals are not', () => {
  assert.ok(refusesPage(new ChatHttpError(422, 'invalid', undefined, { field: '_page', detail: 'extra_forbidden' })));
  assert.ok(refusesPage(new ChatHttpError(409, 'invalid', undefined, { field: '_page', detail: 'not_allowed' })));
  assert.ok(!refusesPage(new ChatHttpError(422, 'invalid', undefined, { field: 'text' })));
  assert.ok(!refusesPage(new ChatHttpError(429, 'rate_limited')));
});

const DONE: Frame = { type: 'done', finish_reason: 'stop', tokens_in: null, tokens_out: null, cost_usd: null, replayed: false };
const RUN: Frame = { type: 'run', version: 1, thread_id: 't', message_id: 'a1', client_id: 'cid', seq: 2 };
const request = (text: string): SendRequest => ({ text, history: [], recipient: 'all', mentions: [], messageId: 'u1', attachments: [], signal: new AbortController().signal });

async function drain(stream: ReadableStream<StreamChunk>) {
  const reader = stream.getReader();
  for (;;) if ((await reader.read()).done) return;
}

test('the adapter sends _page; an older server gets the turn again without it, and no more _page this session', async () => {
  browser('/en/x', { title: 'X' });
  const contexts: Array<SendInput['context']> = [];
  const transport: ChatTransport = {
    async *open(input) {
      contexts.push(input.context);
      if (input.context && '_page' in input.context) throw new ChatHttpError(422, 'invalid', undefined, { field: '_page' });
      yield RUN;
      yield DONE;
    },
  };
  const adapter = createStreamAdapter({
    transport, getContext: () => ({ page: 'home' }), onStatus: () => undefined, newId: () => 'cid', coalesceMs: 0,
    messages: { rejected: (e) => `rejected:${e.code}`, streamError: (c) => `error:${c}`, failed: 'failed' },
  });
  await drain(await adapter.sendMessage(request('one')));
  await drain(await adapter.sendMessage(request('two')));
  assert.deepEqual(contexts, [{ page: 'home', _page: { url: 'https://shop.test/en/x', title: 'X' } }, { page: 'home' }, { page: 'home' }]);
});

test('links: a path on this site is a link and opens in place; another site opens in a new tab', () => {
  assert.equal(safeHref('/en/pricing'), '/en/pricing');
  assert.equal(safeHref('//evil.test/x'), undefined);
  assert.equal(safeHref('/\\evil.test'), undefined);
  assert.equal(internalPath('/en/pricing'), '/en/pricing');
  browser('/en');
  assert.equal(internalPath('https://shop.test/en/pricing?x=1#y'), '/en/pricing?x=1#y');
  assert.equal(internalPath('https://other.test/en'), undefined);
  assert.ok(!opensInNewTab('https://shop.test/en/pricing') && opensInNewTab('https://other.test/'));
});

test('withClient: nothing without clientContext; browser timezone and locale under the host values', () => {
  assert.deepEqual(withClient({ page: 'home' }, undefined), { page: 'home' });
  const out = withClient(undefined, () => ({ currency: 'RUB', destination: 'RU', locale: 'ru-RU', skip: undefined }));
  const client = out?._client as Record<string, unknown>;
  assert.equal(client.currency, 'RUB');
  assert.equal(client.locale, 'ru-RU');
  assert.ok(!('skip' in client));
  assert.equal(typeof client.timezone, 'string');
  assert.deepEqual(withClient({ _client: { mine: 1 } }, () => ({ currency: 'RUB' })), { _client: { mine: 1 } });
});

test('an older server refusing _client: the turn is sent again without it, _page stays', async () => {
  browser('/en/x', { title: 'X' });
  const contexts: Array<SendInput['context']> = [];
  const transport: ChatTransport = {
    async *open(input) {
      contexts.push(input.context);
      if (input.context && '_client' in input.context) throw new ChatHttpError(422, 'invalid', undefined, { field: '_client' });
      yield RUN;
      yield DONE;
    },
  };
  const adapter = createStreamAdapter({
    transport, getContext: () => undefined, clientContext: () => () => ({ currency: 'RUB' }), onStatus: () => undefined, newId: () => 'cid', coalesceMs: 0,
    messages: { rejected: (e) => `rejected:${e.code}`, streamError: (c) => `error:${c}`, failed: 'failed' },
  });
  await drain(await adapter.sendMessage(request('one')));
  await drain(await adapter.sendMessage(request('two')));
  assert.ok(contexts[0] && '_client' in contexts[0] && '_page' in contexts[0]);
  assert.deepEqual(contexts.slice(1), [{ _page: { url: 'https://shop.test/en/x', title: 'X' } }, { _page: { url: 'https://shop.test/en/x', title: 'X' } }]);
});

test('×: a muted path sends no _page, another path does, Share brings it back (the wire, not only the plaque)', async () => {
  browser('/en/x', { title: 'X' });
  const contexts: Array<SendInput['context']> = [];
  const transport: ChatTransport = {
    async *open(input) {
      contexts.push(input.context);
      yield RUN;
      yield DONE;
    },
  };
  const adapter = createStreamAdapter({
    transport, getContext: () => undefined, onStatus: () => undefined, newId: () => 'cid', coalesceMs: 0,
    messages: { rejected: (e) => `rejected:${e.code}`, streamError: (c) => `error:${c}`, failed: 'failed' },
  });
  try {
    setPageMuted('/en/x', true);
    assert.equal(isPageMuted('/en/x'), true);
    await drain(await adapter.sendMessage(request('one')));
    (globalThis as { window: { location: { pathname: string } } }).window.location.pathname = '/en/y';
    await drain(await adapter.sendMessage(request('two')));
    (globalThis as { window: { location: { pathname: string } } }).window.location.pathname = '/en/x';
    setPageMuted('/en/x', false);
    await drain(await adapter.sendMessage(request('three')));
    assert.deepEqual(contexts, [undefined, { _page: { url: 'https://shop.test/en/y', title: 'X' } }, { _page: { url: 'https://shop.test/en/x', title: 'X' } }]);
  } finally {
    setPageMuted('/en/x', false);
  }
});

test('the plaque reads the same rule: label, muted, and nothing when the page does not go', () => {
  browser('/en/cars/42', { title: 'Cars', h1: 'Opel Meriva', subject: ['vehicle', 'Opel Meriva 2003'] });
  let refused = false;
  let option: Parameters<typeof withPage>[1] = undefined;
  let context: Record<string, unknown> | undefined;
  const share = createPageShare({ option: () => option, context: () => context, refused: () => refused, subscribe: () => () => undefined });
  try {
    assert.deepEqual(share.read(), { kind: 'shared', label: 'Opel Meriva 2003' });
    share.setMuted(true);
    assert.deepEqual(share.read(), { kind: 'muted' });
    assert.equal(isPageShared(), false);
    assert.equal(isPageShared('/en/cars/43'), true);
    share.setMuted(false);
    option = (page) => ({ ...page, subject: undefined });
    assert.deepEqual(share.read(), { kind: 'shared', label: 'Opel Meriva' });
    option = () => null;
    assert.equal(share.read(), null);
    option = false;
    assert.equal(share.read(), null);
    option = undefined;
    context = { _page: { title: 'host' } };
    assert.equal(share.read(), null);
    context = undefined;
    refused = true;
    assert.equal(share.read(), null);
  } finally {
    setPageMuted('/en/cars/42', false);
  }
});

test('a hidden h1 is not the heading (a placeholder or an sr-only title)', () => {
  const hidden = { textContent: 'No Preview', closest: () => null, checkVisibility: () => false };
  const shown = { textContent: 'Order 1042', closest: () => null, checkVisibility: () => true };
  Object.assign(globalThis, {
    window: { location: { origin: 'https://shop.test', pathname: '/en/orders/1042', protocol: 'https:' } },
    document: { title: 'Orders', documentElement: { lang: '' }, querySelectorAll: () => [hidden, shown], querySelector: () => null },
  });
  assert.equal(readPage()?.heading, 'Order 1042');
});

test('"Ask about this" goes with every turn on its page, over what the page says of itself', () => {
  browser('/catalog', { title: 'Cars', subject: ['list', 'All cars'] });
  askAssistant({ subject: { label: ' Opel  Meriva 2003 ', kind: 'vehicle', context: { car: 'meriva' } }, prompt: 'Is it available?' });
  const subject = { kind: 'vehicle', label: 'Opel Meriva 2003' };
  assert.deepEqual(withPage({ page: 'home', car: 'other' }, true), { page: 'home', car: 'meriva', _page: { url: 'https://shop.test/catalog', title: 'Cars', subject } });
  // Where the page itself does not go (switched off, stopped by the person), what they asked about still does, alone.
  assert.deepEqual(withPage(undefined, false), { car: 'meriva', _page: { subject } });
  assert.deepEqual(withPage({ _page: { title: 'mine' } }, true), { car: 'meriva', _page: { title: 'mine', subject } });
  assert.deepEqual(pendingAsk(), { text: 'Is it available?', send: true, path: '/catalog' });

  browser('/contacts', { title: 'Contacts' });
  assert.equal(pendingAsk(), null);
  assert.deepEqual(withPage(undefined, true), { _page: { url: 'https://shop.test/contacts', title: 'Contacts' } });
  browser('/catalog', { title: 'Cars' });
  clearAskedSubject();
  assert.deepEqual(withPage(undefined, true), { _page: { url: 'https://shop.test/catalog', title: 'Cars' } });
  takePendingAsk();
});

test('an odd kind is left out, nothing to ask is nothing, a plain question waits on any page', () => {
  browser('/catalog', { title: 'Cars' });
  let opened = 0;
  const off = onAsk(() => (opened += 1));
  askAssistant('   ');
  askAssistant({ subject: { label: ' ' } });
  assert.equal(opened, 0);
  askAssistant({ subject: { label: 'Meriva', kind: 'Vehicle <b>' } });
  assert.deepEqual((withPage(undefined, false) as { _page: unknown })._page, { subject: { label: 'Meriva' } });
  clearAskedSubject();
  askAssistant('Where is my order?');
  off();
  askAssistant('Where is my order?');
  assert.equal(opened, 2);
  browser('/orders');
  assert.equal(pendingAsk()?.text, 'Where is my order?');
  takePendingAsk();
  assert.equal(pendingAsk(), null);
});


test('a page declares facts: words, numbers and yes/no; ids, keys, structures and broken JSON stay out', () => {
  browser('/villa', { title: 'Villa', context: JSON.stringify({ price: '12 900 EUR', beds: 3, sold: false, id: 7, listing_id: 'x', ref: UUID, nested: { a: 1 }, 'Bad Name': 'x' }) });
  assert.deepEqual(readPage()?.facts, { price: '12 900 EUR', beds: 3, sold: false });
  for (const context of ['{broken', '[1]', '"x"', '{}']) {
    browser('/villa', { title: 'Villa', context });
    assert.equal(readPage()?.facts, undefined);
  }
});

test('the facts of the page do not go with a question about another card on it', () => {
  browser('/villa', { title: 'Villa', subject: ['listing', 'Villa A'], context: '{"price":"1 EUR"}' });
  askAssistant({ subject: { label: 'Villa B' } });
  const other = withPage(undefined, true)?._page as { facts?: unknown };
  askAssistant({ subject: { label: 'Villa A' } });
  const same = withPage(undefined, true)?._page as { facts?: unknown };
  clearAskedSubject();
  assert.equal(other.facts, undefined);
  assert.deepEqual(same.facts, { price: '1 EUR' });
});

test('the list of pages goes with every turn, also where the page itself does not', () => {
  browser('/x', { title: 'X' });
  const pages = ['/pricing', { path: '/catalog/*', title: 'Catalog' }, '//evil.test', 'https://evil.test'] as const;
  const sent = [{ path: '/pricing' }, { path: '/catalog/*', title: 'Catalog' }];
  assert.deepEqual(withPage(undefined, true, pages), { _page: { url: 'https://shop.test/x', title: 'X', pages: sent } });
  assert.deepEqual(withPage({ a: 1 }, false, pages), { a: 1, _page: { pages: sent } });
  assert.deepEqual(withPage({ _page: { title: 'mine' } }, true, pages), { _page: { title: 'mine', pages: sent } });
});

test('a path is a page of the site when the list has it, with or without the locale', () => {
  const pages = ['/', '/pricing', '/catalog/*', '/help/**'];
  for (const good of ['/', '/en', '/pricing', '/en/pricing?x=1#y', '/pt-BR/catalog/opel', '/help', '/ru/help/a/b/c']) assert.ok(isSitePage(good, pages), good);
  for (const bad of ['/prices', '/en/catalog', '/catalog/opel/meriva', '/en/en/pricing', '/%E0%A4%A']) assert.ok(!isSitePage(bad, pages), bad);
  assert.ok(isSitePage('/anything', undefined) && !isSitePage('/anything', []));
});

test('the pages opened before go along: each once, not the open one, no secret, no id', () => {
  browser('/villas/one', { title: 'One' });
  const site = (globalThis as unknown as { window: { analytics?: unknown } }).window;
  const page = (path: string, title?: string) => ({ path, title });
  site.analytics = {
    visit: () => ({ pages: [page('/villas/two', 'Two'), page('/reset/abc', 'Reset'), page(`/quote/${UUID}`, 'Quote'), page('/villas/one', 'One'), page('/areas'), page('/villas/two', 'Two')] }),
  };
  assert.deepEqual(readPage()?.visited, [{ path: '/quote/:id', title: 'Quote' }, { path: '/areas' }, { path: '/villas/two', title: 'Two' }]);
  site.analytics = { visit: () => { throw new Error('no'); } };
  assert.equal(readPage()?.visited, undefined);
  site.analytics = { visit: () => undefined };
  assert.equal(readPage()?.visited, undefined);
});

test('two assistants keep their open, subject, card context and draft independent', () => {
  browser('/items');
  const opened: string[] = [];
  const off = ['one', 'two'].map((name) => onAsk(() => opened.push(name), name, 'frames'));
  const share = (askTarget: string) => createPageShare({
    askTarget, option: () => false, context: () => undefined, refused: () => false, subscribe: () => () => {},
  });
  const one = share('one');
  const two = share('two');
  try {
    askAssistant({ to: 'one', subject: { label: 'Lake', context: { place: 'lake' } }, prompt: 'Details?' });
    assert.deepEqual(opened, ['one']);
    assert.equal(two.read(), null);
    assert.equal(pendingAsk('two'), null);
    assert.equal(withPage(undefined, false, undefined, 'two'), undefined);
    assert.equal(withPage(undefined, false, undefined, 'one')?.place, 'lake');
    askAssistant({ to: 'two', subject: { label: 'Pond' }, prompt: 'Price?', send: false });
    assert.deepEqual(opened, ['one', 'two']);
    assert.equal(pendingAsk('two')?.send, false);
    takePendingAsk('two');
    two.setMuted(true);
    assert.equal(pendingAsk('one')?.text, 'Details?');
    assert.deepEqual(one.read(), { kind: 'shared', label: 'Lake', asked: true });
    assert.equal(two.read(), null);
    assert.equal(pendingAsk(), null);
    browser('/elsewhere');
    assert.equal(pendingAsk('one'), null);
    assert.equal(one.read(), null);
  } finally {
    off.forEach((unsubscribe) => unsubscribe());
    for (const name of ['one', 'two']) { takePendingAsk(name); clearAskedSubject(name); }
  }
});

test('a duplicate receiver never gets a broadcast or a delayed send after the other unmounts', () => {
  browser('/items');
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const open = vi.fn();
  const off = onAsk(open, 'same', 'frames');
  const first = subscribeAsked(() => {}, 'same', 'composers');
  const second = subscribeAsked(() => {}, 'same', 'composers');
  try {
    askAssistant({ to: 'same', prompt: 'Private text', subject: { label: 'Private topic' } });
    second();
    assert.equal(pendingAsk('same'), null);
    assert.equal(withPage(undefined, false, undefined, 'same'), undefined);
    assert.equal(open.mock.calls.length, 0);
    assert.equal(warn.mock.calls.length, 1);
    assert.ok(!JSON.stringify(warn.mock.calls).includes('Private'));
    askAssistant({ to: 'same', prompt: 'Again' });
    assert.equal(pendingAsk('same')?.text, 'Again');
    assert.equal(open.mock.calls.length, 1);
  } finally {
    warn.mockRestore();
    first(); second(); off(); takePendingAsk('same'); clearAskedSubject('same');
  }
});

test('an early question is dropped if two frames claim its address before a composer is ready', () => {
  browser('/items');
  askAssistant({ to: 'orders', prompt: 'Ask once', subject: { label: 'Order' } });
  const first = onAsk(() => {}, 'orders', 'frames');
  const second = onAsk(() => {}, 'orders', 'frames');
  try {
    second();
    assert.equal(pendingAsk('orders'), null);
    assert.equal(withPage(undefined, false, undefined, 'orders'), undefined);
    askAssistant('Default');
    assert.equal(pendingAsk('orders'), null);
    assert.equal(pendingAsk()?.text, 'Default');
  } finally {
    first();
    second();
    takePendingAsk();
    takePendingAsk('orders');
    clearAskedSubject('orders');
  }
});
