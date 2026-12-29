/**
 * Object blocks: a reply shows things the site sells or lists (a car, a listing, a plan) as rows, not as text or JSON.
 *
 * Three `data` kinds, drawn by the package with no host code:
 * - `object`: one `ObjectCard`;
 * - `objects`: `{ title?, items | ids, more? }`, at most five rows and a "Show all" link;
 * - `compare`: `{ title?, items | ids (2-4), rows, more? }`, the objects side by side with the best value per row marked;
 * - `breakdown`: `{ title, currency, total, lines, note?, more? }`, a calculation (an order total, a quote, a mortgage) as lines and a total;
 * - `actions`: `{ links: [{ href, label }] (1-3), note? }`, buttons under the finished answer that lead to pages.
 *
 * A payload is stored with the thread and drawn again on reload. Inline `items` freeze price and photo at the time of the
 * answer, so a host with an API sends `ids` instead and resolves them at draw time (`ObjectsCapability.resolve`). An id
 * the resolver does not return is not drawn (unpublished, sold).
 *
 * The parsers take `unknown` and return `null` for a malformed payload, so the block draws nothing rather than a broken card.
 * The same shapes are the Python models in `django_llm/agent/chat/objects.py`; `objects.fixture.json` holds both to one example.
 */

import { safeHref } from "../links/linkify";

export const OBJECT_KINDS = ["object", "objects", "compare", "breakdown", "actions"] as const;
export type ObjectKind = (typeof OBJECT_KINDS)[number];
export const isObjectKind = (kind: string): kind is ObjectKind => (OBJECT_KINDS as readonly string[]).includes(kind);

/** The most rows `objects` draws; the rest is behind "Show all". */
export const OBJECTS_MAX_ROWS = 5;
/** The most facts a card carries; the row shows the first three. */
export const OBJECT_MAX_FACTS = 6;

export interface ObjectPrice {
  readonly amount: number;
  /** ISO 4217. */
  readonly currency: string;
  /** The same price in US dollars, shown small beside it (a site that lists in IDR or EUR). */
  readonly usd?: number;
  /** A rent: "/mo" or "/yr" after the price. */
  readonly period?: "month" | "year";
  /** Formatted by the host in advance; used when the host has no `formatPrice`. */
  readonly text?: string;
}

export interface ObjectFact {
  readonly label: string;
  readonly value: string;
}

export interface ObjectBadge {
  readonly label: string;
  readonly tone?: "good" | "neutral" | "warn";
}

export interface ObjectCard {
  /** For the agent's next tool call and the resolver; never shown. */
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
  /** A path of the site (opens in place) or an https address. */
  readonly href?: string;
  readonly image?: { readonly src: string; readonly alt?: string };
  /** Absent for "price on request": the host says so with a `badge`. */
  readonly price?: ObjectPrice;
  readonly facts?: readonly ObjectFact[];
  readonly badge?: ObjectBadge;
}

export interface ObjectsMore {
  readonly href: string;
  readonly label?: string;
}

/** `items` drawn as sent, or `ids` the host resolves at draw time. */
export type ObjectsPayload =
  | { readonly title?: string; readonly items: readonly ObjectCard[]; readonly more?: ObjectsMore }
  | { readonly title?: string; readonly ids: readonly string[]; readonly more?: ObjectsMore };

/**
 * The host's side of object blocks. Absent: inline `items` are drawn, `ids` draw nothing, prices go through `Intl`.
 * Passed like any capability: `<AssistantChat capabilities={{ objects: { resolve, formatPrice } }} />`.
 */
export interface ObjectsCapability {
  /**
   * Today's cards for the ids, in any order. An id left out (sold, unpublished, revoked) draws one muted "No longer available"
   * line in its place; a rejected promise draws one "Couldn't load this list" line for the block.
   *
   * Results are kept for `cacheMs` per resolve function, so redrawing a thread or reopening the panel does not fetch again.
   * Memoize the function (`useCallback`) and make a new one when its answers change, such as for another signed-in user:
   * a new function starts an empty cache.
   */
  readonly resolve?: (ids: readonly string[], kind: ObjectKind) => Promise<readonly ObjectCard[]>;
  /** How long a resolved list is reused, in ms. Default `OBJECTS_CACHE_MS` (5 minutes); `0` asks every time. */
  readonly cacheMs?: number;
  /** The price in the site's chosen currency and rate, at draw time. `undefined` falls back to `price.text`, then `Intl`. */
  readonly formatPrice?: (price: ObjectPrice) => string | undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown, max = 300): string | undefined => {
  if (typeof value !== "string") return undefined;
  const flat = value.replace(/\s+/g, " ").trim();
  return flat === "" ? undefined : flat.slice(0, max);
};
const amount = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined);

