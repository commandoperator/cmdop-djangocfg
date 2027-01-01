import { useSyncExternalStore } from 'react';

import { askedSubject, clearAskedSubject, subscribeAsked, type PageShare, type PageShareState } from '../../../chat/core';
import { sitePageList, type SitePage } from '../../../chat/core/links';
import type { ChatContext } from '../../wire/frames';
import { ChatHttpError } from '../../wire/transport';

/**
 * The page the user has open, sent with every turn under the reserved context key `_page`.
 *
 * The server (django-cfg `agent/chat/page.py`) takes it out before the kind's context schema runs, so no kind refuses it,
 * and never stores it on the thread. Only what the user can see goes: the address without query and hash (they carry
 * tokens and filters), path segments that look like ids or keys replaced by `:id`, the title, the main heading, the
 * language, the subject a page declares with `data-ai-subject` / `data-ai-subject-label`, and the facts it declares with
 * `data-ai-context`. A path that carries a
 * secret or a consent step (reset, confirm, magic link, OAuth) sends its title only.
 */
export interface PageInfo {
  url?: string;
  title?: string;
  heading?: string;
  lang?: string;
  subject?: { kind?: string; label: string };
  /** The pages this person opened before in this visit, the latest last. From `@djangocfg/analytics`, when the site mounts it. */
  visited?: Array<{ path: string; title?: string }>;
  /** What the page states about it, as it declares it: `data-ai-context='{"price":"12 900 EUR","status":"for sale"}'`. */
  facts?: Record<string, PageFact>;
}

export type PageFact = string | number | boolean;

/** `true` (default): send the page. `false`: never. A function: shape or drop it (`null`) before it leaves the browser. */
export type PageOption = boolean | ((page: PageInfo) => PageInfo | null);

export const PAGE_KEY = '_page';

const ID_SEGMENT =
  /^(?:[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}|[0-9a-f]{16,}|(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{24,})$/i;
const SECRET_SEGMENT =
  /^(?:reset|password-reset|reset-password|confirm|confirmation|verify|verification|activate|unsubscribe|magic|magic-link|otp|token|tokens|invite|invitation|authorize|oauth|oauth2|consent|callback|signed|download-signed)$/i;

/** `/en/quote/1f0c…` → `/en/quote/:id`. */
export function redactPath(path: string): string {
  return path
    .split('/')
    .map((segment) => (ID_SEGMENT.test(segment) ? ':id' : segment))
    .join('/');
}

export function isSecretPath(path: string): boolean {
  return path.split('/').some((segment) => segment !== '' && SECRET_SEGMENT.test(segment));
}

function clip(value: string | null | undefined, limit: number): string | undefined {
  if (!value) return undefined;
  // eslint-disable-next-line no-control-regex -- the control range is the point of this check
  const flat = value.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
  return flat ? flat.slice(0, limit) : undefined;
}

/** The main heading: the first visible `h1` outside the chat itself. */
function mainHeading(doc: Document): string | undefined {
  for (const h1 of Array.from(doc.querySelectorAll('h1'))) {
    if (h1.closest('[data-chat-root], [role="dialog"], aside')) continue;
    // A hidden heading is not what the user sees (a framework's error placeholder, a mobile-only variant, an sr-only title).
    if (typeof h1.checkVisibility === 'function' && !h1.checkVisibility()) continue;
    const text = clip(h1.textContent, 300);
    if (text) return text;
  }
  return undefined;
}

const SUBJECT_KIND = /^[a-z][a-z0-9_]{0,39}$/;

/** What the page declares about itself: `<main data-ai-subject="vehicle" data-ai-subject-label="Opel Meriva 2003">`. */
function declaredSubject(doc: Document): PageInfo['subject'] {
  const el = doc.querySelector('[data-ai-subject-label]');
  const label = clip(el?.getAttribute('data-ai-subject-label'), 200);
  if (!label) return undefined;
  const kind = el?.getAttribute('data-ai-subject') ?? '';
  return SUBJECT_KIND.test(kind) ? { kind, label } : { label };
}

const MAX_FACTS = 12;
/** Names of ids and keys: they go to tools through the host's own context, never into the model's text. */
const KEY_NAME = /(?:^|_)(?:id|uuid|token|secret|password|key)$/;

/** `<main data-ai-context='{"price":"12 900 EUR"}'>`: a flat object of words, numbers and yes/no. Anything else in it is left out. */
function declaredFacts(doc: Document): PageInfo['facts'] {
  const raw = doc.querySelector('[data-ai-context]')?.getAttribute('data-ai-context');
  if (!raw) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return undefined;
  const facts: Record<string, PageFact> = {};
  for (const [name, value] of Object.entries(parsed)) {
    if (Object.keys(facts).length >= MAX_FACTS) break;
    if (!SUBJECT_KIND.test(name) || KEY_NAME.test(name)) continue;
    if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) facts[name] = value;
    const text = typeof value === 'string' ? clip(value, 200) : undefined;
    if (text && !ID_SEGMENT.test(text)) facts[name] = text;
  }
  return Object.keys(facts).length > 0 ? facts : undefined;
}

