/**
 * Several projects on one `localhost`, in development only.
 *
 * Cookies do not know ports: `localhost:3000` and `localhost:3001` share them, and the token cookies have one name in every project. So a page of
 * another project took a new session for its own, its API refused it, and it cleared the cookies for everybody: a sign-in was gone within a second.
 *
 * Here each origin (host and port) keeps a copy of the session that its own API accepted, in `localStorage`, which does know ports. The cookies stay the
 * shared channel, so two apps of one project still share a sign-in. What the API of this page refuses is remembered and left alone, not cleared; the
 * page goes back to its own copy. A sign-out leaves a note in a short-lived cookie: which page did it and which session it ended, never a token.
 *
 * Does nothing in production, in tests, outside `localhost`, or with isolated cookies.
 */

import { getAuthCookiesConfig } from '../cookies';

export interface TokenPair { access: string | null; refresh: string | null }
interface Note { by: string; title: string; what: string; at: number }

const OWN = 'cfg.local.session';
const REFUSED = 'cfg.local.refused';
const NOTE = 'cfg.local.session_ended';
const NOTE_SECONDS = 600;
const NONE: TokenPair = { access: null, refresh: null };

export function isLocalDev(): boolean {
  try {
    if (process.env.NODE_ENV !== 'development' || typeof window === 'undefined' || typeof document === 'undefined') return false;
    return /^(localhost|.+\.localhost|127(\.\d+){3}|\[::1\])$/.test(window.location.hostname) && getAuthCookiesConfig().mode === 'legacy';
  } catch {
    return false;
  }
}

/** 53 bits that name a session without telling its token. */
function nameOf({ access, refresh }: TokenPair): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const char of refresh ?? access ?? '') {
    const code = char.charCodeAt(0);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  return ((b >>> 0) * 2097152 + (a >>> 11)).toString(36);
}
const present = (pair: TokenPair) => Boolean(pair.access || pair.refresh);
const same = (a: TokenPair, b: TokenPair) => nameOf(a) === nameOf(b);

function stored<T>(key: string): T | null {
  try { return JSON.parse(window.localStorage.getItem(key) ?? 'null') as T | null; } catch { return null; }
}
function store(key: string, value: unknown): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch { /* A blocked storage: the cookies alone count, as in production. */ }
}

const own = () => stored<TokenPair & { at: number }>(OWN);
const refused = () => stored<string[]>(REFUSED) ?? [];

function readNote(): Note | null {
  try {
    const part = document.cookie.split('; ').find((entry) => entry.startsWith(`${NOTE}=`));
    return part ? JSON.parse(decodeURIComponent(part.slice(NOTE.length + 1))) as Note : null;
  } catch { return null; }
}

/** On the page and not in the module: the package's entries each carry a copy of it. */
const TOLD = Symbol.for('djangocfg.api.local.told');
const told = (): Set<string> => ((globalThis as { [TOLD]?: Set<string> })[TOLD] ??= new Set());
/** One plain message for one event, for the person who develops. */
function tell(key: string, lines: string[]): void {
  if (told().has(key)) return;
  told().add(key);
  try { console.warn(`[@djangocfg/api] ${lines.join('\n  ')}`); } catch { /* never break the caller */ }
}
const since = (at: number) => `${Math.max(0, (Date.now() - at) / 1000).toFixed(1)} s after this page last signed in or renewed it`;
const advice = () => `Open each project under a name of its own, for example http://my-app.localhost:${window.location.port || '80'}: then they share no cookies.`;

const SOURCES: Record<string, string> = { cookie: 'a change of the cookies', storage: 'a message of another tab', focus: 'the window getting the focus', visible: 'the tab being shown again' };
let noticedBy = 'a read of the session';
export function noticing<T>(source: string, run: () => T): T {
  noticedBy = SOURCES[source] ?? source;
  try { return run(); } finally { noticedBy = 'a read of the session'; }
}