function readPrice(raw: unknown): ObjectPrice | undefined {
  if (!isRecord(raw)) return undefined;
  const value = amount(raw.amount);
  const currency = typeof raw.currency === "string" && /^[A-Za-z]{3}$/.test(raw.currency) ? raw.currency.toUpperCase() : undefined;
  // A missing or zero price is "price on request": no price at all, never "0".
  if (value === undefined || currency === undefined) return undefined;
  const usd = amount(raw.usd);
  const period = raw.period === "month" || raw.period === "year" ? raw.period : undefined;
  const shown = text(raw.text, 60);
  return { amount: value, currency, ...(usd !== undefined && currency !== "USD" ? { usd } : {}), ...(period ? { period } : {}), ...(shown ? { text: shown } : {}) };
}

export function readObjectCard(raw: unknown): ObjectCard | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === "number" ? String(raw.id) : text(raw.id, 128);
  const title = text(raw.title, 200);
  if (id === undefined || title === undefined) return null;
  const subtitle = text(raw.subtitle, 200);
  const href = text(raw.href, 2048);
  const image = isRecord(raw.image) && text(raw.image.src, 2048) ? { src: text(raw.image.src, 2048)!, ...(text(raw.image.alt) ? { alt: text(raw.image.alt)! } : {}) } : undefined;
  const price = readPrice(raw.price);
  const facts: ObjectFact[] = [];
  for (const fact of Array.isArray(raw.facts) ? raw.facts : []) {
    if (!isRecord(fact)) continue;
    const label = text(fact.label, 60);
    const value = typeof fact.value === "number" ? String(fact.value) : text(fact.value, 80);
    if (label !== undefined && value !== undefined) facts.push({ label, value });
    if (facts.length === OBJECT_MAX_FACTS) break;
  }
  const badgeLabel = isRecord(raw.badge) ? text(raw.badge.label, 40) : undefined;
  const tone = isRecord(raw.badge) && (raw.badge.tone === "good" || raw.badge.tone === "neutral" || raw.badge.tone === "warn") ? raw.badge.tone : undefined;
  return {
    id,
    title,
    ...(subtitle ? { subtitle } : {}),
    ...(href ? { href } : {}),
    ...(image ? { image } : {}),
    ...(price ? { price } : {}),
    ...(facts.length ? { facts } : {}),
    ...(badgeLabel ? { badge: { label: badgeLabel, ...(tone ? { tone } : {}) } } : {}),
  };
}

function readMore(raw: unknown): ObjectsMore | undefined {
  if (!isRecord(raw)) return undefined;
  const href = text(raw.href, 2048);
  if (href === undefined) return undefined;
  const label = text(raw.label, 60);
  return label ? { href, label } : { href };
}

/** `actions` draws at most this many buttons. */
export const ACTIONS_MAX = 3;

/** Where the reader can go after the answer: buttons to pages. The words are the tool's, never the model's: a button says what its page does. */
export interface ActionsPayload {
  readonly links: readonly ActionLink[];
  /** One line above the buttons. */
  readonly note?: string;
  readonly notes?: ByLanguage;
}

/** The same text per language (`{ en, de }`). The plain field beside it is for a language that is not there. */
export type ByLanguage = Readonly<Record<string, string>>;

export interface ActionLink extends Required<ObjectsMore> {
  readonly hrefs?: ByLanguage;
  readonly labels?: ByLanguage;
}

function readLanguages(raw: unknown, max: number, ok: (value: string) => boolean = () => true): ByLanguage | undefined {
  if (!isRecord(raw)) return undefined;
  const found = Object.entries(raw).flatMap(([language, value]) => {
    const read = text(value, max);
    return read && ok(read) ? [[language, read] as const] : [];
  });
  return found.length ? Object.fromEntries(found) : undefined;
}

function readAction(raw: unknown): ActionLink | null {
  const link = readMore(raw);
  if (link?.label === undefined || safeHref(link.href) === undefined || !isRecord(raw)) return null;
  const hrefs = readLanguages(raw.hrefs, 2048, (href) => safeHref(href) !== undefined);
  const labels = readLanguages(raw.labels, 60);
  return { href: link.href, label: link.label, ...(hrefs ? { hrefs } : {}), ...(labels ? { labels } : {}) };
}

export function readActions(raw: unknown): ActionsPayload | null {
  if (!isRecord(raw)) return null;
  const links = (Array.isArray(raw.links) ? raw.links : []).map(readAction).filter((link): link is ActionLink => link !== null).slice(0, ACTIONS_MAX);
  const notes = readLanguages(raw.notes, 160);
  const note = text(raw.note, 160);
  return links.length ? { links, ...(note ? { note } : {}), ...(notes ? { notes } : {}) } : null;
}