const MAX_VISITED = 8;

/** Each page once. Not the one open now, not a muted one, no address that carries a secret. */
function visitedPages(open: string): PageInfo['visited'] {
  const site = window as Window & { analytics?: { visit?: () => { pages?: Array<{ path?: string; title?: string }> } | undefined } };
  let pages: Array<{ path?: string; title?: string }> | undefined;
  try {
    pages = site.analytics?.visit?.()?.pages;
  } catch {
    return undefined;
  }
  if (!Array.isArray(pages)) return undefined;
  const found = new Map<string, { path: string; title?: string }>();
  for (const { path, title } of pages) {
    if (typeof path !== 'string' || !path.startsWith('/') || path === open || isSecretPath(path) || isPageMuted(path)) continue;
    const shown = redactPath(path).slice(0, 200);
    const name = clip(title, 80);
    found.delete(shown);
    found.set(shown, name ? { path: shown, title: name } : { path: shown });
  }
  return found.size > 0 ? [...found.values()].slice(-MAX_VISITED) : undefined;
}

/** The page as it is right now; `undefined` outside a browser. */
export function readPage(): PageInfo | undefined {
  if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
  const { origin, pathname, protocol } = window.location;
  const page: PageInfo = {};
  if ((protocol === 'http:' || protocol === 'https:') && !isSecretPath(pathname)) page.url = origin + redactPath(pathname);
  const title = clip(document.title, 300);
  if (title) page.title = title;
  const heading = mainHeading(document);
  if (heading && heading !== title) page.heading = heading;
  const lang = clip(document.documentElement.lang, 35);
  if (lang) page.lang = lang;
  const subject = declaredSubject(document);
  if (subject) page.subject = subject;
  const facts = declaredFacts(document);
  if (facts) page.facts = facts;
  const visited = visitedPages(pathname);
  if (visited) page.visited = visited;
  return Object.keys(page).length > 0 ? page : undefined;
}

/** The host's context for this turn with the page added under `_page` (the host's own `_page`, if any, wins). */
export function withPage(given: ChatContext | undefined, option: PageOption | undefined, sitePages?: readonly SitePage[], target?: string): ChatContext | undefined {
  let page: (PageInfo & { pages?: unknown }) | undefined = pageToAdd(given, option);
  let context = given;
  // The list is the host's, not the person's: it goes where the page itself does not (muted, `sendPage: false`).
  const pages = sitePageList(sitePages);
  if (pages !== undefined) {
    if (given && PAGE_KEY in given) context = { ...given, [PAGE_KEY]: { pages, ...(given[PAGE_KEY] as object) } };
    else page = { ...page, pages };
  }
  const asked = askedSubject(target);
  if (!asked) return page ? { ...(context ?? {}), [PAGE_KEY]: page } : context;
  // The person pressed "Ask about this": it goes with the turn even where the page itself does not.
  const { label, kind } = asked;
  const subject = kind && SUBJECT_KIND.test(kind) ? { kind, label } : { label };
  // The page's facts are about the page's own subject, not about another card on it.
  if (page?.facts && page.subject?.label !== label) page = { ...page, facts: undefined };
  return { ...(context ?? {}), ...asked.context, [PAGE_KEY]: { ...(context?.[PAGE_KEY] as PageInfo | undefined), ...page, subject } };
}