/**
 * The session that counts for this page, given what the cookies hold. `restore` puts this page's own cookies back, once for a session: a page with an
 * older package clears them again, and then this page goes on without them.
 */
export function effectivePair(cookies: TokenPair, alive: (pair: TokenPair) => boolean, restore: (pair: TokenPair) => void): TokenPair {
  let mine = own();
  const note = readNote();
  if (mine && note?.what === nameOf(mine)) {
    // Signed out on purpose, here in another tab or in another app that shares this session.
    if (note.by !== window.location.host) {
      tell(`ended:${note.what}`, [`The session of this page was ended by ${note.by}${note.title ? ` ("${note.title}")` : ''}.`, 'The two share a sign-in, because localhost shares its cookies between ports.']);
    }
    store(OWN, null);
    mine = null;
  }
  if (present(cookies) && !refused().includes(nameOf(cookies))) return cookies;
  if (!mine || !alive(mine)) return NONE;
  const kept: TokenPair = { access: mine.access, refresh: mine.refresh };
  if (!present(cookies)) {
    const key = `gone:${nameOf(kept)}`;
    if (!told().has(key)) {
      tell(key, [
        'Something outside this page deleted the session cookies. You stay signed in: this page kept its own copy.',
        `Noticed by: ${noticedBy}, ${since(mine.at)}.`,
        note && Date.now() - note.at < 10_000 ? `Done by: ${note.by}${note.title ? ` ("${note.title}")` : ''}.`
          : 'Likely cause: another project is open on the same localhost with an older @djangocfg/api. It takes this session for its own, its API refuses it, and it clears the cookies for every port.',
        advice(),
      ]);
      queueMicrotask(() => restore(kept));
    }
  }
  return kept;
}

/** This page signed in or renewed, or its API has just accepted this session. */
export function keepOwn(pair: TokenPair): void {
  if (!present(pair)) { store(OWN, null); return; }
  const mine = own();
  if (mine && mine.access === pair.access && mine.refresh === pair.refresh) return;
  store(OWN, { access: pair.access, refresh: pair.refresh, at: Date.now() });
  const name = nameOf(pair);
  if (refused().includes(name)) store(REFUSED, refused().filter((entry) => entry !== name));
}

/** The API of this page refused `pair`. True when the page has a live session of its own to go back to. */
export function refuse(pair: TokenPair, alive: (pair: TokenPair) => boolean): { goBack: boolean; foreign: boolean } {
  const mine = own();
  if (mine && same(mine, pair)) return { goBack: false, foreign: false }; // our own session has ended
  if (!present(pair)) return { goBack: false, foreign: false };
  store(REFUSED, [...refused().filter((entry) => entry !== nameOf(pair)), nameOf(pair)].slice(-8));
  const goBack = Boolean(mine && alive(mine));
  tell(`foreign:${nameOf(pair)}`, [
    `The session in the cookies is not from this project: its API refused it. ${goBack ? 'This page goes on with its own.' : 'This page is signed out; the other project keeps its session.'}`,
    'Another project on the same localhost has signed in, and localhost shares its cookies between ports.',
    advice(),
  ]);
  return { goBack, foreign: true };
}

/** This page ends its session. Returns whether the cookies may go: only when they hold this session. */
export function leave(pair: TokenPair, cookies: TokenPair): boolean {
  const mine = own();
  const ours = [pair, ...(mine ? [mine] : [])].filter(present);
  store(OWN, null);
  if (!ours.length) return true;
  const holdsOurs = !present(cookies) || ours.some((one) => same(one, cookies));
  if (!holdsOurs) store(REFUSED, [...refused(), nameOf(cookies)].slice(-8));
  try {
    const note: Note = { by: window.location.host, title: document.title.slice(0, 60), what: nameOf(mine ?? pair), at: Date.now() };
    document.cookie = `${NOTE}=${encodeURIComponent(JSON.stringify(note))}; Path=/; Max-Age=${NOTE_SECONDS}; SameSite=Lax`;
  } catch { /* the note is a help and nothing else */ }
  return holdsOurs;
}