/** `object` is one card; `objects` a list. Both also take `{ ids }`. `null`: nothing to draw. */
export function readObjects(kind: ObjectKind, raw: unknown): ObjectsPayload | null {
  if (!isRecord(raw)) return null;
  if (kind === "object") {
    if (typeof raw.ids === "undefined" && typeof raw.id !== "undefined") {
      const card = readObjectCard(raw);
      return card ? { items: [card] } : null;
    }
  }
  const title = text(raw.title, 200);
  const more = readMore(raw.more);
  const head = { ...(title ? { title } : {}), ...(more ? { more } : {}) };
  const limit = kind === "object" ? 1 : 50;
  if (Array.isArray(raw.ids)) {
    const ids = raw.ids.map((id) => (typeof id === "number" ? String(id) : text(id, 128))).filter((id): id is string => id !== undefined);
    const unique = [...new Set(ids)].slice(0, limit);
    return unique.length ? { ...head, ids: unique } : null;
  }
  const items = (Array.isArray(raw.items) ? raw.items : []).map(readObjectCard).filter((card): card is ObjectCard => card !== null).slice(0, limit);
  return items.length ? { ...head, items } : null;
}

/** `compare` shows two to four objects side by side and at most this many rows. */
export const COMPARE_MIN = 2;
export const COMPARE_MAX = 4;
export const COMPARE_MAX_ROWS = 12;

/**
 * One row of a comparison: a label and one value per object, in the objects' order. `null` is drawn "—".
 *
 * `better` marks the best value of the row: `"low"` (price, mileage) or `"high"` (year, area). It needs `numbers`, the
 * values as numbers in the same order; the widget never parses a number out of display text. A `null` number never wins,
 * so an unknown price sorted first by the site is not "the cheapest".
 */
export interface CompareRow {
  readonly label: string;
  readonly values: readonly (string | null)[];
  readonly better?: "low" | "high";
  readonly numbers?: readonly (number | null)[];
}

/** `items` drawn as sent, or `ids` the host resolves at draw time; `rows` follow the same order. */
export type ComparePayload = ({ readonly items: readonly ObjectCard[] } | { readonly ids: readonly string[] }) & {
  readonly title?: string;
  readonly rows: readonly CompareRow[];
  readonly more?: ObjectsMore;
};

const cell = (value: unknown): string | null => (typeof value === "number" && Number.isFinite(value) ? String(value) : text(value, 80) ?? null);
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const fit = <T,>(list: readonly T[], length: number, empty: T): T[] => Array.from({ length }, (_, i) => (i < list.length ? list[i]! : empty));

function readCompareRow(raw: unknown, columns: number): CompareRow | null {
  if (!isRecord(raw)) return null;
  const label = text(raw.label, 60);
  if (!label || !Array.isArray(raw.values)) return null;
  const values = fit(raw.values.map(cell), columns, null);
  const better = raw.better === "low" || raw.better === "high" ? raw.better : undefined;
  const numbers = better && Array.isArray(raw.numbers) ? fit(raw.numbers.map(num), columns, null) : undefined;
  return { label, values, ...(better && numbers ? { better, numbers } : {}) };
}

/** `compare`: two to four objects and their rows, or `null` (the block then draws nothing). */
export function readCompare(raw: unknown): ComparePayload | null {
  if (!isRecord(raw)) return null;
  const title = text(raw.title, 200);
  const more = readMore(raw.more);
  let source: { items: ObjectCard[] } | { ids: string[] };
  if (Array.isArray(raw.ids)) {
    const ids = raw.ids.map((id) => (typeof id === "number" ? String(id) : text(id, 128))).filter((id): id is string => id !== undefined);
    // Rows are aligned to the ids by position, so a duplicate cannot be dropped quietly: the payload is malformed.
    if (new Set(ids).size !== ids.length) return null;
    source = { ids: ids.slice(0, COMPARE_MAX) };
  } else {
    const items = (Array.isArray(raw.items) ? raw.items : []).map(readObjectCard);
    if (items.some((card) => card === null)) return null; // a dropped card would shift every row's values
    source = { items: (items as ObjectCard[]).slice(0, COMPARE_MAX) };
  }
  const columns = "ids" in source ? source.ids.length : source.items.length;
  if (columns < COMPARE_MIN) return null;
  const rows = (Array.isArray(raw.rows) ? raw.rows : []).map((row) => readCompareRow(row, columns)).filter((row): row is CompareRow => row !== null).slice(0, COMPARE_MAX_ROWS);
  if (rows.length === 0) return null;
  return { ...source, rows, ...(title ? { title } : {}), ...(more ? { more } : {}) };
}

/**
 * The columns holding the row's best value. Empty when the row says no `better`, when fewer than two columns have a number,
 * or when they are all equal (nothing stands out). Ties are all marked. `shown[i] === false` (an object no longer
 * available) never wins.
 */