/**
 * The one rule for what the widget adds as `_page`: nothing when sending is off, when the host put its own `_page`, when
 * the user muted the path open now, or when the host's function drops the page. The adapter and the plaque both use it.
 */
export function pageToAdd(context: ChatContext | undefined, option: PageOption | undefined): PageInfo | undefined {
  if (option === false) return undefined;
  if (context && PAGE_KEY in context) return undefined;
  if (isPageMuted(currentPath())) return undefined;
  const read = readPage();
  const page = read && typeof option === 'function' ? option(read) : read;
  return page ?? undefined;
}

/** What the user calls the page: the subject it declares, else its main heading, else its title. */
export function pageLabel(page: PageInfo): string | undefined {
  return page.subject?.label ?? page.heading ?? page.title;
}

function currentPath(): string {
  return typeof window === 'undefined' ? '' : window.location.pathname;
}

// The paths the user stopped with the plaque's ×. Kept for the tab (sessionStorage), so going back to the page or a reload
// does not share it again; other tabs and a new visit start clean. The newest 50 are kept.
const MUTED_KEY = 'djangocfg.chat.page-muted';
const mutedListeners = new Set<() => void>();
let mutedCache: string[] | undefined;

function tabStorage(): Storage | undefined {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : undefined;
  } catch {
    return undefined;
  }
}

function mutedPaths(): string[] {
  if (mutedCache) return mutedCache;
  let list: string[] = [];
  try {
    const parsed: unknown = JSON.parse(tabStorage()?.getItem(MUTED_KEY) ?? '[]');
    if (Array.isArray(parsed)) list = parsed.filter((path): path is string => typeof path === 'string');
  } catch {
    /* unreadable: nothing muted */
  }
  mutedCache = list;
  return list;
}

export function isPageMuted(path: string): boolean {
  return path !== '' && mutedPaths().includes(path);
}

export function setPageMuted(path: string, muted: boolean): void {
  if (path === '') return;
  const list = mutedPaths().filter((p) => p !== path);
  if (muted) list.push(path);
  mutedCache = list.slice(-50);
  try {
    tabStorage()?.setItem(MUTED_KEY, JSON.stringify(mutedCache));
  } catch {
    /* storage full or blocked: the mute holds for this page load */
  }
  mutedListeners.forEach((listener) => listener());
}

/**
 * Whether the page open now is shared: `false` after the user pressed × on the chip for this path. A host whose own
 * `getContext` carries page data (an id, filters) reads it at send time and sends a neutral scope while it is `false`,
 * so the × is true for everything the turn carries, not only `_page`.
 */
export function isPageShared(path: string = currentPath()): boolean {
  return !isPageMuted(path);
}

function subscribeShared(listener: () => void): () => void {
  mutedListeners.add(listener);
  window.addEventListener('popstate', listener);
  window.addEventListener('djc:navigate', listener);
  return () => {
    mutedListeners.delete(listener);
    window.removeEventListener('popstate', listener);
    window.removeEventListener('djc:navigate', listener);
  };
}

/** `isPageShared()` for rendering: follows the chip's × and Share and client-side navigation; `true` on the server. */
export function usePageShared(): boolean {
  return useSyncExternalStore(subscribeShared, () => isPageShared(), () => true);
}