export function bestColumns(row: CompareRow, shown?: readonly boolean[]): ReadonlySet<number> {
  if (!row.better || !row.numbers) return new Set();
  const candidates = row.numbers
    .map((n, i) => ({ n, i }))
    .filter((c): c is { n: number; i: number } => c.n !== null && row.values[c.i] !== null && shown?.[c.i] !== false);
  if (candidates.length < 2) return new Set();
  const values = candidates.map((c) => c.n);
  const target = row.better === "low" ? Math.min(...values) : Math.max(...values);
  if (values.every((v) => v === target)) return new Set();
  return new Set(candidates.filter((c) => c.n === target).map((c) => c.i));
}

/** `breakdown` draws at most this many lines. */
export const BREAKDOWN_MAX_LINES = 12;

/** One line of a calculation: a label, its amount (negative for a discount or a refund) and an optional note. */
export interface BreakdownLine {
  readonly label: string;
  readonly amount: number;
  readonly note?: string;
}

/**
 * A calculation the agent's tool made (an order: items, delivery, tax, a discount). The card shows the lines and the
 * total; the reply's text only comments on them. `total` is drawn as sent: the tool owns the arithmetic (rounding, a fee
 * on a fee), the widget never re-adds the lines. `more` opens the full calculator, in place when it is a path of the site.
 */
export interface BreakdownPayload {
  readonly title: string;
  readonly currency: string;
  readonly total: number;
  readonly lines: readonly BreakdownLine[];
  readonly note?: string;
  readonly more?: ObjectsMore;
}

const finite = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

/** `breakdown`, or `null` (the block then draws nothing). `href` is taken as `more.href` (the first proposal's name). */
export function readBreakdown(raw: unknown): BreakdownPayload | null {
  if (!isRecord(raw)) return null;
  const title = text(raw.title, 120);
  const currency = typeof raw.currency === "string" && /^[A-Za-z]{3}$/.test(raw.currency) ? raw.currency.toUpperCase() : undefined;
  const total = finite(raw.total);
  if (!title || !currency || total === undefined) return null;
  const lines = (Array.isArray(raw.lines) ? raw.lines : [])
    .map((line): BreakdownLine | null => {
      if (!isRecord(line)) return null;
      const label = text(line.label, 80);
      const value = finite(line.amount);
      if (!label || value === undefined) return null;
      const note = text(line.note, 120);
      return { label, amount: value, ...(note ? { note } : {}) };
    })
    .filter((line): line is BreakdownLine => line !== null)
    .slice(0, BREAKDOWN_MAX_LINES);
  if (lines.length === 0) return null;
  const note = text(raw.note, 300);
  const more = readMore(raw.more) ?? (typeof raw.href === "string" ? readMore({ href: raw.href }) : undefined);
  return { title, currency, total, lines, ...(note ? { note } : {}), ...(more ? { more } : {}) };
}

/** Fraction digits for every amount of a breakdown: none when all are whole, else two, so the column reads evenly. */
export const breakdownDigits = (data: BreakdownPayload): number => ([data.total, ...data.lines.map((line) => line.amount)].every(Number.isInteger) ? 0 : 2);

/** An amount of a calculation: the host's formatter, else `Intl` with `digits` decimals; a real minus sign when negative. */
export function amountText(value: number, currency: string, locale: string | undefined, formatPrice?: ObjectsCapability["formatPrice"], digits = 2): string {
  const magnitude = Math.abs(value);
  let shown = magnitude > 0 ? formatPrice?.({ amount: magnitude, currency }) : undefined;
  if (!shown) {
    try {
      shown = new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(magnitude);
    } catch {
      shown = `${magnitude.toFixed(digits)} ${currency}`;
    }
  }
  return value < 0 ? `\u2212${shown}` : shown;
}

/** The price as the reader should see it: the host's formatter, then the host's text, then `Intl` in `locale`. */
export function priceText(price: ObjectPrice, locale: string | undefined, formatPrice?: ObjectsCapability["formatPrice"]): string {
  const fromHost = formatPrice?.(price);
  if (fromHost) return fromHost;
  if (price.text) return price.text;
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: price.currency, maximumFractionDigits: price.amount >= 1000 ? 0 : 2 }).format(price.amount);
  } catch {
    return `${price.amount} ${price.currency}`;
  }
}

/** The small US dollar figure beside a price in another currency; `undefined` when the host formats prices itself. */
export function usdText(price: ObjectPrice, locale: string | undefined, formatPrice?: ObjectsCapability["formatPrice"]): string | undefined {
  if (price.usd === undefined || formatPrice?.(price)) return undefined;
  return new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(price.usd);
}