/** The page's own icon, when it is served from this origin (no request to a third party). */
function pageIcon(): string | undefined {
  if (typeof document === 'undefined' || typeof window === 'undefined') return undefined;
  const link = document.querySelector('link[rel~="icon"]') as HTMLLinkElement | null;
  const href = link?.getAttribute?.('href');
  if (!href) return undefined;
  try {
    const url = new URL(href, window.location.href);
    return url.origin === window.location.origin ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** What the plaque reads, from the same inputs the adapter sends with. */
export interface PageShareSource {
  askTarget?: string;
  option: () => PageOption | undefined;
  context: () => ChatContext | undefined;
  /** An older server refused `_page` in this session. */
  refused: () => boolean;
  subscribe: (listener: () => void) => () => void;
  sitePages?: () => readonly SitePage[] | undefined;
}

export function createPageShare(source: PageShareSource): PageShare {
  return {
    sitePages: () => source.sitePages?.(),
    read(): PageShareState | null {
      if (typeof window === 'undefined' || source.refused()) return null;
      const asked = askedSubject(source.askTarget);
      if (asked) return { kind: 'shared', label: asked.label, asked: true };
      const option = source.option();
      if (option === false) return null;
      const context = source.context();
      if (context && PAGE_KEY in context) return null;
      if (isPageMuted(currentPath())) return { kind: 'muted' };
      const page = pageToAdd(context, option);
      const label = page ? pageLabel(page) : undefined;
      if (!label) return null;
      const icon = pageIcon();
      return icon ? { kind: 'shared', label, icon } : { kind: 'shared', label };
    },
    setMuted(muted) {
      if (muted && askedSubject(source.askTarget)) return clearAskedSubject(source.askTarget);
      setPageMuted(currentPath(), muted);
    },
    subscribe(listener) {
      mutedListeners.add(listener);
      const off = source.subscribe(listener);
      const offAsked = subscribeAsked(listener, source.askTarget);
      return () => {
        mutedListeners.delete(listener);
        offAsked();
        off();
      };
    },
  };
}

/**
 * Whether a refusal is an older server that does not know `_page`: a 422 on the context (the kind's schema refused an
 * unknown key) or a 409 `not_allowed` from its `context_keys`. Nothing was stored, so the turn can be sent again
 * without it.
 */
export function refusesPage(error: unknown): boolean {
  return refusesKey(error, PAGE_KEY);
}

/** Whether a refusal before any frame names the reserved context key `key` (an older server that does not know it). */
export function refusesKey(error: unknown, key: string): boolean {
  if (!(error instanceof ChatHttpError)) return false;
  if (error.status !== 400 && error.status !== 409 && error.status !== 422) return false;
  const where = `${error.field ?? ''} ${error.detail ?? ''}`;
  return where.includes(key);
}

export const CLIENT_KEY = '_client';

/** What the user did not type but every answer depends on: currency, destination, language, project keys. */
export type ClientContext = Record<string, string | number | boolean | null | undefined>;

/** The browser's own settings, sent under the host's values: `timezone` (IANA) and `locale` (`navigator.language`). */
function browserClient(): ClientContext {
  const out: ClientContext = {};
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone) out.timezone = zone;
  } catch {
    /* no Intl time zone: leave it out */
  }
  if (typeof navigator !== 'undefined' && navigator.language) out.locale = navigator.language;
  return out;
}

/**
 * The host's context with `_client` added: the browser's `timezone` and `locale`, overlaid by what `clientContext()`
 * returns (`undefined` values dropped). Without `clientContext` nothing is added: a kind declares `client_schema` on
 * the server, and the host opts in here. A host's own `_client` in `getContext` wins.
 */
export function withClient(context: ChatContext | undefined, clientContext: (() => ClientContext | undefined) | undefined): ChatContext | undefined {
  if (!clientContext) return context;
  if (context && CLIENT_KEY in context) return context;
  const given = clientContext();
  if (given === undefined) return context;
  const merged: ClientContext = { ...browserClient() };
  for (const [key, value] of Object.entries(given)) if (value !== undefined) merged[key] = value;
  return { ...(context ?? {}), [CLIENT_KEY]: merged };
}
